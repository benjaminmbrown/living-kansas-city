"""Where made-up boats can go: round trips on the city's lakes, places near the shore to fish from, and the middle of its large rivers.
  uv run --with numpy --with shapely python boats.py GEO_DIR TILES_DIR "River name" ...   (CITY set; reads GEO_DIR/osm/layers.pkl and the heights
  of the baked tiles, so run it again after a bake with new heights; writes static/boats/ of the city)
Only the water is real. Trips keep off the shore, the islands and the piers. Lakes without a name are left out: many are ponds of works and quarries."""
import collections, datetime, json, math, os, pickle, random, sys
import numpy as np, shapely
from scipy import ndimage
from shapely.ops import linemerge, unary_union
import codec, geo

LEAST = 8e4         # square metres of the smallest lake
SHORE, APART = 32, 65   # metres from the shore of the outermost trip, and from one trip to the next
TURN = 26           # metres, the tightest turn; nothing goes up an arm less than twice as wide


def parts(g): return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon' and not p.is_empty]


class Level:
    """How high the water is drawn, worked out as bake.py does (see W_ITEMS there): a lake is level, and large waters between uneven shores follow the lowest ground near by."""
    def __init__(self, tiles, waters):
        H = codec.heights(f'{tiles}/height.bin.gz', geo.GH, geo.GW) / 16
        self.H = H; low = ndimage.minimum_filter(ndimage.gaussian_filter(H.astype('f4'), 1), 13); self.low = ndimage.gaussian_filter(low, 4); self.parts = [p for g in waters for p in shapely.get_parts(g)]; self.tree = shapely.STRtree(self.parts); self.known = {}
    def grid(self, G, x, n): return ndimage.map_coordinates(G, [(np.asarray(n) - geo.GN0) / geo.CELL, (np.asarray(x) - geo.GX0) / geo.CELL], order=1, mode='nearest')
    def of(self, k):
        if k not in self.known:
            p = self.parts[k]; b = shapely.get_coordinates(p.exterior); lo, hi = np.percentile(self.grid(self.H, b[:, 0], b[:, 1]), [8, 60]); self.known[k] = None if hi - lo > 5 and p.area > 60000 else max(.6, lo - .5)
        return self.known[k]
    def __call__(self, P):
        out = np.maximum(self.grid(self.low, P[:, 0], P[:, 1]) - .4, .75)
        for i, k in self.tree.query(shapely.points(P), predicate='intersects').T:
            v = self.of(k)
            if v is not None: out[i] = v
        return out


def flat(line, level):
    """[latitude, longitude in millionths of a degree, centimetres of the water's height, then steps]"""
    P = np.asarray(line, float); lon, lat = geo.inv(*P.T); q = np.round(np.column_stack([lat * 1e6, lon * 1e6, level(P) * 100])).astype(int)
    return np.vstack([q[:1], np.diff(q, axis=0)]).ravel().tolist()


def trips(lake):
    out, d = [], SHORE
    while len(out) < 12:
        here = [p for p in parts(lake.buffer(-d - TURN).buffer(TURN)) if p.exterior.length > 380]
        if not here: return out
        out += [list(p.exterior.simplify(1.2).coords)[:-1] for p in sorted(here, key=lambda p: -p.area)]; d += APART
    return out


def berths(lake, rng):
    """Places to lie still, between the shore and the first trip and well apart from each other."""
    ring = [p.exterior for p in parts(lake.buffer(-15))]; out = []
    for r in ring:
        s = rng.uniform(0, 200)
        while s < r.length:
            p = r.interpolate(s); s += rng.uniform(160, 420)
            if all(math.hypot(p.x - a, p.y - b) > 80 for a, b in out): out.append((p.x, p.y))
    return out


def middle(lines, water, box):
    """The middle of a river as [x, n, metres to the nearer bank], every 50 m, smoothed."""
    line = linemerge(lines) if len(lines) > 1 else lines[0]; line = max(getattr(line, 'geoms', [line]), key=lambda g: g.length); bank = water.boundary; shapely.prepare(water); out = []
    P = np.array([line.interpolate(s).coords[0] for s in np.arange(0, line.length, 50)]); k = np.exp(-.5 * (np.arange(-6, 7) / 2.5) ** 2); k /= k.sum()
    P = np.column_stack([np.convolve(np.pad(P[:, i], 6, mode='edge'), k, 'valid') for i in (0, 1)]); run = []
    for (x, n) in P:
        p = shapely.Point(x, n); r = bank.distance(p) if water.contains(p) and box.contains(p) else 0
        if r >= 24: run.append((x, n, r)); continue
        if len(run) > 40: out.append(run)
        run = []
    return out + ([run] if len(run) > 40 else [])


if __name__ == '__main__':
    path = f'{sys.argv[1]}/osm/layers.pkl'; L = pickle.load(open(path, 'rb')); level = Level(sys.argv[2], [r[0] for r in L['water'] if r[0].area > 200 and r[1] != 'wastewater']); rng = random.Random(7); box = shapely.box(geo.X0, geo.N0, geo.X1, geo.N1)
    pier = unary_union([r[0] for r in L['pier']]).buffer(8); named = collections.defaultdict(list)
    for g, kind, name, *_ in L['water']:
        if name and kind not in ('river', 'stream', 'canal', 'wastewater', 'basin', 'harbour', 'sea'): named[name].append(g)
    lakes, had = [], []
    for name, gs in sorted(named.items(), key=lambda kv: -max(g.area for g in kv[1])):
        for g in parts(unary_union(gs).intersection(box)):
            if g.area < LEAST or any(g.intersection(o).area > .3 * g.area for o in had): continue   # some lakes are drawn twice, under two names
            g = max(parts(g.difference(pier)), key=lambda p: p.area); t = trips(g)
            if not t: continue
            had.append(g)
            lakes.append(dict(name=name, ha=round(g.area / 1e4), trips=[flat(c, level) for c in t], still=[flat([c], level) for c in berths(g, rng)]))
    river = unary_union([r[0] for r in L['water'] if r[1] == 'river']); rivers = []
    for name in sys.argv[3:]:
        for run in middle([r[0] for r in L['waterway'] if r[1] == 'river' and r[2] == name], river, box): rivers.append(dict(name=name, line=flat([p[:2] for p in run], level), bank=[round(p[2]) for p in run]))
    out = f'{geo.CITY_DIR}/static/boats'; os.makedirs(out, exist_ok=True)
    json.dump(dict(asOf=datetime.date.fromtimestamp(os.path.getmtime(path)).isoformat(), lakes=lakes, rivers=rivers), open(f'{out}/index.json', 'w'), separators=(',', ':'), ensure_ascii=False)
    open(f'{out}/NOTICE.txt', 'w').write("""index.json is made by tools/bake/boats.py.
The outlines of the water are from OpenStreetMap, (c) OpenStreetMap contributors (https://www.openstreetmap.org/copyright), and the file is offered
under the Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/). The boats and where they go are made up. They do not say what
boats a lake allows, or where any real boat is.
""")
    print(len(lakes), 'lakes', sum(len(l['trips']) for l in lakes), 'trips', sum(len(l['still']) for l in lakes), 'berths', [(r['name'], len(r['bank']) * 50, min(r['bank'])) for r in rivers], os.path.getsize(f'{out}/index.json') // 1024, 'KB')
    print(', '.join(f"{l['name']} {l['ha']}" for l in lakes))
