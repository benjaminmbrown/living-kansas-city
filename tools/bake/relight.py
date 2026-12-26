"""Put the street lights of a new bake into the tiles a city already has, and touch nothing else.

    CITY=<id> python tools/bake/relight.py TILES NEW_BAKE OUT

For a city whose tiles went through more steps after the bake, such as surveyed trees, which a new bake would undo. TILES is the city folder in
use, NEW_BAKE one made by bake.py with the new rules (see "Street lights" in docs/NEW_CITY.md), OUT a folder that does not exist yet. From the
new bake come the lamps and how each road's surface is lit; anything else that differs in the ground stops the run, as the two are then not of
the same data. Unchanged files are hard links to those in TILES, so never write into them in place.
"""
import gzip, hashlib, json, os, shutil, struct, sys
from multiprocessing import Pool
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import codec

def load(path):
    """The head and the sections of a tile, as baked (LBT1) or packed (LBT2)."""
    b = gzip.open(path).read(); n = struct.unpack_from('<I', b, 4)[0]; h = json.loads(b[8:8 + n]); T = h.pop('s'); at = 8 + n; S = {}
    for k, (o, c, t, w) in T.items():
        z = np.dtype('<' + t); raw = np.frombuffer(b, 'u1', c * z.itemsize, at + o)
        if b[:4] == b'LBT1': a = raw.view(z) if raw.ctypes.data % z.itemsize == 0 else np.frombuffer(raw.tobytes(), z)
        elif t == 'u1': a = np.cumsum(raw.reshape(w, -1), 1).astype('u1').T.ravel()
        else: q = raw.reshape(w, z.itemsize, -1).astype('i8'); q = sum(q[:, i] << (8 * i) for i in range(z.itemsize)); a = np.cumsum((q >> 1) ^ -(q & 1), 1).astype(z).T.ravel()
        S[k] = a.reshape(-1, w) if w > 1 or k == 'c' else a
    return h, S

def save(out, h, S):
    codec.write(out[:-3] + '.new', h, S); os.replace(out[:-3] + '.new.gz', out) # a new file in its place, not a write through the link

def one(job):
    kind, f, old, new, out = job; o, n, t = (f'{d}/{kind}/{f}' for d in (old, new, out)); h, S = load(o); fresh = load(n)[1] if os.path.exists(n) else {}
    if kind == 't':
        l = fresh.get('l'); S.pop('l', None)
        if l is not None: S['l'] = l
        save(t, h, S); return 0 if l is None else len(l)
    if 'oa' in S and 'oa' in fresh and S['oa'].shape == fresh['oa'].shape: # what farms.py wrote over plain grass stays
        k = (S['oa'][:, 0] == 3) & (fresh['oa'][:, 0] == 3) & (S['oa'][:, 2] > 0); fresh['oa'] = fresh['oa'].copy(); fresh['oa'][k, 1:3] = S['oa'][k, 1:3]
        k = (S['oa'][:, 0] == 15) & np.isin(fresh['oa'][:, 0], (1, 2, 3, 8, 24, 25)); fresh['oa'][k, :3] = S['oa'][k, :3] # and what cleared.py made bare
    if set(S) != set(fresh): raise SystemExit(f'{kind}/{f}: the two bakes hold different parts')
    for k in S:
        if S[k].shape != fresh[k].shape: raise SystemExit(f'{kind}/{f} {k}: the two bakes are not of the same data')
        d = S[k] != fresh[k]
        if d.any():
            if k not in ('oa', 'sa') or d[:, :3].any() or ((S[k][:, 3] ^ fresh[k][:, 3]) & 63).any(): raise SystemExit(f'{kind}/{f} {k}: more than the lights differs')
    save(t, h, fresh); return 0

def main():
    old, new, out = sys.argv[1:4]
    if os.path.exists(out): raise SystemExit(out + ' is already there')
    shutil.copytree(old, out, copy_function=os.link, ignore=shutil.ignore_patterns('meta.json*')); meta = json.load(open(f'{old}/meta.json'))
    jobs = [(k, f, old, new, out) for k in 'gft' for f in sorted(os.listdir(f'{old}/{k}'))]
    with Pool() as p: lamps = sum(p.imap_unordered(one, jobs, 16))
    bare = [f for f in sorted(os.listdir(f'{new}/t')) if not os.path.exists(f'{old}/t/{f}')]; added = 0 # lamps where no tree stands
    for f in bare:
        l = load(f'{new}/t/{f}')[1].get('l')
        if l is not None: codec.write(f'{out}/t/{f[:-3]}', {}, {'l': l}); meta['tiles']['t'].append([int(v) for v in f.split('.')[0].split('_')]); lamps += len(l); added += 1
    meta['lamps'] = True; meta['tiles']['t'].sort(); H = hashlib.sha256(meta['v'].encode())
    for k in 'gft':
        for f in sorted(os.listdir(f'{out}/{k}')): H.update(f.encode()); H.update(open(f'{out}/{k}/{f}', 'rb').read())
    meta['v'] = H.hexdigest()[:10]; d = json.dumps(meta, separators=(',', ':')).encode()
    open(f'{out}/meta.json', 'wb').write(d); open(f'{out}/meta.json.gz', 'wb').write(gzip.compress(d, 9, mtime=0))
    print('tiles relit', len(jobs), 'added', added, 'lamps', lamps, 'version', meta['v'])

if __name__ == '__main__': main()
