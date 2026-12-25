"""The tall light masts of freeway junctions, from the same laser survey as the trees.

    python masts.py find TREES_DIR ROADS_PKL       writes masts.json beside this file
    python masts.py put TILES OUT                  puts them into baked and relit tiles, as a new folder

A mast is a single thin point 24 m or more above open ground. The survey step (trees.py) took such points for very tall, very thin trees. `find`
lists those beside a freeway with nothing over 2.5 m around them. `put` takes every one of them out of the trees, and makes a light of those that
stand at a junction lit from masts (within 650 m of one that lamps.py placed by rule) or, from 29 m up, in a group. Points by a known radio tower
get no light. The guesses of lamps.py within 250 m of a surveyed mast make way for it. The survey has no lights in it, so a few may be poles for
signs or telephones. Masts over 42 m are missing, as trees.py looks no higher.
"""
import glob, gzip, hashlib, json, os, shutil, sys
from pathlib import Path
import numpy as np
HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[2]; sys.path.insert(0, str(ROOT / 'tools/bake'))
LEAST, GROUPED, THIN, OPEN = 24, 29, 2.6, 2.5
from lamps import KIND; kind = KIND['high-mast']

def find(src, roads):
    import pickle, shapely
    A = [] # east, north, height, crown
    for f in glob.glob(src + '/*.npy'):
        t = np.load(f); tx, ty = map(int, Path(f).stem.split('_')); t = t[(t[:, 2] >= LEAST * 10) & (t[:, 3] <= THIN * 10)] / 10
        if len(t): A.append(t + [tx * 1000, ty * 1000, 0, 0])
    A = np.concatenate(A); ways = shapely.STRtree([r[0] for r in pickle.load(open(roads, 'rb'))['road'] if any(str(v).startswith(('motorway', 'trunk')) for v in r[5:])])
    i, d = ways.query_nearest(shapely.points(A[:, :2]), max_distance=90, return_distance=True, all_matches=False); A = A[np.unique(i[0])]; y, x = np.mgrid[-8:9, -8:9]; d = np.hypot(x, y); keep = []; maps = {}
    for a in A[np.lexsort((A[:, 1], A[:, 0], -A[:, 2]))]:
        k = int(a[0] // 1000), int(a[1] // 1000)
        if k not in maps: maps[k] = np.load(f'{src}/heights/{k[0]}_{k[1]}.npz')['h'] / 4
        h = maps[k]; n = len(h); pad = (n - 1000) // 2; c, r = int(a[0] - k[0] * 1000 + pad), int(n - 1 - (a[1] - k[1] * 1000 + pad)); w = h[r - 8:r + 9, c - 8:c + 9]
        if w.shape == d.shape and np.percentile(w[(d >= 4) & (d <= 8)], 75) < OPEN and all(np.hypot(*(a[:2] - b[:2])) > 12 for b in keep): keep.append(a) # one point per mast
    json.dump([[round(float(v), 1) for v in a[:3]] for a in keep], open(HERE / 'masts.json', 'w'), separators=(',', ':')); print('thin tall points by freeways', len(A), 'standing alone', len(keep))

def choose(P, guessed, towers):
    """Which of the poles are lights."""
    far = lambda a, B: np.hypot(B[:, 0] - a[0], B[:, 1] - a[1]) if len(B) else np.array([1e9]); tall = P[P[:, 2] >= GROUPED]
    return np.array([far(p, towers).min() > 60 and (far(p, guessed).min() < 650 or (p[2] >= GROUPED and (far(p, tall) < 450).sum() > 1)) for p in P])

def put(old, out):
    import codec
    from relight import load
    if os.path.exists(out): raise SystemExit(out + ' is already there')
    P = np.array(json.load(open(HERE / 'masts.json'))); meta = json.load(open(f'{old}/meta.json')); T = {}
    towers = np.array([((t['lon'] - meta['lon0']) * 86504.67, (t['lat'] - meta['lat0']) * 111017.39) for t in json.load(open(HERE.parent / 'static/towers/index.json'))['towers']])
    guess = []
    for f in sorted(os.listdir(f'{old}/t')):
        tx, ty = map(int, f.split('.')[0].split('_')); h, S = load(f'{old}/t/{f}'); T[tx, ty] = (h, S); l = S.get('l')
        if l is not None: g = l[l[:, 3] == kind]; guess += [(tx * 1000 + 500 + a / 16, ty * 1000 + 500 - c / 16) for a, _, c, _ in g.tolist()]
    guess = np.array(guess); lit = choose(P, guess, towers); L = P[lit]; shutil.copytree(old, out, copy_function=os.link, ignore=shutil.ignore_patterns('meta.json*')); gone = dropped = added = 0
    for (tx, ty), (h, S) in T.items():
        near = lambda Q, reach: Q[(np.abs(Q[:, 0] - tx * 1000 - 500) < 500 + reach) & (np.abs(Q[:, 1] - ty * 1000 - 500) < 500 + reach)]; at = lambda a: np.c_[tx * 1000 + 500 + a[:, 0] / 16, ty * 1000 + 500 - a[:, 2] / 16]; change = False
        t, l, ys = S.get('t'), S.get('l'), []
        if t is not None and len(Q := near(P, 8)):
            xy = at(t.astype('f8')); hit = np.zeros(len(t), bool)
            for q in Q: hit |= (np.hypot(xy[:, 0] - q[0], xy[:, 1] - q[1]) < 7) & (t[:, 3] >= 200)
            if hit.any(): S['t'] = t[~hit]; gone += int(hit.sum()); change = True; S['c'] = S['c'].reshape(-1, 1)[~hit] if 'c' in S else None
        if l is not None and len(Q := near(L, 250)):
            xy = at(l.astype('f8')); hit = (l[:, 3] == kind) & (np.hypot(xy[:, None, 0] - Q[None, :, 0], xy[:, None, 1] - Q[None, :, 1]).min(1) < 250)
            if hit.any(): S['l'] = l = l[~hit]; dropped += int(hit.sum()); change = True
        new = [q for q in L if tx == q[0] // 1000 and ty == q[1] // 1000]
        if new:
            ref = [a for a in (t, l) if a is not None and len(a)]; ref = np.concatenate(ref); xy = at(ref.astype('f8')) # the ground's height, from the nearest thing that stands on it
            S['l'] = np.concatenate(([] if l is None else [l]) + [np.array([[round((q[0] - tx * 1000 - 500) * 16), ref[np.hypot(xy[:, 0] - q[0], xy[:, 1] - q[1]).argmin(), 1], round((ty * 1000 + 500 - q[1]) * 16), kind] for q in new], 'i2')]); added += len(new); change = True
        if change: S = {k: v for k, v in S.items() if v is not None and len(v)}; codec.write(f'{out}/t/{tx}_{ty}.new', h, S); os.replace(f'{out}/t/{tx}_{ty}.new.gz', f'{out}/t/{tx}_{ty}.bin.gz')
    H = hashlib.sha256(meta['v'].encode())
    for f in sorted(os.listdir(f'{out}/t')): H.update(f.encode()); H.update(open(f'{out}/t/{f}', 'rb').read())
    meta['v'] = H.hexdigest()[:10]; d = json.dumps(meta, separators=(',', ':')).encode(); open(f'{out}/meta.json', 'wb').write(d); open(f'{out}/meta.json.gz', 'wb').write(gzip.compress(d, 9, mtime=0))
    print('trees that were poles', gone, 'guessed masts replaced', dropped, 'surveyed masts', added, 'masts now', len(guess) - dropped + added, 'version', meta['v'])

if __name__ == '__main__': {'find': find, 'put': put}[sys.argv[1]](*sys.argv[2:])
