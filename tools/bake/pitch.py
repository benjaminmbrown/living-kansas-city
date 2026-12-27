"""Give buildings that a city's tiles draw with a flat top the pitched roof that a laser survey shows.

    CITY=<id> python tools/bake/pitch.py TILES OUT HEIGHTS [--only TX_TY]

bake.py gives pitched roofs to small, simple buildings only; blocks of apartments, schools and churches come out flat. HEIGHTS is the folder of
surveyed heights that a city's own step made: <tx>_<ty>.npz for each tile of 1 km, with `h`, height above the ground in 1/4 m, one byte for each metre,
north row first, and the same margin on every side, and `building`, one bit each for what the survey took for a building. An outline is covered with a few
rectangles, each gets a hipped or a gabled roof of one slope, and where they overlap the higher one shows, as at a real valley. A round one, such as a tank, gets a cone. Eaves and slope are fitted to
the survey, and a building the fit does not suit, or that has another height in the tiles, stays flat. OUT is a folder that does not exist yet; unchanged files are hard links to TILES, so never write into them in place.
"""
import gzip, hashlib, json, os, shutil, sys
from multiprocessing import Pool
import numpy as np, shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from relight import load, save

LEAST = 150 # m2: below this bake.py has already measured the roof

def largest(free, new):
    """Of the rectangles that fit in `free` and cannot grow, the one with the most cells of `new`: (r0, r1, c0, c1), or None."""
    R, C = free.shape; s = np.zeros((R + 1, C + 1), 'i4'); s[1:, 1:] = new.cumsum(0).cumsum(1); up = np.zeros(C + 1, 'i4'); best, out = 0, None
    for r in range(R):
        up[:C] = np.where(free[r], up[:C] + 1, 0); stack = []
        for c in range(C + 1):
            at = c
            while stack and stack[-1][1] >= up[c]:
                at, h = stack.pop(); n = s[r + 1, c] - s[r + 1 - h, c] - s[r + 1, at] + s[r + 1 - h, at]
                if h and n > best: best, out = n, (r + 1 - h, r + 1, at, c)
            stack.append((at, up[c]))
    return out

def cover(poly, narrow=6, most=8):
    """Rectangles that cover an outline, along its main direction: (turn, [(u0, v0, u1, v1)]), or None where they do not."""
    c = shapely.get_coordinates(poly.minimum_rotated_rectangle); d = c[1:3] - c[:2]; d = d[np.argmax(np.hypot(*d.T))]; d = d / np.hypot(*d); T = np.array([[d[0], d[1]], [-d[1], d[0]]])
    q = shapely.transform(poly, lambda x: x @ T.T); solid = q.buffer(1.2, join_style='mitre').buffer(-1.2, join_style='mitre'); u0, v0, u1, v1 = solid.bounds
    U, V = np.meshgrid(np.arange(u0 + .5, u1), np.arange(v0 + .5, v1)); free = shapely.contains_xy(solid, U, V); left = free.copy(); out = []
    while left.sum() > free.sum() * .06 and len(out) < most:
        r = largest(free, left)
        if r is None or left[r[0]:r[1], r[2]:r[3]].sum() < max(20, free.sum() * .03): break
        left[r[0]:r[1], r[2]:r[3]] = False
        if min(r[1] - r[0], r[3] - r[2]) >= narrow: out.append((u0 + r[2], v0 + r[0], min(u0 + r[3], u1), min(v0 + r[1], v1)))
    return (T, out) if out and left.sum() < free.sum() * .2 else None

def rise(rects, u, v, gabled=False):
    """How far each place is from the edge of its rectangle, or with gables from the long sides of it, the most of all that hold it."""
    f = np.zeros(len(u))
    for a, b, c, d in rects:
        x, y = np.minimum(u - a, c - u), np.minimum(v - b, d - v); f = np.maximum(f, np.where((x > 0) & (y > 0), y if c - a >= d - b else x, 0) if gabled else np.minimum(x, y))
    return f

def circle(poly):
    """The middle and size of an outline that is round, such as a tank's, or None."""
    c = shapely.get_coordinates(poly)[:-1]; m = np.array(poly.centroid.coords[0]); r = np.hypot(*(c - m).T); return (m, float(r.mean())) if len(c) >= 8 and np.ptp(r) < .08 * r.mean() and poly.area > .88 * np.pi * r.mean() ** 2 else None

def fit(poly, look):
    """The roof that suits what the survey shows over an outline: (turn, rectangles, eaves, slope, gabled), or None. `look` gives (height or nan) at places."""
    o = circle(poly); c = (np.eye(2), []) if o else cover(poly)
    if c is None: return None
    T, rects = c; x0, y0, x1, y1 = poly.bounds; X, Y = np.meshgrid(np.arange(x0 + .5, x1), np.arange(y0 + .5, y1)); k = shapely.contains_xy(poly.buffer(-.7), X, Y); x, y = X[k], Y[k]
    if len(x) < 60: return None
    h = look(x, y); ok = np.isfinite(h) & (h > 2)
    if ok.mean() < .7: return None
    if o: q = suits(o[1] - np.hypot(x[ok] - o[0][0], y[ok] - o[0][1]), h[ok], o[1], False); return (T, [], *q[1:]) if q else None
    u, v = T @ np.array([x[ok], y[ok]]); half = max(min(c - a, d - b) / 2 for a, b, c, d in rects); got = [q for q in (suits(rise(rects, u, v, g), h[ok], half, g) for g in (False, True)) if q]
    return (T, rects, *min(got)[1:]) if got else None

def suits(f, h, across, gabled):
    """(error, eaves, slope, gabled) of the best such roof, or None if it is not like what was seen."""
    n = len(h)
    for _ in range(3): # chimneys, trees and shafts out of the fit
        A = np.column_stack([np.ones(len(f)), f]); (e, s), *_ = np.linalg.lstsq(A, h, rcond=None); off = np.abs(h - A @ [e, s]); keep = off < max(1., 2.5 * np.median(off))
        if keep.all(): break
        f, h = f[keep], h[keep]
    if len(h) < n * .75 or h.std() < .2: return None
    err = np.sqrt(np.mean((h - e - s * f) ** 2)); top = s * across
    if not (.12 <= s <= 1.1 and 1.2 <= top <= 9 and e > 2.2 and err < .85 and err < h.std() * .7): return None
    return float(err), float(e), float(s), gabled

def hips(T, rects, e, s, gabled=False, over=.4):
    """Corners [x, north, height] and triangles of the roofs, a little past the walls."""
    V, I = [], []
    for a, b, c, d in rects:
        a, b, c, d = a - over, b - over, c + over, d + over; w = min(c - a, d - b) / 2; k = 0 if gabled else w; lo, hi = e - s * over, e + s * (w - over); n = len(V)
        r = [(a + k, (b + d) / 2), (c - k, (b + d) / 2)] if c - a >= d - b else [((a + c) / 2, b + k), ((a + c) / 2, d - k)]
        V += [(a, b, lo), (c, b, lo), (c, d, lo), (a, d, lo), (*r[0], hi), (*r[1], hi)]
        I += [[0, 1, 5], [0, 5, 4], [1, 2, 5], [2, 3, 4], [2, 4, 5], [3, 0, 4]] if c - a >= d - b else [[0, 1, 4], [1, 2, 5], [1, 5, 4], [2, 3, 5], [3, 0, 4], [3, 4, 5]]
        for k in range(len(I) - 6, len(I)): I[k] = [n + q for q in I[k]]
    V = np.array(V); V[:, :2] = V[:, :2] @ T; return V, np.array(I) # the turn's inverse is its transpose

def cone(poly, e, s, over=.2):
    """The same for a round one: up from its own outline to a point."""
    (m, r), c = circle(poly), shapely.get_coordinates(shapely.orient_polygons(poly))[:-1]; n = len(c); d = c - m; V = np.vstack([np.column_stack([c + d / np.hypot(*d.T)[:, None] * over, np.full(n, e - s * over)]), [*m, e + s * r]]); k = np.arange(n); return V, np.column_stack([k, (k + 1) % n, np.full(n, n)])

def tile(S, look):
    """A corner is east, height, south in 1/16 m and its height over the building's own ground in 1/8 m. Pitches what it can in one tile of buildings, in its own metres east and north of its middle. Returns how many flat tops it saw and how many it changed."""
    p, a, i, info = S['p'].copy(), S['a'], S['i'].reshape(-1, 3).astype('i8'), S['info'].copy(); base = p[:, 1].astype('i4') - 2 * p[:, 3].astype('i4'); seen = done = 0; P, A, I = [p], [a], [i]; n = len(p)
    cut = np.flatnonzero((np.abs(np.diff(base)) > 3) | (np.diff(a.astype('i4'), axis=0) != 0).any(1)) + 1; runs = np.concatenate([[0], cut, [len(p)]]); own = np.searchsorted(runs, i[:, 0], 'right') - 1; order = np.argsort(own, kind='stable'); at = np.searchsorted(own[order], np.arange(len(runs)))
    for r in range(len(runs) - 1):
        v0, v1 = runs[r], runs[r + 1]; h = p[v0:v1, 3]; top = int(h.max())
        if a[v0, 3] or len(np.unique(h)) != 2: continue # a landmark's own colours, or a shape with more to it than walls and a top
        t = i[order[at[r]:at[r + 1]]]; cap = t[(p[t, 3] == top).all(1)]
        if not len(cap): continue
        c = np.stack([p[cap, 0] / 16, -p[cap, 2] / 16], -1); g = shapely.union_all([q for q in shapely.polygons(c) if q.area > 1e-3], grid_size=1 / 16)
        if g.geom_type != 'Polygon' or g.area < LEAST or len(g.interiors): continue
        seen += 1; f = fit(g, look)
        if f is None: continue
        T, rects, e, s, gabled = f; V, J = hips(T, rects, e, s, gabled) if rects else cone(g, e, s); hi = V[:, 2].max()
        if abs(hi - top / 8) > max(4, .4 * top / 8): continue # the survey saw another building here, or something over it
        k = np.arange(v0, v1)[h == top]; z0 = int(base[k[0]]); p[k, 3] = round(e * 8); p[k, 1] = z0 + round(e * 16)
        q = np.empty((len(V), 4)); q[:, 0], q[:, 1], q[:, 2], q[:, 3] = V[:, 0] * 16, z0 + V[:, 2] * 16, -V[:, 1] * 16, V[:, 2] * 8; b = np.repeat(a[v0:v0 + 1], len(V), 0); b[:, 2] = min(255, round(hi)); P.append(np.clip(np.round(q), -32767, 32767).astype('i2')); A.append(b); I.append(J + n); n += len(V); done += 1
        x0, y0, x1, y1 = g.bounds; m = (np.abs(info[:, 5] * 4 - (z0 + 2 * top)) < 8) & (np.abs(info[:, 0] / 4 - x0) < 2) & (np.abs(info[:, 1] / 4 - y0) < 2) & (np.abs(info[:, 2] / 4 - x1) < 2) & (np.abs(info[:, 3] / 4 - y1) < 2); info[m, 5] = round((z0 + hi * 16) / 4)
    if done: S['p'], S['a'], S['info'] = np.concatenate(P), np.concatenate(A), info; S['i'] = np.concatenate(I).ravel().astype('u2' if n < 65536 else 'u4')
    return seen, done

def one(job):
    f, src = job; tx, ty = map(int, os.path.basename(f)[:-7].split('_')); g = f'{src}/{tx}_{ty}.npz'
    if not os.path.exists(g): return f, 0, 0
    d = np.load(g); H = d['h']; n = len(H); edge = (n - 1000) // 2; B = np.unpackbits(d['building'])[:n * n].reshape(n, n)
    def look(x, y): c, r = np.floor(x + 500 + edge).astype(int), n - 1 - np.floor(y + 500 + edge).astype(int); ok = (c >= 0) & (c < n) & (r >= 0) & (r < n); c, r = c.clip(0, n - 1), r.clip(0, n - 1); return np.where(ok & (B[r, c] > 0), H[r, c] / 4., np.nan)
    h, S = load(f)
    if 'p' not in S: return f, 0, 0
    seen, done = tile(S, look)
    if done: save(f, h, S)
    return f, seen, done

def main():
    old, new, src = sys.argv[1:4]; only = sys.argv[5] if len(sys.argv) > 5 and sys.argv[4] == '--only' else None
    if os.path.exists(new): raise SystemExit(new + ' is already there')
    meta = json.load(open(f'{old}/meta.json')); shutil.copytree(old, new, copy_function=os.link, ignore=shutil.ignore_patterns('meta.json*')); H = hashlib.sha256(meta['v'].encode())
    jobs = [(f'{new}/b/{f}', src) for f in sorted(os.listdir(f'{new}/b')) if not only or f.startswith(only + '.')]; seen = done = 0
    with Pool(int(os.environ.get('CORES', 6))) as pool:
        for f, s, d in pool.imap(one, jobs, 8):
            seen += s; done += d
            if d: H.update(open(f, 'rb').read())
    print(len(jobs), 'tiles;', seen, 'flat tops of', LEAST, 'm2 and more;', done, 'pitched')
    meta['v'] = H.hexdigest()[:10]; d = json.dumps(meta, separators=(',', ':')).encode(); open(f'{new}/meta.json', 'wb').write(d); open(f'{new}/meta.json.gz', 'wb').write(gzip.compress(d, 9, mtime=0)); print('version', meta['v'])

if __name__ == '__main__': main()
