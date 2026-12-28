"""Find every tree of the map in the USGS laser survey: where it stands, how tall it is and how wide its crown is.

    uv run --no-project --with "laspy[lazrs]" --with pyproj --with numpy --with scipy --with shapely --with duckdb --with rasterio \
      python cities/kansas-city/bake/trees.py OUT_DIR [tx,ty ...] [--jobs 6]

    ... trees.py plant OUT_DIR TILES NEW_TILES      then puts them into a copy of the city's tiles

    ... trees.py dry TILES NEW_TILES LAYERS         then takes out of a copy those that stand in water

    ... trees.py again OUT_DIR AGAIN_DIR            looks once more, in the kept height maps, at the squares whose survey gave few echoes; `plant` then takes
                                                    AGAIN_DIR, and with a fourth argument, a file of sites as cleared.py has, leaves those and the masts free

Works on one 1 km map square at a time and writes OUT_DIR/<tx>_<ty>.npy: rows of [east, north, height, crown radius] in decimetres from the
square's south-west corner, tallest first. Squares already written are skipped, so a stopped run goes on where it was. Points are read from
the public copy of the survey on AWS (see roofs/ept_fetch.py) and not kept; OUT_DIR/heights keeps each square's 1 m height map, so that
`tops` can be changed and run again without reading them twice. Data: U.S. Geological Survey 3D Elevation Program, public domain.

How a tree is told from a roof: footprints are masked, and a tree lets the laser through, so most of its points come from pulses with several
echoes (about 8 in 10, against 2 in 10 over roofs). A top is the highest point within a crown's reach, which grows with height.
"""
import io, multiprocessing, os, signal, sys, time, urllib.request
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor, as_completed
from pathlib import Path
import numpy as np
os.environ.setdefault('CITY', 'kansas-city'); ROOT = Path(__file__).resolve().parents[3]
sys.path[:0] = [str(ROOT / 'cities/kansas-city/bake/roofs'), str(ROOT / 'tools/bake')]
FINEST = .9  # metres between points in the last level of detail that is read; the levels under it add little
SURVEYS = ['MO_FEMANRCS_1_2020', 'KS_Statewide_B16_2018', 'KS_Statewide_B12_2018', 'MO_WestCentral_1_2018']  # newest first
PAD, LOW, HIGH = 15, 3.0, 42.0  # metres past the square's edge that are read too; the shortest and tallest thing called a tree
BUILDINGS = Path(os.environ.get('BUILDINGS', Path.home() / 'living-kansas-city/.geo/kansas-city/overture/building.parquet'))
_B = None
def buildings():
    global _B
    if _B is None:
        import duckdb, shapely
        g = shapely.from_wkb([bytes(r[0]) for r in duckdb.sql(f"select wkb from '{BUILDINGS}'").fetchall()]); _B = (g, shapely.bounds(g))
    return _B

def fetch(url, tries=5):
    """A stalled read is given up on early and asked for again, or one dead connection would hold a whole square."""
    for k in range(tries):
        try: return urllib.request.urlopen(url, timeout=25).read()
        except Exception:
            if k == tries - 1: raise
            time.sleep(1 + 2 * k)

def points(survey, box, workers=8):
    """x, y (web mercator), z, class, echoes of the pulse, and the bytes read."""
    import ept_fetch as E, laspy
    ept, keys = E.nodes_in(survey, box)
    b = ept['bounds']; space = (b[3] - b[0]) / ept['span'] * .777; keys = [k for k in keys if space / 2 ** (int(k.split('-')[0]) - 1) > FINEST]
    if not keys: return None
    def one(k):
        raw = fetch(f'{E.S3}/{survey}/ept-data/{k}.laz'); l = laspy.read(io.BytesIO(raw)); x, y = np.asarray(l.x), np.asarray(l.y); m = (x >= box[0]) & (x <= box[2]) & (y >= box[1]) & (y <= box[3])
        return x[m], y[m], np.asarray(l.z)[m], np.asarray(l.classification)[m], np.asarray(l.number_of_returns)[m], len(raw)
    with ThreadPoolExecutor(workers) as p: got = list(p.map(one, keys))
    return [np.concatenate([g[i] for g in got]) for i in range(5)] + [sum(g[5] for g in got)]

def tops(H, multi, mask, dense=1.0):
    """[row, column, height, crown radius] of every tree on a 1 m height map."""
    from scipy import ndimage as ndi
    canopy = (H > LOW) & (H < HIGH) & (multi > .42) & ~mask; canopy = ndi.binary_opening(canopy, iterations=1)
    S = ndi.gaussian_filter(np.where(canopy, H, 0), .9); peak = np.zeros_like(canopy)
    for lo, hi, reach in ((0, 7, 1.5), (7, 12, 2.4), (12, 18, 3.2), (18, 50, 4.0)):  # a taller tree has a wider crown
        r = int(np.ceil(reach)); y, x = np.ogrid[-r:r + 1, -r:r + 1]; peak |= (S == ndi.maximum_filter(S, footprint=x * x + y * y <= reach * reach + .3)) & (S >= lo) & (S < hi)
    peak &= canopy; r, c = np.where(peak)
    if not len(r): return np.zeros((0, 4))
    near, idx = ndi.distance_transform_edt(~peak, return_indices=True); lab = np.full(H.shape, -1); lab[r, c] = np.arange(len(r)); own = lab[idx[0], idx[1]]
    ok = canopy & (near < 9); area = np.bincount(own[ok], minlength=len(r)); h = ndi.maximum_filter(np.where(canopy, H, 0), 3)[r, c]
    size = np.clip(np.sqrt(area / np.pi), 1.0, 8.0); wall = ndi.distance_transform_edt(~mask)[r, c]
    keep = ~((size < 1.7) & (wall < 3.5) & (h > 7))  # a tall sliver against a wall is the wall
    return np.column_stack([r, c, h, size])[keep]

USUAL, FEW = .78, .57  # the middle share of echoes over things as tall as trees: in a good survey, and below this the survey is one with few
def rule(echo):
    """How much a cell must be seen through to be a tree, and whether gaps between its few points have to be closed first, for a square's own share of echoes.
    A survey of bare trees with one or two echoes a pulse fails the usual rule nearly everywhere, and whole counties came out with a third of their trees."""
    return .42 * min(1, echo / USUAL), echo < FEW
def _kept(f):
    z = np.load(f); H, q = z['h'] / 4., z['echo'] / 250.; return H, q, np.unpackbits(z['building'])[:H.size].reshape(H.shape).astype(bool)
def _echo(f):
    H, q, b = _kept(f); up = (H > 5) & (H < HIGH) & ~b; return float(np.median(q[up])) if up.sum() > 500 else np.nan
def _again(job):
    from scipy import ndimage as ndi
    f, echo, out = job; H, q, b = _kept(f); need, close = rule(echo); p = tops(ndi.grey_closing(H, 3) if close else H, q * (.42 / need), b); W = H.shape[0]; e, n = p[:, 1] + .5 - PAD, W - p[:, 0] - .5 - PAD; ok = (e >= 0) & (e < 1000) & (n >= 0) & (n < 1000)
    r = np.round(np.column_stack([e, n, p[:, 2], p[:, 3]])[ok] * 10).astype('u2'); np.save(out, r[np.argsort(-r[:, 2].astype(int), kind='stable')]); return len(r), float((np.pi * (p[:, 3] ** 2)).sum() / H.size)
def again(src, out, jobs=6):
    src, out = Path(src), Path(out); out.mkdir(parents=True); files = sorted((src / 'heights').glob('*.npz')); at = [tuple(map(int, f.stem.split('_'))) for f in files]
    with ProcessPoolExecutor(jobs) as p:
        e = dict(zip(at, p.map(_echo, files, chunksize=20))); near = {(x, y): np.nanmedian([e.get((x + a, y + b), np.nan) for a in (-1, 0, 1) for b in (-1, 0, 1)] or [np.nan]) for x, y in at}  # a square alone is no survey
        todo = [(f, near[q], out / f'{q[0]}_{q[1]}.npy') for f, q in zip(files, at) if near[q] < FEW]; print(len(todo), 'squares of', len(files), flush=True); got = list(p.map(_again, todo, chunksize=10))
    was = sum(len(np.load(src / t[2].name)) for t in todo); print('done:', sum(g[0] for g in got), 'trees where there were', was, '; crowns over', f'{np.mean([g[1] for g in got]):.0%}')
def heights(tx, ty):
    """The 1 m map of height above ground, how much of each cell is seen through, and the building mask, with PAD metres round the square."""
    import geo, shapely
    from pyproj import Transformer
    from rasterio.features import rasterize
    from rasterio.transform import Affine
    from scipy import ndimage as ndi
    W = geo.TILE + 2 * PAD; x0, n0 = tx * geo.TILE - PAD, ty * geo.TILE - PAD; (lo0, la0), (lo1, la1) = geo.inv(x0, n0), geo.inv(x0 + W, n0 + W)
    T = Transformer.from_crs(4326, 3857, always_xy=True); a, b = T.transform(lo0, la0); c, d = T.transform(lo1, la1); best = None; size = 0
    for s in SURVEYS:
        p = points(s, (a, b, c, d))
        if p is None or len(p[0]) < 2000: continue
        size += p[5]; lo, la = Transformer.from_crs(3857, 4326, always_xy=True).transform(p[0], p[1]); e, n = geo.fwd(lo, la); ix, iy = (e - x0).astype(int), (n0 + W - n).astype(int)
        ok = (ix >= 0) & (ix < W) & (iy >= 0) & (iy < W) & ~np.isin(p[3], (7, 18)); f = iy[ok] * W + ix[ok]; z, k, m = p[2][ok], p[3][ok], p[4][ok]; n = np.bincount(f, minlength=W * W)
        seen = ndi.uniform_filter((n > 0).reshape(W, W).astype('f4'), 25) > .12
        g = np.full(W * W, np.inf); np.minimum.at(g, f[k == 2], z[k == 2]); g = g.reshape(W, W); hole = ~np.isfinite(g)
        if hole.all(): continue
        i = ndi.distance_transform_edt(hole, return_distances=False, return_indices=True); g = ndi.gaussian_filter(g[tuple(i)], 1.5)
        t = np.full(W * W, -np.inf); np.maximum.at(t, f, z); t = t.reshape(W, W); hole = ~np.isfinite(t); i = ndi.distance_transform_edt(hole, return_distances=False, return_indices=True)
        H = (t - g)[tuple(i)]; H[(H > 60) | (H < 0) | ~seen] = 0; q = ndi.uniform_filter(np.bincount(f, weights=(m > 1), minlength=W * W).reshape(W, W), 5) / np.maximum(1e-6, ndi.uniform_filter(n.reshape(W, W).astype('f8'), 5))
        if best is None: best = [H, q, seen]
        else: use = seen & ~best[2]; best[0][use], best[1][use] = H[use], q[use]; best[2] |= seen
        if best[2].mean() > .98: break
    if best is None: return None
    g, B = buildings(); near = g[(B[:, 0] < lo1) & (B[:, 2] > lo0) & (B[:, 1] < la1) & (B[:, 3] > la0)]
    mask = rasterize([(geo.to_local(q).buffer(.8), 1) for q in near], out_shape=(W, W), transform=Affine(1, 0, x0, 0, -1, n0 + W), dtype='u1').astype(bool) if len(near) else np.zeros((W, W), bool)
    return best[0], best[1], mask, size

def late(*_): raise TimeoutError('square took too long')
def square(tx, ty, out):
    signal.signal(signal.SIGALRM, late); signal.alarm(420)
    t = time.time(); m = heights(tx, ty)
    if m is None: np.save(out, np.zeros((0, 4), 'u2')); return tx, ty, 0, 0, time.time() - t
    keep = out.parent / 'heights'; keep.mkdir(exist_ok=True); np.savez_compressed(keep / f'{tx}_{ty}.npz', h=np.round(m[0] * 4).astype('u1'), echo=np.round(np.clip(m[1], 0, 1) * 250).astype('u1'), building=np.packbits(m[2]))
    p = tops(*m[:3]); W = m[0].shape[0]; e, n = p[:, 1] + .5 - PAD, W - p[:, 0] - .5 - PAD; ok = (e >= 0) & (e < 1000) & (n >= 0) & (n < 1000)
    r = np.round(np.column_stack([e, n, p[:, 2], p[:, 3]])[ok] * 10).astype('u2'); r = r[np.argsort(-r[:, 2].astype(int), kind='stable')]
    tmp = Path(str(out) + '.part'); np.save(open(tmp, 'wb'), r); tmp.replace(out); return tx, ty, len(r), m[3] / 1e6, time.time() - t

# half the paved width in metres, by kind of road, when no width or lane count is given; a lane is 3.4 m
ROADS = {'motorway': 7.5, 'trunk': 7, 'primary': 6.5, 'secondary': 6, 'tertiary': 5, 'unclassified': 3.8, 'residential': 3.8, 'living_street': 3.2, 'motorway_link': 3.2, 'trunk_link': 3.2, 'primary_link': 3.2, 'secondary_link': 3.2, 'tertiary_link': 3.2, 'service': 2}
def roads(osm, out):
    """Saves the paved ground of every road above ground, as shapes in local metres, for clear()."""
    import geo, pickle, shapely
    from osm_cut import cut
    L, W = [], []
    for _, p, t in cut([osm], (geo.S, geo.W, geo.N, geo.E), [f'highway={k}' for k in ROADS])[1].values():
        k = ROADS.get(t.get('highway'))
        if not k or t.get('tunnel') in ('yes', 'covered') or t.get('covered') == 'yes': continue
        if len(p) < 2: continue
        n = t.get('lanes', ''); w = int(n) * 1.7 if n.isdigit() and 0 < int(n) < 9 else k; L.append(p); W.append(w)
    at = np.cumsum([0] + [len(p) for p in L]); xy = np.array([q for p in L for q in p]); e, n = geo.fwd(xy[:, 0], xy[:, 1]); xy = np.column_stack([e, n])
    G = shapely.buffer([shapely.LineString(xy[a:b]) for a, b in zip(at, at[1:])], np.array(W), quad_segs=2); pickle.dump(G, open(out, 'wb')); print(len(G), 'roads')
REACH = 5  # a crown this far over a road belongs to a trunk beside it; one further out is dropped
def clear(r, tx, ty, near):
    """A laser survey sees crowns, and a crown can hang over the street its trunk stands beside: moves each such tree to the nearest ground that is not road."""
    from rasterio.features import rasterize
    from rasterio.transform import Affine
    from scipy import ndimage as ndi
    if not len(r) or not len(near): return r, 0, 0
    P = 20; N = (1000 + 2 * P) * 2; road = rasterize([(g, 1) for g in near], out_shape=(N, N), transform=Affine(.5, 0, tx * 1000 - P, 0, -.5, ty * 1000 + 1000 + P), dtype='u1').astype(bool)
    far, idx = ndi.distance_transform_edt(road, return_indices=True); c, w = ((r[:, 0] + P) * 2).astype(int), ((1000 + P - r[:, 1]) * 2).astype(int); d = far[w, c] / 2; on = d > 0; keep = d <= REACH; r = r.copy()
    r[on, 0] = np.clip((idx[1][w[on], c[on]] + .5) / 2 - P, 0, 999.9); r[on, 1] = np.clip(1000 + P - (idx[0][w[on], c[on]] + .5) / 2, 0, 999.9); return r[keep], int((on & keep).sum()), int((~keep).sum())

def _paved(path):
    import pickle, shapely
    global R, T; R = pickle.load(open(path, 'rb')); T = shapely.STRtree(R)
def _cleared(f):
    import shapely
    tx, ty = map(int, f.stem.split('_')); r = np.load(f).astype('f8') / 10; return f, clear(r, tx, ty, R[T.query(shapely.box(tx * 1000 - 20, ty * 1000 - 20, tx * 1000 + 1020, ty * 1000 + 1020))])

def _free(r, tx, ty, rings, masts):
    """Without the trees where building has begun, and the tall thin things that are masts."""
    import shapely
    e, n = r[:, 0] + tx * 1000, r[:, 1] + ty * 1000; out = np.zeros(len(r), bool)
    for g in rings: out |= shapely.contains_xy(g, e, n)
    for x, y in masts[(abs(masts[:, 0] - tx * 1000 - 500) < 510) & (abs(masts[:, 1] - ty * 1000 - 500) < 510)]: out |= (np.hypot(e - x, n - y) < 7) & (r[:, 2] >= 20)
    return r[~out]

def plant(src, old, new, paved=None, sites=None):
    """Copy the tiles OLD to NEW with the surveyed trees in place of the scattered ones. Squares not surveyed keep theirs."""
    import codec, gzip, json, shutil, struct, hashlib
    src, old, new = Path(src), Path(old), Path(new); shutil.copytree(old, new, copy_function=os.link); meta = json.load(open(old / 'meta.json')); raw = gzip.open(old / 'height.bin.gz').read(); gw, gh = meta['gw'], meta['gh']; n = gw * gh
    assert raw[:4] == b'LBH3'; step = struct.unpack_from('<I', raw, 4)[0]; b = np.frombuffer(raw, 'u1', offset=8); z = b[:n].astype('i4') | (b[n:2 * n].astype('i4') << 8); G = np.cumsum(np.cumsum(((z >> 1) ^ -(z & 1)).reshape(gh, gw), 0), 1) * step / 16
    def ground(x, y):
        fx, fy = np.clip((x - meta['gx0']) / meta['cell'], 0, gw - 1.001), np.clip((y - meta['gn0']) / meta['cell'], 0, gh - 1.001); i, j = fx.astype(int), fy.astype(int); u, v = fx - i, fy - j
        return (G[j, i] * (1 - u) + G[j, i + 1] * u) * (1 - v) + (G[j + 1, i] * (1 - u) + G[j + 1, i + 1] * u) * v
    rings = []
    if sites:
        import geo, shapely
        rings = [geo.to_local(shapely.Polygon([(b, a) for a, b in m['ring']])) for m in json.load(open(sites, encoding='utf8'))]; masts = np.array(json.load(open(Path(__file__).parent / 'masts.json')))[:, :2]
    have = {tuple(t) for t in meta['tiles']['t']}; count = squares = moved = gone = 0
    files = sorted(src.glob('*.npy')); pool = ProcessPoolExecutor(10, initializer=_paved, initargs=(paved,)) if paved else None
    for f, (r, a, z0) in pool.map(_cleared, files, chunksize=4) if pool else ((f, (np.load(f).astype('f8') / 10, 0, 0)) for f in files):
        moved += a; gone += z0; tx, ty = map(int, f.stem.split('_')); r = _free(r, tx, ty, rings, masts) if sites and len(r) else r
        to = new / 't' / f'{tx}_{ty}.bin'; keep = None; gz = Path(str(to) + '.gz')
        if gz.exists():
            b = gzip.open(gz).read(); h = json.loads(b[8:8 + struct.unpack_from('<I', b, 4)[0]]); at = 8 + struct.unpack_from('<I', b, 4)[0]
            if 'l' in h['s']:
                o, c, _, w = h['s']['l']; p = np.frombuffer(b, 'u1', 2 * c, at + o).reshape(w, 2, c // w).astype('i4'); q = p[:, 0] | (p[:, 1] << 8); keep = np.cumsum((q >> 1) ^ -(q & 1), 1).astype('i2').T
            gz.unlink()
        if not len(r) and keep is None: have.discard((tx, ty)); continue
        # From afar only the first of a square's trees are drawn: a draw by lot in which a broad crown has more tickets.
        lot = np.random.default_rng((tx + 500) * 1009 + ty + 500).random(len(r)) ** (1 / np.maximum(r[:, 3], .5) ** 2); r = r[np.argsort(-lot)]; t = np.zeros((len(r), 4), 'i2')
        t[:, 0] = np.round((r[:, 0] - 500) * 16); t[:, 1] = np.clip(np.round(ground(r[:, 0] + tx * 1000, r[:, 1] + ty * 1000) * 16), -32767, 32767); t[:, 2] = np.round(-(r[:, 1] - 500) * 16); t[:, 3] = np.clip(np.round(r[:, 2] * 10), 20, 420)
        codec.write(str(to), {}, {'t': t if len(t) else None, 'c': np.clip(np.round(r[:, 3] * 10), 8, 90).astype('u1').reshape(-1, 1) if len(t) else None, 'l': keep}); have.add((tx, ty)); count += len(t); squares += 1
    meta['tiles']['t'] = sorted(map(list, have)); H = hashlib.sha256((meta['v']).encode())
    for f in sorted((new / 't').glob('*.gz')): H.update(f.name.encode()); H.update(f.read_bytes())
    meta['v'] = H.hexdigest()[:10]
    for f, d in (('meta.json', json.dumps(meta, separators=(',', ':')).encode()),): (new / f).unlink(); (new / (f + '.gz')).unlink(); (new / f).write_bytes(d); (new / (f + '.gz')).write_bytes(gzip.compress(d, 9, mtime=0))
    print('planted', count, 'trees in', squares, 'squares;', moved, 'moved off a road,', gone, 'dropped; tiles version', meta['v'])

WET = 5  # a trunk this near the bank belongs on it; one further out is a bridge, a boat or a dock that the laser took for a tree
def _waters(path, grid, meta):
    import pickle, shapely
    global A, AT, GR, ME; A = [p for r in pickle.load(open(path, 'rb')) for p in shapely.get_parts(r)]; shapely.prepare(A); AT = shapely.STRtree(A); GR = np.load(grid, mmap_mode='r'); ME = meta
def _ground(x, y):
    m = ME; fx, fy = np.clip((x - m['gx0']) / m['cell'], 0, m['gw'] - 1.001), np.clip((y - m['gn0']) / m['cell'], 0, m['gh'] - 1.001); i, j = fx.astype(int), fy.astype(int); u, v = fx - i, fy - j
    return (GR[j, i] * (1 - u) + GR[j, i + 1] * u) * (1 - v) + (GR[j + 1, i] * (1 - u) + GR[j + 1, i + 1] * u) * v
def _dried(f):
    import shapely, relight
    h, S = relight.load(f); t = S.get('t')
    if t is None or not len(t): return 0, 0
    tx, ty = map(int, Path(f).name.split('.')[0].split('_')); e, n = tx * 1000 + 500 + t[:, 0] / 16, ty * 1000 + 500 - t[:, 2] / 16; P = shapely.points(e, n); i, k = AT.query(P, predicate='intersects')
    if not len(i): return 0, 0
    i, first = np.unique(i, return_index=True); k = k[first]; keep = np.ones(len(t), bool); t = t.copy(); moved = 0
    for a, b in zip(i, k):
        bank = A[b].boundary; d = bank.distance(P[a]); q = bank.interpolate(bank.project(P[a])); l = d or 1; x, y = q.x + (q.x - e[a]) / l * .8, q.y + (q.y - n[a]) / l * .8
        if d > WET or not (abs(x - tx * 1000 - 500) < 500 and abs(y - ty * 1000 - 500) < 500) or len(AT.query(shapely.Point(x, y), predicate='intersects')): keep[a] = False; continue
        t[a, 0], t[a, 2], t[a, 1] = round((x - tx * 1000 - 500) * 16), round(-(y - ty * 1000 - 500) * 16), round(float(_ground(x, y)) * 16); moved += 1
    S['t'], S['c'] = (t[keep], S['c'][keep]) if keep.any() else (None, None); relight.save(f, h, S); return moved, int((~keep).sum())
def dry(old, new, layers, only=None):
    """Copy the tiles OLD to NEW without trees that stand in water. LAYERS is the osm/layers.pkl that the tiles were baked from. ONLY: a folder of the squares
    planted since the tiles were last gone over, the only ones to look at."""
    import codec, gzip, hashlib, json, pickle, shutil, tempfile
    old, new = Path(old), Path(new); assert not new.exists(), f'{new} is already there'; meta = json.load(open(old / 'meta.json')); W = [r[0] for r in pickle.load(open(layers, 'rb'))['water'] if r[0].area > 200 and r[1] != 'wastewater']
    shutil.copytree(old, new, copy_function=os.link, ignore=shutil.ignore_patterns('meta.json*')); tmp = tempfile.mkdtemp(); pickle.dump(W, open(f'{tmp}/w', 'wb')); np.save(f'{tmp}/g.npy', codec.heights(old / 'height.bin.gz', meta['gh'], meta['gw']) / 16)
    with ProcessPoolExecutor(10, initializer=_waters, initargs=(f'{tmp}/w', f'{tmp}/g.npy', {k: meta[k] for k in ('gx0', 'gn0', 'cell', 'gw', 'gh')})) as pool: n = np.array(list(pool.map(_dried, [str(f) for f in sorted((new / 't').glob('*.gz')) if not only or (Path(only) / (f.name[:-7] + '.npy')).exists()], chunksize=4)))
    shutil.rmtree(tmp); H = hashlib.sha256(meta['v'].encode())
    for f in sorted((new / 't').glob('*.gz')): H.update(f.name.encode()); H.update(f.read_bytes())
    meta['v'] = H.hexdigest()[:10]; d = json.dumps(meta, separators=(',', ':')).encode(); (new / 'meta.json').write_bytes(d); (new / 'meta.json.gz').write_bytes(gzip.compress(d, 9, mtime=0))
    print(n[:, 0].sum(), 'moved to the bank,', n[:, 1].sum(), 'dropped, in', int((n.sum(1) > 0).sum()), 'squares; tiles version', meta['v'])

def main():
    a = sys.argv[1:]
    if a[0] == 'roads': return roads(*a[1:3])
    if a[0] == 'dry': return dry(*a[1:5])
    if a[0] == 'plant': return plant(*a[1:6])
    if a[0] == 'again': return again(*a[1:3])
    jobs = 6
    if '--jobs' in a: i = a.index('--jobs'); jobs = int(a[i + 1]); del a[i:i + 2]
    import geo
    out = Path(a[0]); out.mkdir(parents=True, exist_ok=True); todo = [tuple(map(int, s.split(','))) for s in a[1:]] or [(x, y) for y in range(geo.TY0, geo.TY1 + 1) for x in range(geo.TX0, geo.TX1 + 1)]
    todo.sort(key=lambda q: abs(q[0]) + abs(q[1]))  # the city first
    todo = [q for q in todo if not (out / f'{q[0]}_{q[1]}.npy').exists()]; print(len(todo), 'squares to do', flush=True); fail = 0; t0 = time.time(); n = 0; mb = 0
    with ProcessPoolExecutor(jobs, mp_context=multiprocessing.get_context('spawn')) as p:
        fs = {p.submit(square, x, y, out / f'{x}_{y}.npy'): (x, y) for x, y in todo}
        for i, f in enumerate(as_completed(fs), 1):
            try: x, y, k, m, s = f.result(); n += k; mb += m; print(f'{i}/{len(todo)} {x},{y}: {k} trees, {m:.0f} MB, {s:.0f} s; {n} so far, {mb / 1000:.1f} GB, {(time.time() - t0) / 60:.1f} min', flush=True)
            except Exception as e: fail += 1; print('FAILED', fs[f], repr(e)[:200], flush=True)
    print('done', n, 'trees,', fail, 'squares failed'); sys.exit(1 if fail else 0)
if __name__ == '__main__': main()
