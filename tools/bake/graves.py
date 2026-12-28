"""Headstones of a whole city, for "graves" of city.json (web/src/live/furniture.ts).

    CITY=<id> python tools/bake/graves.py area.osm.pbf HEIGHTS_DIR OUT_DIR

Which land is a cemetery is OpenStreetMap's (landuse=cemetery, amenity=grave_yard). Where a stone stands, and how high it is, was measured: a laser survey leaves a single raised spot in the lawn for it. The look of a stone is made up, and
nothing says whose it is. HEIGHTS_DIR is that of pitch.py: <tx>_<ty>.npz for each tile of 1 km, `h` being the height above the ground in 1/4 m, a byte for each metre, north at the top, with some metres of the neighbours on every side.
The survey misses many stones, and markers level with the lawn altogether. A lawn has a few such spots without any stone (SPARSE per hectare or less, counted on golf courses and in parks), so a cemetery with no more than that gets none.
OUT_DIR gets index.json and one file for each square of CELL metres: [[kind, height, x, z, the way its row runs], ..] in tenths of a metre, z to the south, and degrees from east to north; it faces across its row. Needs cargo in PATH, as osm_cut.py does.
"""
import collections, json, math, os, sys
import numpy as np, shapely
from scipy.ndimage import maximum_filter, uniform_filter
from scipy.spatial import cKDTree
from shapely import LineString as Line

import geo
from beds import WIDE
from osm_cut import areas, cut, day

CELL, SPARSE = 8000, 13
SLAB, TALL, LOW = 0, 1, 2 # as in furniture.ts

def spots(h, building=None):
    """Which metres of the raster hold one raised thing alone: at least 1/2 m high, and low ones of 1/4 m, which count only near others. Trees and what is near a building are none."""
    h = h.astype(int); off = maximum_filter(h, 5) > 8
    if building is not None: off |= maximum_filter(building, 7) > 0
    n = uniform_filter((h > 0).astype(float), 3, mode='constant') * 9; top = h == maximum_filter(h, 3)
    return (h >= 2) & ~off & top & (n < 3.5), (h == 1) & ~off & top & (n < 3.5)

def rows_run(P):
    """The way rows of stones run, in degrees from east to north, under 180: most neighbours are in the same row. North to south if they are too few to tell, so that they face east as is usual."""
    if len(P) < 40: return 90
    d = np.concatenate([P[j] - P[i] for i, j in [cKDTree(P).query_pairs(9, output_type='ndarray').T]]); l = np.hypot(*d.T); d, l = d[l > 1.5], l[l > 1.5]
    if len(d) < 60: return 90
    a = np.degrees(np.arctan2(d[:, 1], d[:, 0])) % 180; best = max(range(0, 180, 3), key=lambda t: (np.abs((a - t + 90) % 180 - 90) < 4).sum() + .001 * (t == 90)); share = (np.abs((a - best + 90) % 180 - 90) < 4).mean()
    return best if share > .085 else 90 # by chance it would be 1 in 20

def stones(g, at, low, high):
    """The stones of a cemetery: x, north, height in m. `at` and `low` are points, `high` the heights of the first; None if there are no more than a lawn has."""
    if len(at) / g.area * 1e4 <= SPARSE or len(at) < 5: return None
    T = cKDTree(at); near = T.query(at, 2)[0][:, 1] < 15; keep = [(x, y, v) for (x, y), v, n in zip(at, high, near) if n]
    if len(low): keep += [(x, y, .3) for (x, y), n in zip(low, T.query_ball_point(low, 8, return_length=True)) if n >= 2]
    return np.array(keep) if len(keep) > 4 else None

class Heights:
    def __init__(self, folder): self.dir, self.have = folder, {}
    def within(self, g):
        """The spots inside a shape: those of 1/2 m and more, their heights, and the low ones."""
        out = [], [], []; x0, y0, x1, y1 = g.bounds
        for i in range(math.floor(x0 / 1000), math.floor(x1 / 1000) + 1):
            for j in range(math.floor(y0 / 1000), math.floor(y1 / 1000) + 1):
                if (i, j) not in self.have:
                    f = f'{self.dir}/{i}_{j}.npz'; v = None
                    if os.path.exists(f): d = np.load(f); h = d['h']; n = len(h); e = (n - 1000) // 2; b = np.unpackbits(d['building'])[:n * n].reshape(n, n) if 'building' in d.files else None; s = slice(e, e + 1000); v = [q[s, s] for q in (*spots(h, b), h)]
                    self.have[i, j] = v
                v = self.have[i, j]
                if v is None: continue
                for k in (0, 1):
                    r, c = np.nonzero(v[k]); p = np.column_stack([i * 1000 + c + .5, j * 1000 + 999.5 - r]); m = shapely.contains_xy(g, p[:, 0], p[:, 1]) if len(p) else np.zeros(0, bool); out[2 * k].extend(p[m])
                    if not k: out[1].extend(v[2][r[m], c[m]] / 4)
        return np.array(out[0]).reshape(-1, 2), np.array(out[1]), np.array(out[2]).reshape(-1, 2)

def main():
    pbf, folder, out = sys.argv[1:]; b = geo.S, geo.W, geo.N, geo.E; loc = lambda p: np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T)); W = []
    for _, p, t in cut([pbf], b, ['highway', 'barrier'])[1].values():
        w = WIDE.get(t.get('highway'), 1.5 if t.get('barrier') else None)
        if w and len(p) > 1: W.append(Line(loc(p)).buffer(w + .8))
    wet = [shapely.make_valid(geo.to_local(g)) for _, t, g in areas([pbf], b, ['natural=water', 'amenity=parking'])[1]]; W += wet; T = shapely.STRtree(W); H = Heights(folder); cells, left, n, newest, some = collections.defaultdict(list), collections.Counter(), 0, 0, 0
    for i, t, g in sorted(areas([pbf], b, ['landuse=cemetery', 'amenity=grave_yard', '@'])[1], key=lambda q: q[0]):
        if t.get('landuse') != 'cemetery' and t.get('amenity') != 'grave_yard': continue
        g = shapely.make_valid(geo.to_local(g)); free = g.buffer(-1.5).difference(shapely.union_all([W[j] for j in T.query(g, 'intersects')]))
        if free.area < 50: left['no room'] += 1; continue
        at, high, low = H.within(free); S = stones(free, at, low, high)
        if S is None: left['no standing stones measured'] += 1; continue
        turn = rows_run(S[:, :2]) % 180; some += 1; n += len(S); newest = max(newest, int(t.get('@', 0)))
        for x, y, v in S: X, Z = round(x * 10), round(-y * 10); cells[math.floor(X / 10 / CELL), math.floor(Z / 10 / CELL)].append([LOW if v < .4 else TALL if v > 1.3 else SLAB, round(v * 10), X, Z, int(turn)])
    os.makedirs(out, exist_ok=True); size = 0
    for f in os.listdir(out):
        if f.endswith('.json'): os.remove(os.path.join(out, f)) # this tool's own, of an earlier run
    for (x, z), l in sorted(cells.items()): s = json.dumps(sorted(l, key=lambda r: r[2:]), separators=(',', ':')); size += len(s); open(f'{out}/{x}_{z}.json', 'w', newline='\n').write(s)
    json.dump({'asOf': day(newest), 'cell': CELL, 'cells': [f'{x}_{z}' for x, z in sorted(cells)]}, open(f'{out}/index.json', 'w', newline='\n'), separators=(',', ':'))
    q = collections.Counter((math.floor(r[2] / 2500), math.floor(r[3] / 2500)) for l in cells.values() for r in l); print(n, 'stones in', some, 'cemeteries,', len(cells), 'files,', size // 1000, 'kB; most in a square of 250 m', q.most_common(3), 'left out', dict(left), 'edited to', day(newest))

if __name__ == '__main__': main()
