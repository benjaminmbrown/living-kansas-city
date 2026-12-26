"""Tile codec LBT2: per-component delta + zigzag + byte planes, then gzip. Same section sizes as raw, decoded in place by the client.
Run directly to convert a city baked with the old raw format:  codec.py web/public/city"""
import struct, json, gzip, zlib, numpy as np
def enc(a):
    if a.dtype.kind == 'i' and a.dtype.itemsize == 2:
        a = a.reshape(len(a), -1) if a.ndim > 1 else a.reshape(-1, 1); out = []
        for j in range(a.shape[1]):
            d = np.diff(a[:, j].astype('i4'), prepend=0).astype('i2').astype('i4'); z = (((d << 1) ^ (d >> 31)) & 0xffff).astype('<u2'); out += [(z & 255).astype('u1').tobytes(), (z >> 8).astype('u1').tobytes()]
        return b''.join(out)
    if a.dtype == np.uint8:
        a = a.reshape(len(a), -1); return np.diff(a.astype('i2'), axis=0, prepend=np.zeros((1, a.shape[1]), 'i2')).astype('u1').T.tobytes()
    w = a.dtype.itemsize; d = np.diff(a.reshape(-1).astype('i8'), prepend=0)
    if w == 2: d = ((d + 32768) % 65536) - 32768
    z = ((d << 1) ^ (d >> 63)).astype('u8') & ((1 << (8 * w)) - 1); return b''.join(((z >> (8 * k)) & 255).astype('u1').tobytes() for k in range(w))
def write(path, head, secs):
    body = b''; tab = {}
    for k, a in secs.items():
        if a is None: continue
        b = enc(np.ascontiguousarray(a)); tab[k] = [len(body), int(a.size), a.dtype.str[1:], int(a.shape[-1]) if a.ndim > 1 else 1]; body += b + b'\0' * (-len(b) % 4)
    h = json.dumps({**head, 's': tab}, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4)
    with open(path + '.gz', 'wb') as f: f.write(gzip.compress(struct.pack('<4sI', b'LBT2', len(h)) + h + body, 9, mtime=0))
def height_step(a):
    """Units of 1/16 m worth keeping. The graphics card holds the ground in half floats, whose steps are 1/8 m or coarser from
    128 m up: where all the land is that high, the finer half is dropped here and not downloaded first. Lower land stays exact."""
    return 2 if a.min() >= 128 * 16 else 1
def height(path, a):
    """LBH3: the step, then what a plane through the three neighbours already read (left, above, above left) did not foresee."""
    k = height_step(a); q = (a.astype('i4') + k // 2) // k; p = np.pad(q, ((1, 0), (1, 0)))
    d = q - (p[:-1, 1:] + p[1:, :-1] - p[:-1, :-1]); assert np.abs(d).max() < 16384, 'ground too steep to pack'
    z = ((d << 1) ^ (d >> 31)).astype('<u2').ravel()
    open(path, 'wb').write(gzip.compress(b'LBH3' + struct.pack('<I', k) + (z & 255).astype('u1').tobytes() + (z >> 8).astype('u1').tobytes(), 9, mtime=0))
def heights(path, gh, gw):
    """The ground in 1/16 m, as packed by height() or as the bake first writes it."""
    b = gzip.open(path).read(); n = gh * gw
    if b[:4] == b'LBH2': raise ValueError('packed the old way: run codec.py of that time, or bake again')
    if b[:4] != b'LBH3': return np.frombuffer(b, '<i2').reshape(gh, gw)
    z = np.frombuffer(b, 'u1', n, 8).astype('i4') | np.frombuffer(b, 'u1', n, 8 + n).astype('i4') << 8
    return ((z >> 1) ^ -(z & 1)).reshape(gh, gw).cumsum(0).cumsum(1) * struct.unpack_from('<I', b, 4)[0]
def convert(f):
    b = gzip.open(f).read()
    if b[:4] == b'LBT2': return 0
    n = struct.unpack_from('<I', b, 4)[0]; h = json.loads(b[8:8 + n]); s = {}
    for k, (o, c, t, w) in h.pop('s').items(): a = np.frombuffer(b, '<' + t, c, 8 + n + o); s[k] = a.reshape(-1, w) if w > 1 else a
    write(f[:-3], h, s); return 1
if __name__ == '__main__':
    import sys, glob, os, hashlib; from multiprocessing import Pool
    C = sys.argv[1]; fs = [f for k in 'gfbmlt' for f in glob.glob(f'{C}/{k}/*.gz')]
    with Pool() as p: print('converted', sum(p.imap_unordered(convert, fs, 32)), 'of', len(fs))
    m = json.load(open(C + '/meta.json')); raw = gzip.open(C + '/height.bin.gz').read()
    if raw[:4] not in (b'LBH2', b'LBH3'): height(C + '/height.bin.gz', np.frombuffer(raw, '<i2').reshape(m['gh'], m['gw']))
    H = hashlib.sha256()
    for f in sorted(fs) + [C + '/height.bin.gz', C + '/shore.bin.gz', C + '/shapes.json', C + '/places.json']: H.update(open(f, 'rb').read())
    m['v'] = H.hexdigest()[:10]; json.dump(m, open(C + '/meta.json', 'w'), separators=(',', ':'))
    for f in ('meta.json', 'places.json', 'shapes.json'): open(f'{C}/{f}.gz', 'wb').write(gzip.compress(open(f'{C}/{f}', 'rb').read(), 9, mtime=0))
    print('city version', m['v'])
