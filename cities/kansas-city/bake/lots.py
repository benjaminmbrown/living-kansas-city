"""Platte County, Missouri: the outlines of lots, so that lawns end where the property does.
  lots.py <DIR>     reads <DIR>/platte.json, which platte.py fetched; writes ../static/lots/
A file for each tile with lots in it: "l", outlines, and "s", the lines two lots share, as [lot, lot, x0, z0, x1, z1] with the second lot on the right hand
of the way from the first end to the second. Tenths of a metre from the middle of the tile, z to the south. Shapes only: no number, address, value or owner.
Lots of more than BIG are left out, as nobody mows a farm. Needs numpy and shapely (tools/bake/requirements.txt)."""
import collections, json, os, shutil, sys
HERE = os.path.dirname(os.path.abspath(__file__)); os.environ.setdefault('CITY', 'kansas-city'); sys.path.insert(0, os.path.join(HERE, '../../../tools/bake'))
BIG, SMALL, REACH = 20000, 60, 14        # square metres at most and at least; metres past the edge of a tile

def outline(rings):
    """The largest piece of an Esri shape, without its holes."""
    import numpy as np, shapely
    from geo import fwd
    best = None
    for r in rings:
        if len(r) < 4: continue
        for p in shapely.get_parts(shapely.make_valid(shapely.polygons(np.column_stack(fwd(*np.array(r).T))))):
            if p.geom_type == 'Polygon' and (best is None or p.area > best.area): best = p
    return shapely.polygons(shapely.get_exterior_ring(best)) if best is not None else None
def shared(a, b):
    """The line between two lots as [(x0, y0, x1, y1)], b on the right hand."""
    import shapely
    from shapely.ops import linemerge
    g = shapely.intersection(a.exterior, shapely.buffer(b, .45)); g = linemerge(g) if g.geom_type == 'MultiLineString' else g; out = []
    for l in shapely.get_parts(g):
        if l.geom_type != 'LineString' or l.length < 1.5: continue
        c = shapely.simplify(l, .25).coords
        for (x0, y0), (x1, y1) in zip(c, c[1:]):
            L = ((x1 - x0) ** 2 + (y1 - y0) ** 2) ** .5
            if L < 1: continue
            mx, my, nx, ny = (x0 + x1) / 2, (y0 + y1) / 2, (y1 - y0) / L, -(x1 - x0) / L; r, s = (b.distance(shapely.Point(mx + nx * k, my + ny * k)) for k in (.9, -.9))
            if abs(r - s) > .2: out.append((x0, y0, x1, y1) if r < s else (x1, y1, x0, y0))
    return out
def main(src):
    import numpy as np, shapely
    from shapely import STRtree
    from geo import TILE, X0, N0, X1, N1
    d = json.load(open(f'{src}/platte.json')); lots, seen = [], set()
    for f in d['parcels']:
        g = outline((f.get('geometry') or {}).get('rings') or [])
        if g is None or not SMALL <= g.area <= BIG: continue
        x0, y0, x1, y1 = g.bounds; k = (round(x0), round(y0), round(x1), round(y1), round(g.area))   # flats of one building are drawn on top of one another
        if k in seen or x1 < X0 or x0 > X1 or y1 < N0 or y0 > N1: continue
        seen.add(k); lots.append(g)
    A = np.array(lots, dtype=object); a, b = STRtree(A).query(A, predicate='dwithin', distance=.4); sides = [(int(i), int(j), s) for i, j in zip(a, b) if i < j for s in shared(A[i], A[j])]
    tiles = collections.defaultdict(lambda: ([], []))
    def over(x0, y0, x1, y1): return [(x, y) for x in range(int((x0 - REACH) // TILE), int((x1 + REACH) // TILE) + 1) for y in range(int((y0 - REACH) // TILE), int((y1 + REACH) // TILE) + 1)]
    for i, g in enumerate(A):
        for t in over(*g.bounds): tiles[t][0].append(i)
    for s in sides:
        x0, y0, x1, y1 = s[2]
        for t in over(min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)): tiles[t][1].append(s)
    dest = f'{HERE}/../static/lots'; shutil.rmtree(dest, ignore_errors=True); os.makedirs(dest); names = []
    for (tx, ty), (own, ss) in sorted(tiles.items()):
        at = lambda x, y: [round((x - tx * TILE - TILE / 2) * 10), -round((y - ty * TILE - TILE / 2) * 10)]; num = {i: k for k, i in enumerate(own)}
        body = {'l': [[v for p in shapely.simplify(A[i], .2).exterior.coords[:-1] for v in at(*p)] for i in own], 's': [[num[i], num[j], *at(*s[:2]), *at(*s[2:])] for i, j, s in ss if i in num and j in num]}
        json.dump(body, open(f'{dest}/{tx}_{ty}.json', 'w'), separators=(',', ':')); names.append(f'{tx}_{ty}')
    json.dump({'updated': d['edited']['parcels'], 'by': 'City of Parkville and Platte County, Missouri', 'tiles': names}, open(f'{dest}/index.json', 'w'), separators=(',', ':'))
    print(len(lots), 'lots,', len(sides), 'shared lines,', len(names), 'tiles,', sum(os.path.getsize(f'{dest}/{n}') for n in os.listdir(dest)) >> 10, 'kB, largest', max(os.path.getsize(f'{dest}/{n}') for n in os.listdir(dest)) >> 10, 'kB')
if __name__ == '__main__': main(sys.argv[1])
