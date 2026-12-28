"""Small things that stand outdoors: benches, picnic tables, bins, grills, bicycle racks, boards, flagpoles, bleachers, hydrants, water slides, for "furniture" of city.json (web/src/live/furniture.ts).

    CITY=<id> python tools/bake/furniture.py area.osm.pbf GEO_DIR TILES_DIR PARKLAND.json OUT.json [--heights DIR] [--rides RIDES.json]

GEO_DIR is where osm/layers.pkl of the bake is, TILES_DIR the finished tiles (their buildings), PARKLAND.json what parkland.py wrote: a table under one of its shelters is drawn already.
Where things are is OpenStreetMap's. Which way they face is mapped for a few; the others look at the nearest path, or bleachers at the nearest field. What is indoors, on an upper floor, private or in the water is left out,
and what the map would put on the pavement of a street is moved to its edge. OUT.json: {"asOf", "things": [[kind, x, z in 1/10 m, the way it faces in degrees, variant, (for bleachers) length and depth in 1/10 m], ..]}.
A water slide is [15, x, z, 0, 1 if it starts from a tower of its own, then x, z, height over the ground, .. down its whole length]; how high it is comes from the laser survey in DIR (see coasters.py), and where that
shows nothing from its length. Those of RIDES.json, which rides.py wrote for a theme park, are left out. Deck chairs and sunshades by the larger pools that are not private, and the greens of miniature golf courses, are made up.
Run it again after a bake with new buildings. Needs cargo in PATH, as osm_cut.py does.
"""
import collections, json, math, os, pickle, sys
from pathlib import Path
import numpy as np, shapely
from shapely import LineString as Line, Point, Polygon

import geo
from coasters import Survey, fit, samples
from osm_cut import cut, day
from parkland import Houses

BENCH, TABLE, BIN, RECYCLE, GRILL, DRINK, RACK, FIRE, BOARD, GUIDE, FLAG, SEATS, HYDRANT, POST, NEST, SLIDE, LOUNGER, SHADE, GREEN = range(19) # as in furniture.ts
PATHS = ('footway', 'path', 'cycleway', 'pedestrian', 'track', 'steps', 'bridleway'); PITCH = ('pitch', 'track', 'stadium')
HALF = {'motorway': 7, 'trunk': 7, 'primary': 6.5, 'secondary': 6, 'tertiary': 5, 'unclassified': 4, 'residential': 4, 'living_street': 3, 'service': 2.5} # half a street's width where its lanes are not mapped
KEYS = ['amenity=bench', 'amenity=waste_basket', 'amenity=recycling', 'amenity=bbq', 'amenity=drinking_water', 'amenity=bicycle_parking', 'amenity=post_box', 'leisure=picnic_table', 'leisure=firepit', 'leisure=bleachers', 'tourism=information', 'man_made=flagpole', 'man_made=nest_box', 'emergency=fire_hydrant']

def kind(t):
    """What a thing is drawn as and which variant of it, or None."""
    a = t.get('amenity'); stone = t.get('material') in ('concrete', 'stone')
    if a == 'bench': return BENCH, int(t.get('backrest') == 'no') + 2 * int(stone)
    if t.get('leisure') == 'picnic_table': return TABLE, int(stone)
    if a == 'waste_basket': return BIN, 0
    if a == 'recycling': return (RECYCLE, 0) if t.get('recycling_type') != 'centre' else None
    if a == 'bbq': return GRILL, 0
    if a == 'drinking_water': return DRINK, 0
    if a == 'bicycle_parking':
        if t.get('bicycle_parking') in ('shed', 'building', 'lockers', 'wall_loops', 'informal'): return None
        n = t.get('capacity', ''); return RACK, min(8, max(1, round(int(n) / 2))) if n.isdigit() else 3
    if a == 'post_box': return POST, 0
    if t.get('leisure') == 'firepit': return FIRE, 0
    if t.get('leisure') == 'bleachers': return SEATS, 0
    if t.get('tourism') == 'information': return {'board': (BOARD, 0), 'map': (BOARD, 0), 'sign': (BOARD, 1), 'guidepost': (GUIDE, 0)}.get(t.get('information'))
    if t.get('man_made') == 'flagpole': return FLAG, int(t.get('flag:type') == 'national' and t.get('country', 'US') == 'US')
    if t.get('man_made') == 'nest_box': return NEST, 0
    if t.get('emergency') == 'fire_hydrant': return (HYDRANT, 1 if t.get('colour', '').startswith('yellow') else 0) if t.get('fire_hydrant:type', 'pillar') == 'pillar' else None

def outdoors(t): return t.get('indoor') in (None, 'no') and t.get('level', '0') in ('0', '') and t.get('location') not in ('indoor', 'underground', 'roof') and t.get('access') not in ('private', 'no')
def turn(dx, dn): return round(math.degrees(math.atan2(dx, -dn))) % 360
def faces(t):
    """The mapped way it looks, as (east, north), or None."""
    try: d = {'N': 0, 'NE': 45, 'E': 90, 'SE': 135, 'S': 180, 'SW': 225, 'W': 270, 'NW': 315}.get(t.get('direction')); d = math.radians(float(t['direction']) if d is None else d); return math.sin(d), math.cos(d)
    except (KeyError, ValueError): return None

def beside(x, n, line, half, gap=.5):
    """A point no nearer to the middle of a street than its edge and a gap."""
    p = Point(x, n); q = line.interpolate(line.project(p)); d = p.distance(q); w = half + gap
    if d >= w: return x, n
    if d < .05: a, b = line.interpolate(max(0, line.project(p) - 1)), line.interpolate(line.project(p) + 1); l = math.dist(a.coords[0], b.coords[0]) or 1; return q.x - (b.y - a.y) / l * w, q.y + (b.x - a.x) / l * w
    return q.x + (x - q.x) / d * w, q.y + (n - q.y) / d * w

def falling(P, y, start=None):
    """A slide's points and heights from its top down, never rising: `y` as surveyed along P, or None for one that the survey does not show."""
    n = max(1, len(P) // 6); L = float(np.hypot(*np.diff(P, axis=0).T).sum())
    if y is not None and np.mean(y[-n:]) > np.mean(y[:n]) + .8: P, y = P[::-1], y[::-1] # drawn from the pool up
    if y is None or np.max(y) < 1.2: y = np.linspace(max(1.2, min(11., .13 * L if L > 12 else .3 * L)), .5, len(P))
    y = (np.minimum.accumulate(y) + np.maximum.accumulate(y[::-1])[::-1]) / 2; return P, np.maximum(np.minimum(y, .5 + np.linspace(1, 0, len(P)) * L * .8), .5)

def deck(area): return 1.1 if area < 70 else 1.6 if area < 150 else 3 if area < 400 else 4 if area < 900 else 5.5 # as wide() in web/src/engine/pools.ts

def putts(k, g, homes, paths, holes=18):
    """Rows for the greens of a miniature golf course: how many and where is made up, laid out in rows as they fit. Few are mapped one by one."""
    r = shapely.get_coordinates(g.minimum_rotated_rectangle.exterior)[:3]; a, b = r[1] - r[0], r[2] - r[1]
    if np.hypot(*a) < np.hypot(*b): a, b = b, a
    u, v = a / np.hypot(*a), b / np.hypot(*b); o = shapely.get_coordinates(g.centroid)[0]; R = math.hypot(*a, *b) / 2; S = shapely.STRtree(paths); out = []
    for i in range(-int(R // 5.2) - 1, int(R // 5.2) + 2):
        for j in range(-int(R // 9.5) - 1, int(R // 9.5) + 2):
            n = (i * 31 + j * 17 + k) % 1009; x, m = map(float, o + u * (i * 5.2 + (n % 5 - 2) * .2) + v * (j * 9.5 + (n % 7 - 3) * .3)); turned = n % 4 == 3; f = u if turned else v * (1 if (i + j) % 2 else -1); own = Line([(x - f[0] * 3.6, m - f[1] * 3.6), (x + f[0] * 3.6, m + f[1] * 3.6)]).buffer(1.1)
            if not own.within(g) or homes.on(own) or len(S.query(own, 'intersects')) or any(own.intersects(q) for q, _ in out): continue
            out.append((own, [GREEN, round(x * 10), round(-m * 10), turn(*map(float, f)), n % 5]))
    return [r for i, (_, r) in enumerate(out) if len(out) <= holes or i * holes // len(out) != (i - 1) * holes // len(out)]

def loungers(pools, homes, paths, least=180):
    """Rows for deck chairs and sunshades around pools, [(id, outline)]: here and there a few together, made up, as nobody maps them. They look at the water."""
    out, W, S = [], shapely.STRtree([g for _, g in pools]), shapely.STRtree(paths); taken = []
    for k, g in pools:
        if g.area < least: continue
        w = deck(g.area); L = g.buffer(w * .56, quad_segs=2).exterior; n = int(L.length // 1.15)
        for i in range(n):
            group = i // 5; own = math.sin(k % 100003 * 1.7 + group * 12.9898) * 43758.5453 % 1
            if own > .42: continue
            p = L.interpolate(i * 1.15); q = g.exterior.interpolate(g.exterior.project(p)); x, m = p.x, p.y; dx, dn = q.x - x, q.y - m; d = math.hypot(dx, dn)
            if d < .3 or len(W.query(p, 'dwithin', distance=1.05)) or len(S.query(p, 'dwithin', distance=1.6)) or homes.on(p.buffer(1.2)) or any(math.dist((x, m), o) < 1. for o in taken[-400:]): continue
            taken.append((x, m)); last = i % 5 == 4; back = .35 if last else 0; out.append([SHADE if last else LOUNGER, round((x - dx / d * back) * 10), round(-(m - dn / d * back) * 10), turn(dx, dn), int(own * 1000) % 4])
    return out

def slides(ways, loc, homes, heights, rides):
    """Rows for the water slides, how many were left out, and the time of the newest."""
    survey = Survey(heights) if heights else None; drawn = [(r[2] / 10, -r[3] / 10) for r in json.load(open(rides, encoding='utf8'))['slides']] if rides else []; got, left, newest = [], collections.Counter(), 0
    for k, (_, p, t) in sorted(ways.items()):
        if t.get('attraction') != 'water_slide': continue
        c = loc(p); L = Line(c)
        if p[0] == p[-1] or L.length < 3: left['a slide without a way down'] += 1; continue
        if any(min(math.dist(d, c[0]), math.dist(d, c[-1])) < 3 for d in drawn): left['a slide of the theme park'] += 1; continue
        P = samples(L, 1.5 if L.length > 12 else 1.); inside = np.mean([any(q.contains(Point(o)) for q, _ in homes.on(Point(o).buffer(.2))) for o in P])
        if inside > .4 or not outdoors(t): left['a slide indoors'] += 1; continue
        y = fit(P, survey, np.zeros(len(P), bool), None, 25, 1.4)[0] if survey and len(P) > 3 else None; got.append(falling(P, y)); newest = max(newest, int(t['@']))
    rows, towers = [], []
    for P, y in sorted(got, key=lambda g: -g[1][0]):
        x, n = P[0]; own = y[0] > 1.8 and not any(math.dist(P[0], o) < 4.5 for o in towers) and not any(np.hypot(*(Q[-1] - P[0])) < 2.5 for Q, _ in got) and not homes.on(Point(x, n).buffer(1.5))
        if own: towers.append((x, n))
        rows.append([SLIDE, round(x * 10), round(-n * 10), 0, int(own), *[round(float(v) * 10) for (a, b), h in zip(P, y) for v in (a, -b, h)]])
    return rows, left, newest

def main():
    a = sys.argv[1:]; opt = {}
    for k in ('heights', 'rides'):
        if f'--{k}' in a: i = a.index(f'--{k}'); opt[k] = a[i + 1]; del a[i:i + 2]
    pbf, geodir, tiles, parks, out = a; nodes, ways, _ = cut([pbf], (geo.S, geo.W, geo.N, geo.E), KEYS + ['attraction=water_slide', 'leisure=swimming_pool', 'leisure=miniature_golf', 'highway', 'leisure=pitch', 'leisure=track', 'leisure=stadium', '@']); left = collections.Counter(); newest = 0
    loc = lambda p: np.column_stack(geo.fwd(*np.array(p, float).T)); paths, streets, half, fields = [], [], [], []
    for _, p, t in ways.values():
        h = t.get('highway')
        if len(p) < 2: continue
        if t.get('leisure') in PITCH and len(p) > 3: fields.append(Polygon(loc(p)))
        if h in PATHS: paths.append(Line(loc(p)))
        elif h and h.replace('_link', '') in HALF and t.get('tunnel') in (None, 'no'):
            streets.append(Line(loc(p))); n = t.get('lanes', ''); half.append(int(n) * 1.65 + .5 if n.isdigit() else HALF[h.replace('_link', '')])
    P, S, Q = shapely.STRtree(paths), shapely.STRtree(streets), shapely.STRtree(fields); W = shapely.STRtree([r[0] for r in pickle.load(open(f'{geodir}/osm/layers.pkl', 'rb'))['water']]); homes = Houses(tiles)
    roofs = shapely.STRtree([Polygon([(r[i] / 10, -r[i + 1] / 10) for i in range(4, 12, 2)]) for r in json.load(open(parks, encoding='utf8'))['roofs']]); rows, seen = [], collections.defaultdict(list)
    things = [(k, [(q[0], q[1])], q[2]) for k, q in nodes.items() if q[2]] + [(k, p, t) for k, (_, p, t) in ways.items() if not t.get('highway') and t.get('leisure') not in (*PITCH, 'swimming_pool', 'miniature_golf') and t.get('attraction') != 'water_slide']
    for k, p, t in sorted(things, key=lambda q: q[0]):
        v = kind(t)
        if v is None: continue
        if not outdoors(t): left['indoors or private'] += 1; continue
        c = loc(p); size = []
        if len(c) > 2: g = Polygon(c) if len(c) > 3 else Line(c); x, n = g.centroid.coords[0]
        else: x, n = c.mean(0)
        x, n = float(x), float(n); at = Point(x, n)
        if v[0] == SEATS:
            if len(c) < 4: left['bleachers without a shape'] += 1; continue
            r = shapely.get_coordinates(g.minimum_rotated_rectangle.exterior)[:3]; a, b = r[1] - r[0], r[2] - r[1]
            if np.hypot(*a) < np.hypot(*b): a, b = b, a
            L, D = map(float, (np.hypot(*a), np.hypot(*b)))
            if not (2 < L < 70 and 1 < D < 16): left['bleachers of an odd size'] += 1; continue
            f = b / D; j = Q.query_nearest(at, max_distance=60)
            if len(j): q = shapely.shortest_line(at, fields[j[0]]).coords[-1]; f = f if np.dot(f, np.array(q) - (x, n)) >= 0 else -f
            size = [round(L * 10), round(D * 10)]; f = tuple(map(float, f))
        else:
            for j in S.query(at.buffer(14), 'intersects'): x, n = beside(x, n, streets[j], half[j])
            at = Point(x, n); f = faces(t)
        if len(W.query(at, 'within')): left['in the water'] += 1; continue
        if v[0] != FLAG and any(q.buffer(.1).intersects(at) for q, _ in homes.on(at.buffer(.2))): left['in a building'] += 1; continue
        if v[0] == TABLE and len(roofs.query(at, 'within')): left['under a shelter that has tables'] += 1; continue
        if any(math.dist(o, (x, n)) < .9 for o in seen[v[0]]) if len(seen[v[0]]) < 4000 else False: left['twice'] += 1; continue
        seen[v[0]].append((x, n))
        if f is None:
            j = P.query_nearest(at, max_distance=30)
            if not len(j): j = S.query_nearest(at, max_distance=30); src = streets
            else: src = paths
            q = shapely.shortest_line(at, src[j[0]]).coords[-1] if len(j) else None; f = (q[0] - x, q[1] - n) if q and math.dist(q, (x, n)) > .3 else (math.sin(k), math.cos(k))
        rows.append([v[0], round(x * 10), round(-n * 10), turn(*f), v[1], *size]); newest = max(newest, int(t['@']))
    down, less, last = slides(ways, loc, homes, opt.get('heights'), opt.get('rides')); rows += down; left += less; public = [(k, shapely.make_valid(Polygon(loc(p)))) for k, (_, p, t) in sorted(ways.items()) if t.get('leisure') == 'swimming_pool' and len(p) > 3 and t.get('access') not in ('private', 'no') and outdoors(t)]; rows += loungers([(k, g) for k, g in public if g.geom_type == 'Polygon'], homes, [*paths, *(Line(loc(p)) for _, p, t in ways.values() if t.get('attraction') == 'water_slide')])
    for k, (_, p, t) in sorted(ways.items()):
        if t.get('leisure') == 'miniature_golf' and len(p) > 3 and outdoors(t) and 'building' not in t: rows += putts(k, shapely.make_valid(Polygon(loc(p))), homes, paths)
    newest = max(newest, last)
    Path(out).parent.mkdir(parents=True, exist_ok=True); Path(out).write_text(f'{{"asOf":{json.dumps(day(newest))},"things":[' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows) + ']}\n', encoding='utf8', newline='\n')
    print(len(rows), 'things', dict(collections.Counter(r[0] for r in rows)), 'left out', dict(left), os.path.getsize(out) // 1024, 'KB, edited to', day(newest))

if __name__ == '__main__': main()
