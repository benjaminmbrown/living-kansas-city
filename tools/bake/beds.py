"""Flowerbeds, planted gardens and community garden plots of a whole city, for "beds" of city.json (web/src/live/furniture.ts).

    CITY=<id> python tools/bake/beds.py area.osm.pbf TILES_DIR OUT_DIR

Where a bed lies is OpenStreetMap's (leisure=garden, landuse=flowerbed, landuse=allotments); what grows in it is made up. A small garden is one bed. A large one is mostly lawn, and only its walks are mapped: there beds are laid beside
the walks, and one without walks is left as it is. Community gardens and allotments get rows of plots. Nothing is planted in a building, in water, on a parking lot (a small bed may be an island of one), on a path or a street, or in a garden that is mapped as private.
OUT_DIR gets index.json and one file for each square of CELL metres, as from barriers.py. Needs cargo in PATH, as osm_cut.py does.
"""
import collections, json, math, os, sys
import numpy as np, shapely
from shapely import LineString as Line, Polygon, box
from shapely.affinity import rotate

import geo
from osm_cut import areas, cut, day

CELL, SMALL, PIECE = 8000, 400, 14 # metres, square metres, metres: a larger piece would not follow the ground
BED, ROSES, PLOT = 0, 1, 2 # as in furniture.ts
WIDE = {'motorway': 9, 'trunk': 8, 'primary': 7, 'secondary': 6, 'tertiary': 5, 'residential': 4, 'unclassified': 4, 'service': 2.6, 'track': 1.6, 'footway': 1., 'path': .9, 'cycleway': 1.3, 'steps': 1.1, 'pedestrian': 2.2} # half of a way, metres

def kind(t):
    """What grows there, or None."""
    if t.get('access') in ('private', 'no') or t.get('garden:type') in ('private', 'residential', 'roof_garden') or t.get('location') in ('roof', 'rooftop', 'indoor', 'underground') or t.get('indoor') == 'yes' or t.get('layer', '0') not in ('0', ''): return None
    if t.get('landuse') == 'allotments' or t.get('garden:type') == 'community': return PLOT
    return ROSES if 'rose' in t.get('name', '').lower().split() else BED

def plots(g, wide=1.2, long=6., gap=.9):
    """Rows of plots along the longer side of a community garden."""
    r = shapely.get_coordinates(g.minimum_rotated_rectangle.exterior)[:3]; a, b = r[1] - r[0], r[2] - r[1]; d = a if np.hypot(*a) > np.hypot(*b) else b; turn = math.degrees(math.atan2(d[1], d[0])); c = g.centroid
    q = rotate(g, -turn, origin=c).buffer(-1.); out = []
    if q.is_empty: return out
    x0, y0, x1, y1 = q.bounds; y = y0
    while y + wide <= y1 + .01:
        x = x0
        while x + long / 2 <= x1:
            p = box(x, y, min(x + long, x1), y + wide)
            if q.contains(p): out.append(rotate(p, turn, origin=c))
            x += long + gap
        y += wide + gap
    return out

def whole(g):
    """Parts without holes and small enough to follow the ground."""
    out = []
    for p in shapely.get_parts(g):
        if p.geom_type != 'Polygon' or p.area < 1.2: continue
        x0, y0, x1, y1 = p.bounds; w, h = x1 - x0, y1 - y0
        if p.interiors: c = p.interiors[0].centroid; cut_ = c.x if w >= h else c.y
        elif max(w, h) > PIECE: cut_ = (x0 + x1) / 2 if w >= h else (y0 + y1) / 2
        else: out.append(p); continue
        a, b = (box(x0 - 1, y0 - 1, cut_, y1 + 1), box(cut_, y0 - 1, x1 + 1, y1 + 1)) if w >= h else (box(x0 - 1, y0 - 1, x1 + 1, cut_), box(x0 - 1, cut_, x1 + 1, y1 + 1))
        out += whole(p.intersection(a)) + whole(p.intersection(b))
    return out

def beds(k, g, ways, off):
    """The planted pieces of a garden. `ways` are its paths with half their width, `off` is where nothing grows."""
    if k == PLOT: free = g.difference(shapely.union_all([w.buffer(r + .3) for w, r in ways] + off)); return [p for q in shapely.get_parts(free) if q.geom_type == 'Polygon' and q.area > 25 for p in plots(q)]
    if g.area > SMALL:
        if not ways: return []
        near = shapely.union_all([w.buffer(r + 2.6) for w, r in ways]); g = g.buffer(-.4).intersection(near)
    free = g.difference(shapely.union_all([w.buffer(r + (.5 if g.area > SMALL else .1)) for w, r in ways] + off))
    return whole(free.buffer(-.15).buffer(.15) if free.area > 4 else free)

def row(k, p):
    q = np.round(shapely.get_coordinates(p.simplify(.12).exterior)[:-1] * [10, -10]).astype(int); d = np.diff(q, axis=0)
    return [k, 0, *map(int, q[0]), *map(int, d.ravel())] if len(q) > 2 else None

def main():
    from parkland import Houses
    pbf, tiles, out = sys.argv[1:]; b = geo.S, geo.W, geo.N, geo.E; loc = lambda p: np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T))
    rows = areas([pbf], b, ['leisure=garden', 'landuse=flowerbed', 'landuse=allotments', '@'])[1]; ways = cut([pbf], b, ['highway'])[1]; W = []
    for _, p, t in ways.values():
        if t.get('highway') in WIDE and len(p) > 1 and t.get('area') != 'yes' and t.get('tunnel') in (None, 'no'): W.append((Line(loc(p)), WIDE[t['highway']]))
    wet = [shapely.make_valid(geo.to_local(g)) for _, t, g in areas([pbf], b, ['natural=water', 'leisure=swimming_pool', 'amenity=fountain', 'amenity=parking'])[1] if t.get('parking', 'surface') in ('surface', 'street_side')]
    TW, TN, homes = shapely.STRtree([w for w, _ in W]), shapely.STRtree(wet), Houses(tiles); cells, left, n, newest, done = collections.defaultdict(list), collections.Counter(), collections.Counter(), 0, []
    things = sorted(((i, t, shapely.make_valid(geo.to_local(g))) for i, t, g in rows if t.get('leisure') == 'garden' or t.get('landuse') in ('flowerbed', 'allotments')), key=lambda q: (q[2].area, q[0])) # the small first: a bed within a garden is the bed
    for i, t, g in things:
        k = kind(t)
        if k is None: left['private or not on the ground'] += 1; continue
        near = [(W[j][0], W[j][1]) for j in TW.query(g.buffer(9), 'intersects')]; off = [wet[j].buffer(.3) for j in TN.query(g, 'intersects')] + [q.buffer(.3) for q, _ in homes.on(g)] + [q for q in done if q.intersects(g)] if g.area > SMALL else [wet[j].buffer(.3) for j in TN.query(g, 'intersects') if wet[j].area < 400 or k == PLOT] + [q.buffer(.3) for q, _ in homes.on(g)]
        L = beds(k, g, near, off)
        if not L: left['large, and without walks' if g.area > SMALL else 'no room'] += 1; continue
        for p in L:
            r = row(k, p)
            if r: cells[math.floor(r[2] / 10 / CELL), math.floor(r[3] / 10 / CELL)].append(r); n[k] += 1
        done += [g.buffer(.2)] if g.area > 40 or t.get('landuse') == 'flowerbed' else []; newest = max(newest, int(t.get('@', 0)))
    os.makedirs(out, exist_ok=True); size = 0
    for f in os.listdir(out):
        if f.endswith('.json'): os.remove(os.path.join(out, f)) # this tool's own, of an earlier run
    for (x, z), l in sorted(cells.items()): s = json.dumps(l, separators=(',', ':')); size += len(s); open(f'{out}/{x}_{z}.json', 'w', newline='\n').write(s)
    json.dump({'asOf': day(newest), 'cell': CELL, 'cells': [f'{x}_{z}' for x, z in sorted(cells)]}, open(f'{out}/index.json', 'w', newline='\n'), separators=(',', ':'))
    print(len(things), 'gardens,', dict(n), 'pieces in', len(cells), 'files,', size // 1000, 'kB; left out', dict(left), 'edited to', day(newest))

if __name__ == '__main__': main()
