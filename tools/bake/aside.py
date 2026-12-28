"""Move the trees that stand on a path or in a street of a city's tiles to its edge.

    CITY=<id> python tools/bake/aside.py TILES OUT [--cores N]

A survey from the air finds the top of a tree, and its foot may stand some metres off. Where that puts a trunk in the middle of a path, whoever walks there runs into it. Such a tree
goes to the nearer edge, never farther than FAR, and to the height of the ground there; the others stay. Sidewalks are left alone: the page lays those itself, often with
street trees between them and the curb. OUT is a folder that does not exist yet; unchanged files in it are hard links to TILES, so never write into them in place. Run it after trees are planted.
"""
import argparse, gzip, hashlib, json, os, shutil, sys
from multiprocessing import Pool
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from relight import load, save

WAYS = (28, 29, 30, 31, 32) # footpath, service road, street, avenue, highway: their places in MAT of bake.py
CLEAR, FAR = .6, 9 # metres between a trunk and the edge, and the farthest a tree is moved

def ways(op, oa):
    """The middle line of every way in a tile as pieces: from, to (x, z in metres) and half its width."""
    a, p = oa.astype(int), op / 16; k = np.flatnonzero((a[:-1, 1] == 0) & (a[1:, 1] == 255) & (a[1:, 0] == a[:-1, 0]) & np.isin(a[:-1, 0], WAYS) & (a[:-1, 2] < 254))
    if len(k) < 2: return np.zeros((0, 5))
    j = np.flatnonzero((np.diff(k) == 2) & (a[k[1:], 0] == a[k[:-1], 0]) & (a[k[1:], 2] == a[k[:-1], 2])); c = ((p[k] + p[k + 1]) / 2)[:, [0, 2]]; q = np.c_[c[j], c[j + 1], a[k[j], 2] / 8]
    return q[np.hypot(q[:, 2] - q[:, 0], q[:, 3] - q[:, 1]) > .05]

def aside(xz, W, rounds=3):
    """Where the trees at `xz` go. Off one way may be on another, so it looks again; a tree that finds no free place within FAR stays where it was."""
    from scipy.spatial import cKDTree
    if not len(W) or not len(xz): return xz
    at, of = [], []
    for i, (ax, az, bx, bz, _) in enumerate(W): n = max(2, int(np.hypot(bx - ax, bz - az) / 6) + 2); at.append(np.c_[np.linspace(ax, bx, n), np.linspace(az, bz, n)]); of.append(np.full(n, i))
    tree, of = cKDTree(np.concatenate(at)), np.concatenate(of); new = xz.astype(float).copy(); reach = W[:, 4].max() + CLEAR + 3.1
    def onto(p):
        """For each spot the piece it stands on deepest, and how to leave it; none where it stands free."""
        out = np.zeros((len(p), 2)); on = np.zeros(len(p), bool)
        for t, near in enumerate(tree.query_ball_point(p, reach)):
            if not near: continue
            q = W[np.unique(of[near])]; d = q[:, 2:4] - q[:, :2]; L = (d ** 2).sum(1); s = np.clip(((p[t] - q[:, :2]) * d).sum(1) / L, 0, 1); f = q[:, :2] + d * s[:, None]; v = p[t] - f; r = np.hypot(*v.T); deep = q[:, 4] + .2 - r; k = deep.argmax()
            if deep[k] <= 0: continue
            on[t] = True; side = np.array([-d[k, 1], d[k, 0]]) / np.sqrt(L[k]); out[t] = (v[k] / r[k] if r[k] > .05 else side) * (q[k, 4] + CLEAR - r[k])
        return on, out
    left = np.arange(len(xz))
    for _ in range(rounds):
        on, go = onto(new[left]); left = left[on]; new[left] += go[on]
        if not len(left): break
    if len(left): on, _ = onto(new[left]); new[left[on]] = xz[left[on]]
    back = np.hypot(*(new - xz).T) > FAR; new[back] = xz[back]; return new

def one(job):
    f, old, out = job; g = f'{old}/g/{f}'; h, S = load(f'{old}/t/{f}'); t = S.get('t')
    if t is None or not len(t) or not os.path.exists(g): return 0, 0
    G = load(g)[1]
    if 'oa' not in G: return 0, len(t)
    xz = t[:, [0, 2]] / 16; new = np.clip(aside(xz, ways(G['op'], G['oa'])), -499.9, 499.9); m = np.hypot(*(new - xz).T) > .05
    if not m.any(): return 0, len(t)
    from scipy.interpolate import LinearNDInterpolator
    b = np.unique(np.r_[G['bp'], G['op']][:, :3], axis=0) / 16; b = b[np.unique(b[:, [0, 2]], axis=0, return_index=True)[1]]; up = LinearNDInterpolator(b[:, [0, 2]], b[:, 1]); dy = np.nan_to_num(up(new[m]) - up(xz[m]))
    t = t.copy(); t[m, 0], t[m, 1], t[m, 2] = np.round(new[m, 0] * 16), np.round(t[m, 1] + np.clip(dy, -3, 3) * 16), np.round(new[m, 1] * 16); S['t'] = t; save(f'{out}/t/{f}', h, S); return int(m.sum()), len(t)

def main():
    a = argparse.ArgumentParser(); a.add_argument('tiles'); a.add_argument('out'); a.add_argument('--cores', type=int, default=2); a = a.parse_args()
    if os.path.exists(a.out): raise SystemExit(a.out + ' is already there')
    shutil.copytree(a.tiles, a.out, copy_function=os.link, ignore=shutil.ignore_patterns('meta.json*')); meta = json.load(open(f'{a.tiles}/meta.json'))
    with Pool(a.cores) as pool: n = np.array(pool.map(one, [(f, a.tiles, a.out) for f in sorted(os.listdir(f'{a.tiles}/t'))], 8)).sum(0)
    print(int(n[0]), 'of', int(n[1]), 'trees moved off a path or street'); H = hashlib.sha256(meta['v'].encode())
    for f in sorted(os.listdir(f'{a.out}/t')): H.update(f.encode()); H.update(open(f'{a.out}/t/{f}', 'rb').read())
    meta['v'] = H.hexdigest()[:10]; d = json.dumps(meta, separators=(',', ':')).encode(); open(f'{a.out}/meta.json', 'wb').write(d); open(f'{a.out}/meta.json.gz', 'wb').write(gzip.compress(d, 9, mtime=0)); print('version', meta['v'])

if __name__ == '__main__': main()
