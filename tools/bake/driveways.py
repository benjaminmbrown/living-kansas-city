"""Where a car can stand in the driveways of homes that OpenStreetMap has, for "driveways" of city.json (web/src/live/parked.ts).

    CITY=<id> python tools/bake/driveways.py area.osm.pbf TILES OUT_DIR [--cores N]

The page lays a driveway to each house near a street by itself and leaves cars in some of them; where one is mapped it lays none, and finds the place for a car here. TILES are the city's tiles, for the
houses as they are drawn. A driveway counts when an end of it lies by a building of a house's size. The place is the first straight stretch from there outwards that is long enough for a car. Nothing is said of whose
it is, nor of a car that was ever seen there: which have one is drawn by lot in the page. OUT_DIR gets index.json and one file for each square of CELL metres, rows of x, z at the house's end, metres east and south
to the other end, all in tenths of a metre. Needs cargo in PATH, as osm_cut.py does.
"""
import argparse, json, os, sys
from multiprocessing import Pool
import numpy as np, shapely
from shapely import LineString as Line, Point
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

CELL, WIDE = 8000, 3.0 # metres: a square of the files; how wide the map draws a mapped driveway
LEAST, MOST, OFF = 7.6, 26, .35 # of a stretch: shortest, longest, and how far its line may stray from straight
HOUSE = (55, 650) # square metres of what may be a home
BY = 7 # metres from its end to the house

def straight(xy):
    """The first straight stretch of a line that is long enough, as two points, or None. It starts within a few cars' length of the line's start."""
    g = Line(xy)
    for s in np.arange(0, min(24, g.length - LEAST) + 1e-6, 1.5):
        a = np.array(g.interpolate(s).coords[0]); best = None
        for e in np.arange(s + LEAST, min(s + MOST, g.length) + 1e-6, 1.5):
            b = np.array(g.interpolate(e).coords[0]); chord = Line([a, b]); mid = [g.interpolate(q) for q in np.arange(s, e, 1.)]
            if max(chord.distance(q) for q in mid) > OFF: break
            best = b
        if best is not None: return a, best
    return None

def place(xy, houses):
    """Where a car can stand on a driveway: from the end by a house outwards, clear of every building. `houses` are (outline, ..) near it."""
    g = Line(xy); homes = [h for h in houses if HOUSE[0] <= h.area <= HOUSE[1]]
    if g.length < LEAST or not homes: return None
    ends = [min(h.distance(Point(q)) for h in homes) for q in (xy[0], xy[-1])]
    if min(ends) > BY: return None
    if ends[1] < ends[0]: xy = xy[::-1]
    # what lies under a roof is a garage or a carport, or the house itself; the car stands outside it
    free = Line(xy).difference(shapely.union_all([h.buffer(.2) for h in houses])); parts = [p for p in shapely.get_parts(free) if p.length >= LEAST]
    if not parts: return None
    p = min(parts, key=lambda p: Line(xy).project(Point(p.coords[0]))); got = straight(np.array(p.coords))
    if got is None: return None
    a, b = got; side = Line([a, b]).buffer(1.1, cap_style='flat') # not with a corner in a wall
    return None if any(side.intersects(h) for h in houses) else (a, b)

def square(job):
    from parkland import Houses
    tiles, ways = job; H, out = Houses(tiles), []
    for xy in ways:
        g = Line(xy)
        if g.length < LEAST: continue
        r = place(xy, [q for q, _ in H.on(g.buffer(BY + 1))])
        if r: out.append(r)
    return out

def main():
    a = argparse.ArgumentParser(description=__doc__.split('\n')[0]); a.add_argument('pbf'); a.add_argument('tiles'); a.add_argument('out'); a.add_argument('--cores', type=int, default=2); o = a.parse_args()
    import geo
    from osm_cut import cut, day
    _, ways, _ = cut([o.pbf], (geo.S, geo.W, geo.N, geo.E), ['service=driveway', '@']); by = {}; n = 0
    for i, (_, pts, t) in sorted(ways.items()):
        if t.get('service') != 'driveway' or t.get('tunnel') not in (None, 'no') or t.get('bridge') not in (None, 'no') or t.get('access') == 'no': continue
        xy = np.array([geo.fwd(*q[:2]) for q in pts], float)
        if len(xy) < 2: continue
        n += 1; m = xy.mean(0); by.setdefault((int(m[0] // 1000), int(m[1] // 1000)), []).append(xy)
    with Pool(o.cores) as P: got = [r for l in P.imap(square, [(o.tiles, by[k]) for k in sorted(by)], 4) for r in l]
    cells, taken = {}, set()
    for p, q in got:
        k = (round(p[0] / 4), round(p[1] / 4)) # two that share an end have room for one
        if k in taken: continue
        taken.add(k); cells.setdefault(f'{int(p[0] // CELL)}_{int(-p[1] // CELL)}', []).append([round(p[0] * 10), round(-p[1] * 10), round((q[0] - p[0]) * 10), round((p[1] - q[1]) * 10)])
    os.makedirs(o.out, exist_ok=True)
    for f in os.listdir(o.out):
        if f.endswith('.json'): os.remove(f'{o.out}/{f}')
    for k, l in cells.items(): json.dump(sorted(l), open(f'{o.out}/{k}.json', 'w'), separators=(',', ':'))
    json.dump({'asOf': day(max(int(t.get('@', 0)) for _, _, t in ways.values())), 'cell': CELL, 'cells': sorted(cells)}, open(f'{o.out}/index.json', 'w'), separators=(',', ':'))
    print(f'{n} driveways mapped, {sum(map(len, cells.values()))} by a home with room for a car, {len(cells)} files')

if __name__ == '__main__': main()
