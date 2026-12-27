"""Where made-up machines, trucks and crews work at real landfills, transfer stations, recycling yards and scrap yards.
  CITY=<city> python tools/bake/waste.py SPOTS.json area.osm.pbf [another.osm.pbf ...] [--more MORE.json]
SPOTS.json is for "waste.sites" of city.json (web/src/live/sites.ts, in the rows of tools/bake/sites.py). The sites are as mapped in OpenStreetMap, or in MORE, which also says where on a site the
work is: "work": [[kind, ring], ...] with rings of [x, z] in the map's metres and the kinds of DOES below; an empty list for a site where nothing moves; and what
stands in rows, as containers do: "rows": [[kind of machine, [x, z], [x, z], metres apart, heading], ...]. MORE is keyed by the OpenStreetMap id, or by an id
of x and a number with a "ring" of its own. What stands there is made up. It keeps clear of buildings, streets, tracks and water."""
import collections, json, math, os, random, sys
from pathlib import Path
import numpy as np, shapely
from shapely.geometry import LineString, Point, Polygon

import geo
from osm_cut import areas, cut, day
from sites import CREW, DIGGER, DOZER, HAULER, LOADER, PICKUP, PILE, Free

RUBBISH, COMPACTOR, BOX, HEAP, WINDROW = 29, 38, 39, 40, 41
ROOM = {DIGGER: 8, PICKUP: 3.2, PILE: 5.5, CREW: 1.2, RUBBISH: 5, BOX: 3.8, HEAP: 5}
DOES = {  # what drives up and down (from, to metres), what stands (at least, at most), garbage trucks that come and go
    'face': ([(COMPACTOR, 28, 50), (COMPACTOR, 28, 50), (DOZER, 22, 45), (HAULER, 50, 110)], [(RUBBISH, 2, 4), (HEAP, 4, 7), (CREW, 2, 3), (PICKUP, 1, 1)], 3),
    'yard': ([(LOADER, 14, 34)], [(BOX, 3, 6), (RUBBISH, 1, 2), (PILE, 1, 2), (CREW, 1, 3), (PICKUP, 1, 2)], 1),
    'compost': ([(LOADER, 20, 45)], [(PILE, 1, 2), (DIGGER, 1, 1), (CREW, 1, 2)], 0),
    'dropoff': ([], [(BOX, 2, 5), (CREW, 1, 2)], 0),
    'scrap': ([(LOADER, 12, 28)], [(DIGGER, 1, 2), (BOX, 3, 6), (PILE, 1, 3), (CREW, 1, 2)], 0)}
WIDE = {'motorway': 13, 'trunk': 13, 'primary': 11, 'secondary': 10, 'tertiary': 8, 'residential': 6, 'unclassified': 6}


def kind_of(t):
    if t.get('landuse') == 'landfill': return None if t.get('informal') == 'yes' else 'face'
    if t.get('amenity') == 'waste_transfer_station': return 'dropoff' if 'hazard' in t.get('waste', '') else 'yard'
    if t.get('amenity') == 'recycling': return 'dropoff' if t.get('recycling_type') == 'centre' or t.get('name') and t['name'] not in ('Trash Compactor', 'Clothing Donation', 'Planet Aid') else None
    return 'scrap' if t.get('industrial') == 'scrap_yard' or t.get('landuse') == 'industrial' and 'Metals Recycling' in t.get('name', '') else None

def windrows(free, rng):
    """Ridges side by side the long way of the ground, with a lane between them, and room left at one end."""
    box = shapely.minimum_rotated_rectangle(free.g).exterior.coords; a, b, c = (np.array(q) for q in box[:3]); u, v = (b - a, c - b) if math.dist(a, b) >= math.dist(b, c) else (c - b, a - b); o = b if math.dist(a, b) < math.dist(b, c) else a
    L, W = np.hypot(*u), np.hypot(*v); u, v = u / L, v / W; h = math.degrees(math.atan2(*u)) % 360; out = []
    for s in np.arange(6, W - 5, 13):
        for k in np.arange(13, L * .8 - 10, 19.6):
            m = o + u * k + v * s
            if rng.random() < .88 and all(free.g.contains(Point(*(m + u * e + v * f))) for e in (-10, 10) for f in (-3, 3)): out.append([WINDROW, *m, h, 0]); free.taken += [(*(m + u * e), 3.2) for e in (-8, -4, 0, 4, 8)]
    return out

def work(free, kind, rng):
    """[what, x, north, heading, length] of everything on one piece of ground."""
    runs, stands, comers = DOES[kind]; rows = windrows(free, rng) if kind == 'compost' else []; x0, n0, x1, n1 = free.box; out = rows; far = max(x1 - x0, n1 - n0)
    mid = next((p for p in ((rng.uniform(x0, x1), rng.uniform(n0, n1)) for _ in range(3000)) if free.ok(*p, 9 if kind == 'face' else 4)), None)
    if mid is None: return out
    for k, lo, hi in runs:
        p = free.run(mid, min(far, 75), lo, hi, 160)
        if p: out.append([k, *p])
    for _ in range(comers):                                                    # a long narrow round to drive, 9 m from side to side
        for _ in range(200):
            a, d, L, h = rng.random() * math.tau, min(far, 150) * math.sqrt(rng.random()), rng.uniform(40, 130), rng.random() * 360; x, n = mid[0] + math.sin(a) * d, mid[1] + math.cos(a) * d; r = math.radians(h); u = (math.sin(r), math.cos(r)); way = [(x + u[0] * k, n + u[1] * k) for k in np.arange(-L / 2, L / 2 + .1, 6)]
            if all(free.ok(*s, 7) for s in way): free.taken += [(*s, 7) for s in way]; out.append([RUBBISH, x, n, h, L]); break
    for k, lo, hi in stands:
        side = rng.random() * 360
        for _ in range(rng.randint(lo, hi)):
            p = free.spot(ROOM[k], mid, 45 if k != PICKUP else 70)
            if p: out.append([k, p[0], p[1], side + rng.uniform(-8, 8) if k in (RUBBISH, BOX) else p[2], 0])
    return out


def main():
    args = sys.argv[1:]; more = {}
    if '--more' in args: i = args.index('--more'); more = {m['id']: m for m in json.loads(Path(args[i + 1]).read_text(encoding='utf-8'))}; del args[i:i + 2]
    spots, *files = args; box = (geo.S, geo.W, geo.N, geo.E); local = lambda g: shapely.make_valid(geo.to_local(g)); _, shapes = areas(files, box, ['landuse=landfill', 'landuse=industrial', 'amenity=waste_transfer_station', 'amenity=recycling', 'building', 'natural=water'], edited=True); _, ways, _ = cut(files, box, ['highway', 'railway=rail', '@'])
    ring = lambda r: shapely.make_valid(Polygon([(x, -z) for x, z in r])); found = [(i, kind_of(t), local(g), t) for i, t, g in shapes if kind_of(t) or i in more]; found += [(i, 'yard', ring(m['ring']), {}) for i, m in more.items() if m.get('ring')]
    zone = shapely.union_all([shapely.box(*g.buffer(60).bounds) for _, _, g, _ in found]); shapely.prepare(zone); solid = [g for g in (local(g) for _, t, g in shapes if (t.get('building') and t['building'] not in ('no', 'roof')) or t.get('natural') == 'water') if zone.intersects(g)]; roads = []
    for _, p, t in ways.values():
        k = t.get('highway'); w = 6 if t.get('railway') else WIDE.get((k or '').removesuffix('_link'), 3.2 if k == 'service' else 0)
        if w and len(p) > 1 and t.get('tunnel') != 'yes':
            l = LineString(np.column_stack(geo.fwd(*np.array([q[:2] for q in p], dtype=float).T)))
            if zone.intersects(l): roads.append(l.buffer(w))
    bare = []; st, rt = shapely.STRtree(solid), shapely.STRtree(roads); rows, count = [], collections.Counter()
    for i, kind, g, t in sorted(found, key=lambda f: f[0]):
        m = more.get(i, {}); own = i.startswith('x'); places = [(k, ring(r).intersection(g) if not own else ring(r)) for k, r in m['work']] if 'work' in m else [(kind, g)]; rng = random.Random(i); stuff = []
        for k, a in places:
            if a.area < 3000 and k != 'face' and t.get('building'): a = a.buffer(22)                   # only the hall is on the map: the yard round it
            hits = [solid[j].buffer(2.5) for j in st.query(a, 'intersects')] + [roads[j] for j in rt.query(a, 'intersects')]; a = a.buffer(-1).difference(shapely.union_all(hits)) if hits else a.buffer(-1)
            if a.area < 150: continue
            new = work(Free(a, rng), k, rng); stuff += new
            if k in ('face', 'compost') and new:                                            # where they work there is no grass: the ring that was drawn, or round what stands there
                b = (a if 'work' in m else shapely.MultiPoint([q[1:3] for q in new]).convex_hull.buffer(25).intersection(a)).simplify(2); b = max(getattr(b, 'geoms', [b]), key=lambda q: q.area); bare.append([round(v) for x, n in b.exterior.coords[:-1] for v in (x, -n)])
        for k, (x0, z0), (x1, z1), every, h in m.get('rows', []):                                    # what stands in a row, with gaps
            for s in np.arange(0, math.dist((x0, z0), (x1, z1)), every):
                f = s / math.dist((x0, z0), (x1, z1))
                if rng.random() < .72: stuff.append([k, x0 + (x1 - x0) * f, -(z0 + (z1 - z0) * f), h + rng.uniform(-4, 4), 0])
        if not stuff: continue
        mid = g.representative_point(); rows.append([round(mid.x), round(-mid.y), int(i[1:]) % 9973, [round(v) for k, x, n, h, L in stuff for v in (k, (x - mid.x) * 10, (mid.y - n) * 10, h % 360, L * 10)]]); count.update(q[0] for q in stuff)
    stamp = max(int(t['@']) for _, t, _ in shapes if t.get('@')); Path(spots).parent.mkdir(parents=True, exist_ok=True); Path(spots).write_text('{"asOf":"%s","sites":[' % day(stamp) + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows) + '],\n"bare":' + json.dumps(bare, separators=(',', ':')) + '}\n', encoding='utf-8', newline='\n')
    print(len(found), 'sites,', len(rows), 'with work on them;', dict(sorted(count.items())), os.path.getsize(spots) // 1024, 'KB')


if __name__ == '__main__': main()
