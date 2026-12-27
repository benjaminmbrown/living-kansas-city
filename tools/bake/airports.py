"""Airports from OpenStreetMap extracts, and where made-up planes, ramp vehicles and crews can stand on them.
  CITY=<city> python tools/bake/airports.py OUTLINES.json SPOTS.json area.osm.pbf [another.osm.pbf ...]
OUTLINES.json is for the "outlines" of city.json (a card for each airport), SPOTS.json for its "airports" (web/src/live/sites.ts, in the rows of tools/bake/sites.py).
SPOTS.json also has the mapped jet bridges, from the terminal to the door, for web/src/live/bridges.ts: [points in tenths of a metre east and south, the way the cab looks, what stands there: 0 nothing, 1 a small jet, 2 a larger one].
"moves" are airliners that are pushed back, taxi round on the mapped lanes and come back to their gate (taxi.py), for web/src/live/pushback.ts: [kind, bridge, start in seconds, places
that it is pushed, x, z and heading in tenths and then how each changes every few seconds, and what stands about it: kind, x, z, heading, and where it waits meanwhile].
"halls" are terminals with jet bridges and no height on the map, [outline, height], as they may be newer than the survey the buildings' heights are from.
The aprons, gates, jet bridges and stands are as mapped; what stands there is made up. At a jet bridge an airliner stands with its nose to the terminal and its front door
at the bridge. Small planes stand in rows on aprons and on the stands that are mapped, off the taxiways and clear of buildings. Planes have no name or mark on them."""
import collections, math, os, random, re, sys
import numpy as np, shapely
from shapely.geometry import LineString, Point

import geo, taxi as rounds
from osm_cut import areas, cut, day
from sites import pack, said, size
import json
from pathlib import Path

# in the order of WHAT in web/src/live/sites.ts
CREW, GA, BIZJET, REGIONAL, NARROW, WIDE, BAGS, BELT, PUSH, FUEL, VAN = 6, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19
LONG = {GA: 8.2, BIZJET: 20, REGIONAL: 32, NARROW: 39, WIDE: 64}; SPAN = {GA: 11, BIZJET: 19, REGIONAL: 27, NARROW: 35, WIDE: 60}
FREIGHT = re.compile(r'cargo|freight|parcel|postal|fedex|\bups\b|\bdhl\b', re.I)
HALL = 9                          # metres: a terminal with jet bridges whose height nobody has recorded, the usual two storeys (assumed)
FULL, ROWS = 0.72, 0.5            # share of the gates, and of the places in rows, with a plane


def turned(x, n, h, ahead, right):
    """A place so far ahead and to the right of something at (x, n) that points h degrees from north."""
    r = math.radians(h); return x + math.sin(r) * ahead + math.cos(r) * right, n + math.cos(r) * ahead - math.sin(r) * right
def shape(x, n, h, k):
    """The ground a plane takes up: body and wings, with a little room."""
    L, S = LONG[k] / 2, SPAN[k] / 2; return shapely.union_all([LineString([turned(x, n, h, -L, 0), turned(x, n, h, L, 0)]).buffer(2.5 if k != GA else 1), LineString([turned(x, n, h, -L * .25, -S), turned(x, n, h, L * .15, 0), turned(x, n, h, -L * .25, S)]).buffer(L * .16)])

class Ramp:
    def __init__(self, solid, taxi, rng):
        self.solid, self.taxi, self.rng, self.out, self.taken, self.whose = shapely.STRtree(solid), shapely.STRtree(taxi), rng, [], [], []
        self.s, self.t = solid, taxi
    def clear(self, g, far=1.5, lanes=0):
        return not len(self.solid.query(g, 'dwithin', far)) and not (lanes and len(self.taxi.query(g, 'dwithin', lanes))) and not any(shapely.dwithin(g, q, far) for q in self.taken)
    def put(self, k, x, n, h, L=0, room=None, far=.6):
        if room is not None:
            g = Point(x, n).buffer(room)
            if not self.clear(g, far): return False
            self.taken.append(g); self.whose.append(len(self.out))
        self.out.append([k, x, n, h % 360, L]); return True
    def plane(self, k, x, n, h, far=2.5, lanes=0):
        g = shape(x, n, h, k)
        if not self.clear(g, far, lanes): return False
        self.taken.append(g); self.whose.append(len(self.out)); self.out.append([k, x, n, h % 360, 0]); return True
    def serve(self, k, x, n, h):
        """What stands around an airliner that is being got ready."""
        L, r = LONG[k] / 2, {REGIONAL: 1.4, NARROW: 2, WIDE: 3}[k]
        def at(kind, ahead, right, turn, room): self.put(kind, *turned(x, n, h, ahead, right), h + turn, 0, room, .2)
        at(PUSH, L + 4.5, 0, 180, 1.6)
        if self.rng.random() < .8: at(BELT, -L * .42, r + 5.6, -90, 1.2)
        if self.rng.random() < .45: at(FUEL, -L * .02, r + SPAN[k] * .36, 0, 1.4)
        for _ in range(self.rng.randint(1, 3)): at(CREW, self.rng.uniform(-L * .6, L * .7), r + self.rng.uniform(4, 9), self.rng.random() * 360, .5)
    def lap(self, ground, kind, tries=160, lo=45, hi=120):
        """A long narrow round to drive, on the ground and clear of everything: 9 m from side to side."""
        x0, n0, x1, n1 = ground.bounds
        for _ in range(tries):
            x, n, h, L = self.rng.uniform(x0, x1), self.rng.uniform(n0, n1), self.rng.random() * 360, self.rng.uniform(lo, hi); g = LineString([turned(x, n, h, -L / 2, 0), turned(x, n, h, L / 2, 0)]).buffer(11)
            if ground.contains(g) and self.clear(g, .5, 12): self.taken.append(g); self.whose.append(len(self.out)); self.out.append([kind, x, n, h, L]); return True
        return False

def rows(ramp, ground, k, most, share, rng):
    """Planes side by side in rows along an apron, two rows nose to nose and then a lane."""
    box = ground.minimum_rotated_rectangle; c = list(box.exterior.coords); a, b = max(zip(c, c[1:]), key=lambda s: math.dist(*s)); h = math.degrees(math.atan2(b[0] - a[0], b[1] - a[1])); mid = box.centroid
    across, along = SPAN[k] + (3 if k == GA else 6), LONG[k] + 4; reach = math.dist(a, b) / 2; wide = box.area / max(1, math.dist(a, b)) / 2; n = 0; places = []
    v, row = -wide + along * .6, 0
    while v < wide:
        for u in np.arange(-reach + across / 2, reach, across): places.append((u, v, row))
        v += along if row % 2 == 0 else along + SPAN[k] + 7; row += 1
    rng.shuffle(places)
    for u, v, row in places:
        if n >= most: break
        if rng.random() > share: continue
        x, y = turned(mid.x, mid.y, h, u, v); head = h + (90 if row % 2 == 0 else -90) + rng.uniform(-2, 2)
        if ground.contains(shape(x, y, head, k)) and ramp.plane(k, x, y, head, 1.5 if k == GA else 3, 12 if k == GA else SPAN[k] / 2 + 3): n += 1
    return n

def moving(ramp, flying, tubes, lines, runways, rng):
    """The airliners that can leave their gate and come back, and which things of the ramp are then to be left out of its own list. All else keeps off their way. flying: (kind, x, n, heading, bridge, its place in ramp.out, first and last of its things there)."""
    if not flying: return [], set()
    lanes = rounds.Lanes(lines, runways, shapely.MultiPoint([f[1:3] for f in flying]).centroid); found = []
    for f in flying:
        k, x, n, h, b, own, first, last = f; mine = {own, *range(first, last)}; other = [q for i, q in enumerate(tubes) if i != b]
        if not any(ramp.out[i][0] == PUSH for i in mine): continue               # no room for a tug at its nose
        solid = shapely.STRtree([*ramp.s, *other, *(g for g, w in zip(ramp.taken, ramp.whose) if w not in mine)])
        clear = lambda places: not len(solid.query([shape(a, c, d, k) for a, c, d in places], 'dwithin', 1.5)[0])
        got = rounds.way(lanes, x, n, h, LONG[k], clear)
        if not got: continue
        # what serves it draws off towards the terminal, to its right, and comes back when it stands again
        sweep = shapely.union_all([shape(a, c, d, k).buffer(1) for a, c, d in got[0]]); away, wait, wide = [], [], {BELT: 1.7, FUEL: 2.2, CREW: .5}
        for i in range(first, last):
            q, a, c, d, _ = ramp.out[i]
            if q not in wide: continue                                          # the tug itself goes with the plane
            for ahead, right in ((u, v) for v in (7, 10, 13, 16, 19) for u in (LONG[k] * .5 + e for e in (-2, 1, 4, 7, 10))):
                p = Point(turned(x, n, h, ahead, right)); g = p.buffer(wide[q])
                if sweep.intersects(g) or len(solid.query(g, 'dwithin', .6)) or any(g.distance(o) < .6 for o in wait): continue
                wait.append(g); away.append((q, a, c, d, p.x, p.y)); break
        found.append((f, got, away))
    when = rounds.timetable([g for _, g, _ in found], [LONG[f[0]] for f, *_ in found], rng); gone, out = set(), []
    for (f, (places, pushed), away), s in zip(found, when):
        if s is None: continue
        ramp.taken += [shapely.union_all([shape(a, c, d, f[0]) for a, c, d in places[k:k + 12]]) for k in range(0, len(places), 11)]; ramp.whose += [-1] * (len(ramp.taken) - len(ramp.whose)); gone |= {f[5], *range(f[6], f[7])}; r = np.array([(a, -c, d) for a, c, d in places]); r[:, 2] = np.unwrap(r[:, 2], period=360); r = np.round(r * 10).astype(int); r[:, 2] -= 3600 * (r[0, 2] // 3600)
        t = lambda v: round(v * 10); out.append([f[0], f[4], s, pushed, [*map(int, r[0]), *map(int, np.diff(r, axis=0).ravel())], [v for q, a, c, d, wx, wn in away for v in (q, t(a), t(-c), round(d) % 360, t(wx), t(-wn))]])
    return out, gone

def main():
    outlines, spots, *files = sys.argv[1:]; box = (geo.S, geo.W, geo.N, geo.E); _, shapes = areas(files, box, ['aeroway=aerodrome', 'aeroway=apron', 'aeroway=terminal', 'building', 'aeroway=hangar', 'admin_level=8', 'admin_level=4'], edited=True)
    nodes, ways, _ = cut(files, box, ['n/aeroway=gate', 'n/aeroway=parking_position', 'aeroway', '@']); local = lambda g: shapely.make_valid(geo.to_local(g)); xy = lambda line: np.column_stack(geo.fwd(*np.array([q[:2] for q in line], dtype=float).T))
    fields = [(i, t, local(g)) for i, t, g in shapes if t.get('aeroway') == 'aerodrome']; near = shapely.union_all([g.buffer(60) for *_, g in fields]); shapely.prepare(near)
    here = lambda g: near.intersects(g); aprons = [(t, g) for t, g in ((t, local(g)) for _, t, g in shapes if t.get('aeroway') == 'apron') if here(g)]
    lonlat = shapely.union_all([g.buffer(.002) for _, t, g in shapes if t.get('aeroway') == 'aerodrome']); shapely.prepare(lonlat)
    built = [local(g) for _, t, g in shapes if (t.get('building') or t.get('aeroway') in ('terminal', 'hangar')) and t.get('building') != 'no' and lonlat.intersects(g)]; halls = [local(g) for _, t, g in shapes if t.get('aeroway') == 'terminal' and lonlat.intersects(g)]
    lines = [(t, LineString(xy(p))) for _, p, t in ways.values() if len(p) > 1 and t.get('aeroway')]; taxi = [g for t, g in lines if t['aeroway'] in ('taxiway', 'runway', 'taxilane') and here(g)]; bridges = [g for t, g in lines if t['aeroway'] == 'jet_bridge']
    stands = [Point(*(float(v) for v in geo.fwd(q[0], q[1]))) for q in nodes.values() if q[2].get('aeroway') == 'parking_position']
    adm = lambda k: [(t['name'], geo.to_local(g)) for _, t, g in shapes if t.get('admin_level') == k and t.get('name') and t.get('boundary') == 'administrative']; towns, states = adm('8'), adm('4'); stamp = [int(t['@']) for _, _, t in ways.values() if t.get('@')]
    cards, sites, count, spans = [], [], collections.Counter(), []; moves = []
    for i, t, g in sorted(fields, key=lambda f: -f[2].area):
        rng = random.Random(i); zone = g.buffer(60); own = [b for b in built if zone.intersects(b)]; lanes = [q for q in taxi if zone.intersects(q)]; ramp = Ramp(own, lanes, rng); hall = [h for h in halls if zone.intersects(h)]; gates = [b for b in bridges if zone.intersects(b)] if hall else []; flying = []
        rough = 'yes' if t.get('surface') in ('grass', 'unpaved') else ''; runs = [q for (w, q) in lines if w['aeroway'] == 'runway' and zone.intersects(q)]; longest = max((q.length for q in runs), default=0)
        for b in sorted(gates, key=lambda q: q.length, reverse=True):
            house = min(hall, key=lambda q: q.distance(b)); a, z = Point(b.coords[0]), Point(b.coords[-1])
            if a.distance(house) > z.distance(house): a, z = z, a
            wall = min((s for p in getattr(house, 'geoms', [house]) for s in map(LineString, zip(p.exterior.coords, p.exterior.coords[1:])) if s.length > 6), key=lambda s: s.distance(z)); (x0, y0), (x1, y1) = wall.coords; away = math.degrees(math.atan2(y1 - y0, -(x1 - x0)))
            foot = wall.interpolate(wall.project(z)); 
            if math.sin(math.radians(away)) * (z.x - foot.x) + math.cos(math.radians(away)) * (z.y - foot.y) < 0: away += 180
            path = [xy_ for xy_ in b.coords]; path = path if math.dist(path[-1], (z.x, z.y)) < .01 else path[::-1]; span = [path, away + 270, 0]; spans.append(span)
            if rng.random() > FULL: continue
            for k in ((NARROW, REGIONAL) if rng.random() < .75 else (REGIONAL, NARROW)):
                r = {REGIONAL: 1.4, NARROW: 2}[k]; done = False
                for back in (0, 4, 8, 12, 18):                                  # some way out, where a bridge is drawn right along the wall
                    x, n = turned(z.x, z.y, away + 180, -(LONG[k] / 2 - LONG[k] * .13) - back, r + .6)
                    if ramp.plane(k, x, n, away + 180, 3): done = True; span[0] = path[:-1] + [turned(z.x, z.y, away, back, 0)]; span[2] = 1 if k == REGIONAL else 2; break
                if done: flying.append([k, x, n, away + 180, len(spans) - 1, len(ramp.out) - 1]); break
        served = []
        for f in flying: at = len(ramp.out); ramp.serve(*f[:4]); served.append((at, len(ramp.out)))
        for p in stands:
            if zone.contains(p) and rng.random() < .7: ramp.plane(GA, p.x, p.y, 0 if rng.random() < .5 else 180, .8)
        mine = [(w, q) for w, q in aprons if zone.intersects(q)]; small = 0
        for w, q in mine:
            for part in getattr(q, 'geoms', [q]):
                if part.geom_type != 'Polygon' or part.area < 300: continue
                shapely.prepare(part)
                if FREIGHT.search(w.get('name') or ''):
                    for k, most in ((WIDE, 2), (NARROW, 2)): rows(ramp, part, k, most, .8, rng)
                elif not (hall and gates and any(part.distance(b) < 60 for b in gates)):
                    if longest > 1300: rows(ramp, part, BIZJET, min(6, int(part.area / 9000)), .5, rng)
                    small += rows(ramp, part, GA, min(4 if gates else 26, int(part.area / 700)), ROWS, rng)
        big = sorted((p for _, q in mine for p in getattr(q, 'geoms', [q]) if p.geom_type == 'Polygon'), key=lambda p: -p.area)
        more, gone = moving(ramp, [(*f, *q) for f, q in zip(flying, served)], [LineString(q[0]).buffer(1.6) for q in spans], [q for w, q in lines if w['aeroway'] in ('taxiway', 'taxilane') and zone.intersects(q)], runs, random.Random(i + 'moves')); moves += more
        if gates:
            for p in big[:6]:
                shapely.prepare(p)
                for k in (BAGS, BAGS, VAN) if any(p.distance(b) < 60 for b in gates) else (VAN,): [ramp.lap(p, k) for _ in range(5 if p.area > 100000 and k == BAGS else 1)]
        elif big:
            shapely.prepare(big[0]); ramp.lap(big[0], FUEL, lo=30, hi=70); ramp.lap(big[0], VAN, lo=30, hi=80)
        planes = [o for o in ramp.out if o[0] in LONG]
        for o in list(planes):
            if o[0] in (GA, BIZJET) and rng.random() < .09: ramp.put(CREW, *turned(o[1], o[2], o[3], 1, 3.2 if o[0] == GA else 4.5), rng.random() * 360, 0, .4, .1)
        ramp.out = [o for k, o in enumerate(ramp.out) if k not in gone]
        for o in ramp.out: count[o[0]] += 1
        # in groups a kilometre wide, so that only what is near is gone through
        groups = collections.defaultdict(list); [groups[(round(o[1] / 1000), round(o[2] / 1000))].append(o) for o in ramp.out]
        for (a, b), l in groups.items(): sites.append([a * 1000, -b * 1000, (int(i[1:]) + a * 31 + b * 17) % 9973, [round(v) for k, x, n, h, L in l for v in (k, (x - a * 1000) * 10, (b * 1000 - n) * 10, h, L * 10)]])
        mid = g.representative_point(); town = next((m for m, q in towns if q.contains(mid)), None); state = next((m for m, q in states if q.contains(mid)), None); codes = [t[k] for k in ('iata', 'icao', 'faa') if t.get(k)]
        info = [['City', ', '.join(x for x in (town or ('Outside city limits' if state else None), state) if x)], ['Codes', ', '.join(dict.fromkeys(codes))], ['Size', size(g.area)], ['Runways', str(len({w.get('ref') or id(w) for w, q in lines if w['aeroway'] == 'runway' and zone.intersects(q)}) or '')],
                ['Parked planes and crews', 'Simulated, also those that are pushed back and taxi. They are on the real aprons, gates and taxiways, but are not the planes that are there now' if ramp.out else ''], ['Planes in the air', 'Live, where a receiver hears them'], ['Last updated', said(int(t['@'])) if t.get('@') else said(max(stamp))], ['From', 'OpenStreetMap contributors']]
        polys = [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']; ll = lambda r: [geo.inv(x, n)[::-1] for x, n in r.coords]
        cards.append({'id': f'airport-{i}', 'name': t.get('name') or 'Airfield', 'sub': 'airport', **({} if t.get('name') else {'unnamed': True}), 'rows': [r for r in info if r[1]], 'rings': [pack(ll(r), 1.5) for q in polys for r in (q.exterior, *q.interiors) if len(r.coords) > 3]})
        print(f"{t.get('name') or i}: {len(flying)} of {len(gates)} gates, {len(planes)} planes, {len(more)} of them that move, {len(ramp.out)} more things")
    low = [local(g) for _, t, g in shapes if t.get('aeroway') == 'terminal' and not t.get('height') and not t.get('building:levels') and lonlat.intersects(g)]
    low = [shapely.simplify(p.buffer(.6), .4) for q in low for p in getattr(q, 'geoms', [q]) if p.geom_type == 'Polygon' and any(p.distance(b) < 25 for b in bridges)]; tall = [[[round(v * 10) for x, n in p.exterior.coords[:-1] for v in (x, -n)], HALL] for p in low]
    top = '"asOf":' + json.dumps(day(max(stamp))); put = lambda f, k, l: (Path(f).parent.mkdir(parents=True, exist_ok=True), Path(f).write_text('{' + top + f',"{k}":[' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in l) + ']}\n', encoding='utf-8', newline='\n'))
    put(outlines, 'districts', cards); put(spots, 'sites', sites); bridges = [[[round(v * 10) for x, n in p for v in (x, -n)], round(h) % 360, k] for p, h, k in spans]; text = Path(spots).read_text(encoding='utf-8'); Path(spots).write_text(text.replace('"sites":[', '"bridges":' + json.dumps(bridges, separators=(',', ':')) + (f',\n"every":{rounds.EVERY},"step":{rounds.STEP},"hold":{rounds.HOLD},"moves":' + json.dumps(moves, separators=(',', ':')) if moves else '') + ',\n"halls":' + json.dumps(tall, separators=(',', ':')) + ',\n"sites":[', 1), encoding='utf-8', newline='\n'); print(len(cards), 'airports;', dict(sorted(count.items())), os.path.getsize(outlines) // 1024, '+', os.path.getsize(spots) // 1024, 'KB')


if __name__ == '__main__': main()
