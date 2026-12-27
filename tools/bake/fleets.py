"""Where made-up vehicles of a city's services stand: at its real police and fire stations, hospitals, city halls, works yards, bus yards, substations, water plants, schools, rail yards and golf courses.
  CITY=<city> python tools/bake/fleets.py SPOTS.json area.osm.pbf [another.osm.pbf ...]
SPOTS.json is for "fleets" of city.json (web/src/live/sites.ts, in the rows of tools/bake/sites.py). The places and their car parks are as mapped in OpenStreetMap; how many vehicles
there are, and which, is made up. They stand in the stalls along the edge of a car park, a fire engine where the drive meets its hall, and where no car park is mapped beside a service road."""
import collections, json, math, os, random, re, sys
from pathlib import Path
import numpy as np, shapely
from shapely.geometry import LineString, Point

import geo
from airports import turned
from osm_cut import areas, cut, day

# in the order of WHAT in web/src/live/sites.ts
CREW, PICKUP, VAN, POLICE, PATROL, ENGINE, LADDER, AMBULANCE, BUCKET, WATER, PLOW, SWEEPER, RUBBISH, BUS, MOWER, CART, RAIL, CITYBUS = 6, 4, 19, 20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 36, 37
BODY = {PICKUP: (5.8, 2.1), VAN: (6, 2.1), POLICE: (4.9, 1.9), PATROL: (5, 2), ENGINE: (9.2, 2.6), LADDER: (12.4, 2.6), AMBULANCE: (6.7, 2.4), BUCKET: (8.4, 2.5), WATER: (6.6, 2.2), PLOW: (9.6, 3), SWEEPER: (6, 2.4), RUBBISH: (9, 2.5), BUS: (12, 2.6), MOWER: (2.6, 2.2), CART: (2.5, 1.3), CREW: (1, 1), RAIL: (8, 2.5), CITYBUS: (12.2, 2.6)}
NAMES = dict(zip((CREW, PICKUP, VAN, POLICE, PATROL, ENGINE, LADDER, AMBULANCE, BUCKET, WATER, PLOW, SWEEPER, RUBBISH, BUS, MOWER, CART, RAIL, CITYBUS), 'crew pickup van police patrol engine ladder ambulance bucket water plow sweeper rubbish bus mower cart rail citybus'.split()))
NAMED = {  # known by what they are called; 'service center' alone says nothing, as car dealers and tax offices have them too
    'yard': re.compile(r'public works|street maint|streets and traffic|fleet maint|works yard|road (and|&) bridge', re.I), 'coaches': re.compile(r'\bbus services?\b|first student|student transportation|school bus', re.I), 'transit': re.compile(r'(transportation|transit) authority', re.I)}
def named(kind, t):
    n = t.get('name') or ''; return kind in NAMED and bool(NAMED[kind].search(n)) and not any(t.get(k) for k in ('highway', 'amenity', 'public_transport')) and not re.search('engineering', n, re.I) and (kind != 'transit' or t.get('landuse') == 'industrial')
KINDS = [  # what, tags, what may stand there: (kind, at least, at most), the share of such places that have any
    ('police', [('amenity', 'police')], [(POLICE, 2, 5), (PATROL, 1, 3)], 1), ('fire', [('amenity', 'fire_station')], [], 1), ('ems', [('emergency', 'ambulance_station')], [(AMBULANCE, 2, 3)], 1), ('hospital', [('amenity', 'hospital')], [(AMBULANCE, 1, 3)], 1),
    ('hall', [('amenity', 'townhall')], [(PICKUP, 1, 2), (VAN, 0, 2)], 1), ('yard', [], [(PLOW, 2, 4), (SWEEPER, 1, 2), (PICKUP, 1, 3)], 1), ('transit', [('industrial', 'bus_depot'), ('amenity', 'bus_depot')], [(CITYBUS, 14, 24), (VAN, 1, 2)], 1), ('coaches', [], [(BUS, 8, 16)], 1), ('waste', [('amenity', 'waste_transfer_station'), ('landuse', 'landfill')], [(RUBBISH, 2, 4)], 1),
    ('power', [('power', 'substation'), ('power', 'plant')], [(BUCKET, 1, 1), (PICKUP, 0, 1), (CREW, 1, 2)], .45), ('water', [('man_made', 'water_works'), ('man_made', 'wastewater_plant'), ('man_made', 'pumping_station')], [(WATER, 1, 2), (CREW, 0, 2)], .8), ('school', [('amenity', 'school')], [(BUS, 2, 5)], .8),
    ('rail', [('railway', 'yard'), ('railway', 'workshop'), ('landuse', 'railway')], [(RAIL, 1, 3), (PICKUP, 0, 2), (CREW, 0, 2)], .9)]

def body(x, n, h, k, room=.25):
    L, w = BODY[k]; return shapely.polygons([turned(x, n, h, a * (L / 2 + room), b * (w / 2 + room)) for a, b in ((1, 1), (1, -1), (-1, -1), (-1, 1))])

class Ground:
    def __init__(self, solid, roads, wide):
        self.solid, self.roads, self.wide = shapely.STRtree(solid), shapely.STRtree(roads), wide; self.line, self.taken = roads, collections.defaultdict(list)
    def clear(self, g, road=True):
        if len(self.solid.query(g, 'dwithin', .5)): return False
        if road and any(shapely.dwithin(self.line[i], g, self.wide[i]) for i in self.roads.query(g, 'dwithin', 14)): return False
        c = g.centroid; a, b = int(c.x // 50), int(c.y // 50); return not any(q.distance(g) < .3 for i in (-1, 0, 1) for j in (-1, 0, 1) for q in self.taken[a + i, b + j])
    def take(self, g): c = g.centroid; self.taken[int(c.x // 50), int(c.y // 50)].append(g)

def stalls(part, k, at):
    """Places along the edge of a car park, nose out, those by `at` first and side by side."""
    L, w = BODY[k]; out = []; c = shapely.simplify(part, .4).exterior; c = list((c if c.is_ccw else shapely.reverse(c)).coords)
    for (x0, y0), (x1, y1) in zip(c, c[1:]):
        s = math.dist((x0, y0), (x1, y1))
        if s < w + 2: continue
        h = math.degrees(math.atan2(-(y1 - y0), x1 - x0))                     # into the car park, which lies on the left hand
        for d in np.arange(w / 2 + .8, s - w / 2 - .5, w + .8): t = d / s; x, n = turned(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, h, L / 2 + .8, 0); out.append((math.dist((x, n), at), x, n, h))
    return [q[1:] for q in sorted(out)]
def beside(line, k, at):
    """Places along a service road, off its right side."""
    out = []
    for d in np.arange(6, line.length - 6, BODY[k][0] + 1.5): p, q = line.interpolate(d - 1), line.interpolate(d + 1); h = math.degrees(math.atan2(q.x - p.x, q.y - p.y)); x, n = turned((p.x + q.x) / 2, (p.y + q.y) / 2, h, 0, 2.2 + BODY[k][1] / 2); out.append((math.dist((x, n), at), x, n, h))
    return [q[1:] for q in sorted(out)]

def main():
    args = sys.argv[1:]                                                        # --without waste,...: kinds of place that another tool looks after (tools/bake/waste.py)
    if '--without' in args: i = args.index('--without'); drop = args[i + 1].split(','); KINDS[:] = [k for k in KINDS if k[0] not in drop]; del args[i:i + 2]
    spots, *files = args; box = (geo.S, geo.W, geo.N, geo.E); keys = sorted({f'{a}={b}' for _, l, *_ in KINDS for a, b in l}); local = lambda g: shapely.make_valid(geo.to_local(g))
    nodes, shapes = areas(files, box, [*keys, 'landuse=industrial', 'landuse=commercial', 'building', 'amenity=parking', 'natural=water', 'leisure=golf_course', 'golf=fairway'], edited=True); _, ways, _ = cut(files, box, ['highway', 'golf=cartpath', 'railway=rail', '@']); stamp = max(int(t['@']) for _, t, _ in shapes if t.get('@'))
    is_ = lambda t, l, kind: any(t.get(a) == b for a, b in l) or named(kind, t); found = []
    for name, tags, fleet, share in KINDS: found += [(i, name, fleet, share, local(g)) for i, t, g in shapes if is_(t, tags, name)] + [(f'n{i}', name, fleet, share, Point(*(float(v) for v in geo.fwd(q[0], q[1])))) for i, q in nodes.items() if is_(q[2], tags, name)]
    courses = [(i, local(g)) for i, t, g in shapes if t.get('leisure') == 'golf_course']; fair = [local(g) for _, t, g in shapes if t.get('golf') == 'fairway']; zone = shapely.union_all([shapely.box(*g.bounds).buffer(120) for *_, g in found]); shapely.prepare(zone)
    lots = [local(g) for _, t, g in shapes if t.get('amenity') == 'parking' and t.get('parking') not in ('multi-storey', 'underground', 'rooftop')]; lots = [p for g in lots if zone.intersects(g) for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and p.area > 150]
    solid = [g for g in (local(g) for _, t, g in shapes if (t.get('building') and t['building'] not in ('no', 'roof')) or t.get('natural') == 'water') if zone.intersects(g)]; streets, wide, service, paths, tracks = [], [], [], [], []
    for _, p, t in ways.values():
        if len(p) < 2: continue
        k = t.get('highway'); x, n = geo.fwd(*np.array([q[:2] for q in p], dtype=float).T); l = LineString(np.column_stack([x, n]))
        if t.get('golf') == 'cartpath' or t.get('golf_cart') == 'designated': paths.append(l)
        if t.get('railway') == 'rail' and zone.intersects(l): tracks.append(l.buffer(2.4))
        if not k or t.get('tunnel') == 'yes' or not zone.intersects(l): continue
        if k == 'service': service.append(l)
        elif k not in ('footway', 'path', 'cycleway', 'steps', 'proposed', 'construction', 'track', 'pedestrian', 'bridleway'): streets.append(l); wide.append({'motorway': 9, 'trunk': 9, 'primary': 8, 'secondary': 7.5, 'tertiary': 6}.get(k.removesuffix('_link'), 4.8))
    G = Ground(solid + tracks, streets, wide); st, lt, vt, rt = (shapely.STRtree(q) for q in (solid, lots, service, streets)); out, count, places = [], collections.Counter(), collections.Counter()
    def put(k, x, n, h, L=0, g=None): out.append([k, x, n, h % 360, L]); count[NAMES[k]] += 1; G.take(g if g is not None else body(x, n, h, k))
    seen = []
    for i, name, fleet, share, g in sorted(found, key=lambda f: (f[1], -f[4].area, f[0])):
        c = g.centroid if g.area else g
        if any(q == name and math.dist(p, (c.x, c.y)) < 90 for q, p in seen): continue       # a point and an outline of the same place
        seen.append((name, (c.x, c.y))); rng = random.Random(i); before = len(out)
        if rng.random() > share or (name == 'rail' and g.area < 1200): continue
        own = [solid[k] for k in st.query(g, 'intersects' if g.area else 'dwithin', **({} if g.area else {'distance': 12}))]; hall = max((b for b in own if b.geom_type == 'Polygon'), key=lambda b: b.area, default=None); at = hall.centroid if hall is not None and g.area < 60000 else c
        if name == 'fire':
            if hall is None: continue
            drives = [service[j] for j in vt.query(hall, 'dwithin', 14)]; paved = [lots[j] for j in lt.query(hall, 'dwithin', 14)]; near = rt.query(hall, 'dwithin', 120); road = min((streets[j] for j in near), key=lambda q: q.distance(hall)) if len(near) else None; ring = list(hall.exterior.coords)
            for k in ([LADDER] if rng.random() < .3 else []) + [ENGINE, AMBULANCE]:
                tries = []
                for (x0, y0), (x1, y1) in zip(ring, ring[1:]):               # out of the hall, onto what is paved in front of it, best of all towards the street
                    s = math.dist((x0, y0), (x1, y1)); mx, my = (x0 + x1) / 2, (y0 + y1) / 2
                    if s < 5: continue
                    h = math.degrees(math.atan2(y1 - y0, -(x1 - x0))); h += 180 if hall.contains(Point(turned(mx, my, h, 1.5, 0))) else 0; r = math.radians(h); cos = 0
                    if road is not None: foot = road.interpolate(road.project(Point(mx, my))); d = math.dist((mx, my), (foot.x, foot.y)) or 1; cos = ((foot.x - mx) * math.sin(r) + (foot.y - my) * math.cos(r)) / d
                    for u in np.arange(-s / 2 + 2, s / 2 - 1.9, 1.2):
                        x, n = turned(mx, my, h, BODY[k][0] / 2 + 1, u); b = body(x, n, h, k); nose = Point(turned(x, n, h, BODY[k][0] / 2, 0)); on = any(q.contains(b) for q in paved); far = 0 if on else min((q.distance(nose) + q.distance(Point(x, n)) for q in drives), default=99)
                        if far < 5: tries.append((far - 6 * cos, x, n, h, b))
                for _, x, n, h, b in sorted(tries, key=lambda q: q[0]):
                    if G.clear(b): put(k, x, n, h, 0, b); break
        for k, least, most in fleet:
            want = rng.randint(least, most); tries = []
            for j in sorted(lt.query(g, 'dwithin', 45), key=lambda j: lots[j].distance(at))[:6]: tries += [(p, lots[j]) for p in stalls(lots[j], k, (at.x, at.y))[:60]]
            for j in sorted(vt.query(g, 'dwithin', 25), key=lambda j: service[j].distance(at))[:8]: tries += [(p, None) for p in beside(service[j], k, (at.x, at.y))[:12]]
            for (x, n, h), part in tries:
                if not want: break
                b = body(x, n, h, k)
                if name == 'rail' and (g.distance(Point(x, n)) > 6 or (part is not None and part.intersection(g).area < part.area / 2)): continue      # the railway's own ground, not a neighbour's car park
                if (part is None or part.buffer(.3).contains(b)) and G.clear(b): put(k, x, n, h, 1 if name == 'coaches' else 0, b); want -= 1       # 1: here except when children are being driven
        places[name] += len(out) > before
    for i, g in courses:                                                       # mowers go round on the fairways, carts stand by their paths
        rng = random.Random(i); own = [f for f in fair if f.geom_type == 'Polygon' and f.intersects(g)]; rng.shuffle(own); n = 0
        for f in own:
            if n == 2: break
            for _ in range(40):
                p = shapely.from_wkt('POINT EMPTY'); x0, y0, x1, y1 = f.bounds; x, y, h, L = rng.uniform(x0, x1), rng.uniform(y0, y1), rng.random() * 360, rng.uniform(30, 80); b = LineString([turned(x, y, h, -L / 2, 0), turned(x, y, h, L / 2, 0)]).buffer(6)
                if f.contains(b): put(MOWER, x, y, h, L, b); n += 1; break
        way = [p for p in paths if p.length > 40 and p.intersects(g)]
        for p in rng.sample(way, min(len(way), 5)):
            d = rng.uniform(10, p.length - 10); a, b = p.interpolate(d - 1), p.interpolate(d + 1); h = math.degrees(math.atan2(b.x - a.x, b.y - a.y)); x, y = turned(a.x, a.y, h, 0, 1.9); q = body(x, y, h, CART)
            if G.clear(q): put(CART, x, y, h, 0, q)
        places['golf'] += n > 0 or bool(way)
    groups = collections.defaultdict(list); [groups[(round(o[1] / 1000), round(o[2] / 1000))].append(o) for o in out]
    rows = [[a * 1000, -b * 1000, (a * 31 + b * 17) % 9973, [round(v) for k, x, n, h, L in l for v in (k, (x - a * 1000) * 10, (b * 1000 - n) * 10, h, L * 10)]] for (a, b), l in sorted(groups.items())]
    Path(spots).parent.mkdir(parents=True, exist_ok=True); Path(spots).write_text('{"asOf":"%s","sites":[' % day(stamp) + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows) + ']}\n', encoding='utf-8', newline='\n')
    print('places with vehicles', dict(places), ';', dict(count), ';', len(out), 'in all,', os.path.getsize(spots) // 1024, 'KB')


if __name__ == '__main__': main()
