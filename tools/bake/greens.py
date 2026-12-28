"""Tell the lawns on shops' and works' land from its pavement, by an aerial picture, and cut them out in a city's tiles.

    CITY=<id> python tools/bake/greens.py TILES OUT AERIAL [--heights DIR] [--cores N]

The map knows such land only as "commercial" or "industrial", which is drawn as paved. Offices often stand among grass, though. AERIAL is a folder of web map
tiles, <z>_<x>_<y>.jpg, all of one zoom, taken while leaves are out; a step of the city's own fetches them, from a source whose licence allows it. Where the picture is
green the ground becomes plain land, which is drawn as mown grass. A crown hides what it stands on, so under trees the ground takes after what lies next to it: --heights
is the folder of surveyed heights that pitch.py reads. Ground without a picture stays as it is. OUT is a folder that does not exist yet; unchanged files in it are hard links
to TILES, so never write into them in place. Run it after cleared.py and before pitch.py.
"""
import argparse, collections, functools, glob, gzip, hashlib, json, math, os, shutil, sys
from multiprocessing import Pool
import numpy as np, shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from aside import ways as lines
from relight import load, save

LAND, PAVED = 0, (11, 12) # their places in MAT of bake.py
STEP, EDGE = 2, 24 # metres: of the grid the picture is read on, and past a tile's side that is read with it
SMALL = 120 # square metres: lawns and gaps less than this are left out

def green(rgb):
    """How much greener than grey: about 0 for concrete, asphalt and roofs, below it for tile and soil, .12 and more for grass and leaves."""
    r, g, b = (rgb[..., k].astype('f4') for k in range(3)); return (2 * g - r - b) / np.maximum(r + g + b, 30)

def lawn(g, known, small=SMALL, step=STEP):
    """From greenness on a grid, and where the ground itself is seen, to true where grass is: without specks, and with a smooth edge."""
    from scipy.ndimage import gaussian_filter as blur, label
    w = known.astype('f4'); near = blur(g * w, 4 / step), blur(w, 4 / step); far = blur(g * w, 12 / step), blur(w, 12 / step)
    v = np.where(known, g, np.where(near[1] > .15, near[0] / np.maximum(near[1], 1e-6), np.where(far[1] > .02, far[0] / np.maximum(far[1], 1e-6), .2))) # deep in a wood nothing is paved
    on = blur((v > .055).astype('f4'), 2.2 / step) > .5
    for flip in (False, True):
        k, n = label(on ^ flip); size = np.bincount(k.ravel()); drop = size * step * step < small; drop[0] = False; on = on ^ drop[k]
    return on

def under(on, ways, x0, n0, step=STEP):
    """Lets a lawn run on under the streets and paths beside it, or a strip of pavement is left between them: what is green has mixed with the road in the picture. `ways` are polygons in metres, a little wider than the roads."""
    if not ways or not on.any(): return on
    from rasterio.features import rasterize
    from rasterio.transform import Affine
    from scipy.ndimage import binary_dilation
    road = rasterize(ways, on.shape, transform=Affine(step, 0, x0, 0, -step, n0)).astype(bool); return on | binary_dilation(on, iterations=int(5 / step), mask=road | on)

def outlines(on, x0, n0, step=STEP, simple=1.4):
    """The true part of a grid as polygons in metres: `x0` and `n0` are its west and north edge, rows run south."""
    from rasterio.features import shapes
    from rasterio.transform import Affine
    def slant(ring): # through the middle of every cell's side: an edge askew to the grid is a line then, and not a stair
        c = shapely.get_coordinates(shapely.segmentize(shapely.LinearRing(ring), step)); return (c[1:] + c[:-1]) / 2
    out = []
    for g, v in shapes(on.astype('u1'), mask=on, transform=Affine(step, 0, x0, 0, -step, n0)):
        p = shapely.Polygon(slant(g['coordinates'][0]), [slant(r) for r in g['coordinates'][1:]]); p = shapely.make_valid(shapely.simplify(p, simple)); out += [q for q in shapely.get_parts(p) if q.geom_type == 'Polygon' and q.area > 1]
    return out

def cut(P, A, I, grass):
    """Splits the paved triangles along the outlines of grass, and makes what is inside plain land. P: corners (east, height, south, along), A: their bytes, I: triangles. The order they
    are drawn in stays. The heights of new corners lie on the triangle they are cut from. Returns the three anew, and the square metres made green."""
    if not len(grass): return P, A, I, 0.
    tree = shapely.STRtree(grass); at = np.flatnonzero(np.isin(A[I[:, 0], 0], PAVED)); T = shapely.polygons(P[I[at]][:, :, [0, 2]].astype('f8')); hit = collections.defaultdict(list)
    for t, g in zip(*tree.query(T, predicate='intersects')): hit[t].append(g)
    np_, na, parts, last, n, area = [], [], [], 0, len(P), 0.
    for t in sorted(hit):
        k = at[t]; tri = T[t]; c = P[I[k]].astype('f8'); (ax, _, az, _), (bx, _, bz, _), (cx, _, cz, _) = c; det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz)
        if abs(det) < 1e-6: continue
        turn = np.sign(det); inside = shapely.intersection(tri, shapely.union_all([grass[g] for g in hit[t]])); new = []
        if inside.area < .5: continue
        area += inside.area
        for geom, kind in ((shapely.difference(tri, inside), None), (inside, LAND)):
            for q in shapely.get_parts(shapely.constrained_delaunay_triangles(shapely.set_precision(geom, .0625))):
                if q.geom_type != 'Polygon' or q.area < .02: continue
                xz = shapely.get_coordinates(q)[:3]; u = ((bz - cz) * (xz[:, 0] - cx) + (cx - bx) * (xz[:, 1] - cz)) / det; v = ((cz - az) * (xz[:, 0] - cx) + (ax - cx) * (xz[:, 1] - cz)) / det; w = np.c_[u, v, 1 - u - v]
                if np.sign((xz[1, 1] - xz[2, 1]) * (xz[0, 0] - xz[2, 0]) + (xz[2, 0] - xz[1, 0]) * (xz[0, 1] - xz[2, 1])) != turn: w = w[::-1]; xz = xz[::-1]
                y = w @ c; np_.append(np.c_[xz[:, 0], y[:, 1], xz[:, 1], y[:, 3]]); na.append(np.repeat(np.array([[kind, 128, 0, 0]] if kind is not None else A[I[k, 0]][None], 'u1'), 3, 0)); new.append([n, n + 1, n + 2]); n += 3
        parts += [I[last:k], np.array(new, int).reshape(-1, 3)]; last = k + 1
    if not np_: return P, A, I, 0.
    parts.append(I[last:]); Q, inv = np.unique(np.c_[np.round(np.concatenate(np_) * [16, 16, 16, 4]), np.concatenate(na)].astype('i4'), axis=0, return_inverse=True); I = np.concatenate(parts); m = I >= len(P); I[m] = inv.ravel()[I[m] - len(P)] + len(P)
    return np.r_[P, Q[:, :4] / [16, 16, 16, 4]], np.r_[A, Q[:, 4:].astype('u1')], I, area

@functools.lru_cache(40)
def picture(z, i, j):
    from PIL import Image
    f = f'{AERIAL}/{z}_{i}_{j}.jpg'; return np.asarray(Image.open(f).convert('RGB')) if os.path.exists(f) else None

def look(x0, n0, w, h):
    """The aerial on a grid of STEP metres from its north west corner: greenness, and whether there is a picture."""
    import geo
    X, N = np.meshgrid(x0 + (np.arange(w) + .5) * STEP, n0 - (np.arange(h) + .5) * STEP); lon, lat = geo.inv(X.ravel(), N.ravel()); m = 2 ** ZOOM * 256
    x = (np.asarray(lon) + 180) / 360 * m - .5; y = (1 - np.arcsinh(np.tan(np.radians(np.asarray(lat)))) / math.pi) / 2 * m - .5; g = np.zeros(w * h, 'f4'); ok = np.ones(w * h, bool)
    for dx, dy in ((0, 0), (1, 0), (0, 1), (1, 1)): # between the pixels, which are bigger than the grid, or every edge is a saw
        px, py = np.floor(x).astype(int) + dx, np.floor(y).astype(int) + dy; share = (1 - np.abs(x - px)) * (1 - np.abs(y - py)); got = np.zeros(w * h, bool)
        for i, j in set(zip((px // 256).tolist(), (py // 256).tolist())):
            t = picture(ZOOM, i, j)
            if t is None: continue
            k = (px // 256 == i) & (py // 256 == j); g[k] += share[k] * green(t[py[k] % 256, px[k] % 256]); got |= k
        ok &= got
    return g.reshape(h, w), ok.reshape(h, w)

def square(tx, ty, ways=()):
    """The outlines of grass on one square kilometre, east and north in metres; `ways` as for under()."""
    n = (1000 + 2 * EDGE) // STEP; x0, n0 = tx * 1000 - EDGE, (ty + 1) * 1000 + EDGE; g, ok = look(x0, n0, n, n)
    if not ok.any(): return []
    seen = ok.copy(); f = f'{HEIGHTS}/{tx}_{ty}.npz' if HEIGHTS else ''
    if f and os.path.exists(f):
        d = np.load(f); h = d['h']; pad = (len(h) - 1000) // 2; b = np.unpackbits(d['building'])[:h.size].reshape(h.shape).astype(bool); high = (h > 10) & ~b; k = np.clip(((np.arange(n) + .5) * STEP - EDGE + pad).astype(int), 0, len(h) - 1); seen &= ~high[np.ix_(k, k)]
    on = under(lawn(g, seen) & ok, ways, x0, n0) & ok; return [shapely.intersection(p, shapely.box(tx * 1000, ty * 1000, tx * 1000 + 1000, ty * 1000 + 1000)) for p in outlines(on, x0, n0)]

def setup(aerial, heights):
    global AERIAL, HEIGHTS, ZOOM
    AERIAL, HEIGHTS = aerial, heights; ZOOM = int(os.path.basename(next(iter(glob.iglob(f'{aerial}/*.jpg')))).split('_')[0])

def one(job):
    """One square kilometre: its outlines, and its own tile."""
    f, old, out = job; tx, ty = map(int, f.split('.')[0].split('_')); h, S = load(f'{old}/g/{f}')
    if 'oa' not in S or not np.isin(S['oa'][:, 0], PAVED).any(): return f, [], 0.
    W = [shapely.LineString([(tx * 1000 + 500 + ax, ty * 1000 + 500 - az), (tx * 1000 + 500 + bx, ty * 1000 + 500 - bz)]).buffer(half + 2.6) for ax, az, bx, bz, half in lines(S['op'], S['oa'])]
    G = [q for p in square(tx, ty, W) for q in shapely.get_parts(p) if q.geom_type == 'Polygon' and q.area > 1]; return f, G, patch(old, out, 'g', f, h, S, G, tx * 1000 + 500, ty * 1000 + 500)

def patch(old, out, k, f, h, S, G, e, n):
    if not G: return 0.
    here = [shapely.transform(p, lambda c: np.c_[c[:, 0] - e, n - c[:, 1]]) for p in G]; P, A, I, area = cut(S['op'] / [16, 16, 16, 4], S['oa'], S['oi'].reshape(-1, 3).astype(int), here)
    if area: S['op'] = np.round(P * [16, 16, 16, 4]).astype('i2'); S['oa'] = A; S['oi'] = I.ravel().astype('u2' if len(P) < 65536 else 'u4'); save(f'{out}/{k}/{f}', h, S)
    return area

def far(job):
    f, old, out, G = job; tx, ty = map(int, f.split('.')[0].split('_')); h, S = load(f'{old}/f/{f}')
    if 'oa' not in S: return f, [], 0.
    G = [q for p in G for q in shapely.get_parts(shapely.make_valid(shapely.simplify(p, 10))) if q.geom_type == 'Polygon' and q.area > 1500]; return f, [], patch(old, out, 'f', f, h, S, G, tx * 4000 + 2000, ty * 4000 + 2000)

def main():
    a = argparse.ArgumentParser(); a.add_argument('tiles'); a.add_argument('out'); a.add_argument('aerial'); a.add_argument('--heights', default=''); a.add_argument('--cores', type=int, default=2); a.add_argument('--only', default='', help='tx_ty,... to try it on'); a = a.parse_args()
    if os.path.exists(a.out): raise SystemExit(a.out + ' is already there')
    shutil.copytree(a.tiles, a.out, copy_function=os.link, ignore=shutil.ignore_patterns('meta.json*')); meta = json.load(open(f'{a.tiles}/meta.json')); setup(a.aerial, a.heights); only = {x + '.bin.gz' for x in a.only.split(',') if x}
    F = [f for f in sorted(os.listdir(f'{a.tiles}/g')) if not only or f in only]; by = collections.defaultdict(list); near = beyond = 0.
    with Pool(a.cores, setup, (a.aerial, a.heights)) as pool:
        for f, G, area in pool.imap_unordered(one, [(f, a.tiles, a.out) for f in F], 4):
            near += area; tx, ty = map(int, f.split('.')[0].split('_')); by[f'{tx // 4}_{ty // 4}.bin.gz'] += G
        J = [(f, a.tiles, a.out, G) for f, G in sorted(by.items()) if G and os.path.exists(f'{a.tiles}/f/{f}')]
        for f, _, area in pool.imap_unordered(far, J): beyond += area
    print('grass on shops\' and works\' land', round(near / 1e6, 1), 'sq km near,', round(beyond / 1e6, 1), 'far'); H = hashlib.sha256(meta['v'].encode())
    for k in 'gf':
        for f in sorted(os.listdir(f'{a.out}/{k}')): H.update(f.encode()); H.update(open(f'{a.out}/{k}/{f}', 'rb').read())
    meta['v'] = H.hexdigest()[:10]; d = json.dumps(meta, separators=(',', ':')).encode(); open(f'{a.out}/meta.json', 'wb').write(d); open(f'{a.out}/meta.json.gz', 'wb').write(gzip.compress(d, 9, mtime=0)); print('version', meta['v'])

if __name__ == '__main__': main()
