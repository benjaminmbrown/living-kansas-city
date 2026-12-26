"""Tell the fields and meadows in a city's tiles from plain grass, and touch nothing else.

    CITY=<id> python tools/bake/farms.py TILES OUT region.osm.pbf [--assume corn=1,soybeans=1]

The bake draws farmland, meadow and pasture as grass. This finds the mapped shape each piece of that grass was made from, and writes two of its
bytes that mean nothing for plain grass: which way the rows run (half a turn in 256 steps, from east towards south), and what grows there: the place of
the crop in `farms.crops` of city.json, or MEADOW or PASTURE. A page that does not know them draws grass, as before. OUT is a folder that does
not exist yet; unchanged files in it are hard links to TILES, so never write into them in place.

What grows in a field is on the map for a few only. The others get one of the crops in --assume, by weight, always the same for the same field;
farms.json, beside OUT, says for each whether its crop is mapped or assumed. A meadow of some size next to a farmyard is taken for a pasture.
"""
import argparse, collections, hashlib, json, os, pickle, shutil, sys, gzip
from multiprocessing import Pool
import numpy as np, shapely
from shapely import STRtree
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from relight import load, save

GRASS, MEADOW, PASTURE = 3, 200, 201 # GRASS: its place in MAT of bake.py
KEYS = ['landuse=farmland', 'landuse=meadow', 'landuse=pasture', 'landuse=farmyard', 'natural=grassland']
NEAR_YARD, PASTURE_FROM = 250, 15000 # metres, square metres

def heading(g):
    """Which way the longest side of the box around a field runs, in 256ths of half a turn: rows follow the long side."""
    c = shapely.get_coordinates(shapely.minimum_rotated_rectangle(g)); d = np.diff(c, axis=0); d = d[np.hypot(*d.T).argmax()]
    return int(round(np.arctan2(-d[1], d[0]) % np.pi / np.pi * 256)) % 256 # north is up on the map and minus z in the scene

def pick(id, shares):
    """One crop of several by weight, the same for the same field each time."""
    r = int(hashlib.sha256(str(id).encode()).hexdigest()[:8], 16) / 2 ** 32 * sum(shares.values())
    for k, w in shares.items():
        r -= w
        if r < 0: return k
    return k

def kind(id, tags, area, by_yard, crops, shares):
    """What grows on a mapped piece of ground: (its number in the tiles, whether the map says so)."""
    crop = tags.get('crop') or tags.get('produce') or ''; crop = {'soy': 'soybeans', 'maize': 'corn', 'soybean': 'soybeans'}.get(crop, crop)
    if tags.get('landuse') == 'farmland' and crop not in ('grass', 'hay', 'native_pasture', 'alfalfa'):
        return (crops.index(crop) + 1, True) if crop in crops else (crops.index(pick(id, shares)) + 1, False)
    if tags.get('landuse') == 'pasture' or tags.get('meadow') == 'pasture' or crop == 'native_pasture': return PASTURE, True
    if tags.get('landuse') == 'meadow' and by_yard and area >= PASTURE_FROM: return PASTURE, False
    return MEADOW, True

def mark(oa, tri, east, north, tree, num, codes):
    """Give the corners of each grass triangle the two bytes of the shape it was cut from. Shapes overlap, so where it lies is not enough: the bake left the
    shape's number, less what does not fit in a byte, in the last one. Returns the triangles found and those not, and how many got a kind."""
    t = tri[oa[tri[:, 0], 0] == GRASS]
    if not len(t): return np.zeros(3, int)
    p = shapely.points(east[t].mean(1), north[t].mean(1)); q, g = tree.query(p, predicate='dwithin', distance=DIST[0]); ok = num[g] % 256 == oa[t[q, 0], 3]; q, g = q[ok], g[ok]
    d = shapely.distance(p[q], tree.geometries[g]); o = np.lexsort((shapely.area(tree.geometries[g]), d > 0.01, q)); q, g = q[o], g[o]; first = np.r_[True, q[1:] != q[:-1]] if len(q) else np.zeros(0, bool)
    q, g = q[first], g[first]; c = codes[g]; has = c[:, 1] > 0; oa[t[q[has]].ravel(), 1:3] = np.repeat(c[has], 3, 0)
    return np.array([len(q), len(t) - len(q), has.sum()])

DIST = [0.5]
def one(job):
    k, f, old, out = job; h, S = load(f'{old}/{k}/{f}')
    if 'oa' not in S: return np.zeros(4)
    size = 1000 if k == 'g' else 4000; tx, ty = map(int, f.split('.')[0].split('_')); oa = S['oa'].copy(); p = S['op'] / 16; tri = S['oi'].reshape(-1, 3).astype(int)
    if ((oa[:, 0] == GRASS) & ((oa[:, 1] != 128) | (oa[:, 2] != 0))).any(): raise SystemExit(f'{k}/{f}: the fields are told apart already')
    DIST[0] = 0.5 if k == 'g' else 12 # far tiles are drawn from simpler shapes
    n = mark(oa, tri, p[:, 0] + (tx + .5) * size, (ty + .5) * size - p[:, 2], *G)
    if n[2]:
        S['oa'] = oa; save(f'{out}/{k}/{f}', h, S)
    e, s = p[:, 0][tri], p[:, 2][tri]; a = np.abs((e[:, 1] - e[:, 0]) * (s[:, 2] - s[:, 0]) - (e[:, 2] - e[:, 0]) * (s[:, 1] - s[:, 0])) / 2
    return np.r_[n, a[(oa[tri[:, 0], 0] == GRASS) & (oa[tri[:, 0], 2] > 0)].sum() / 1e6]

def main():
    a = argparse.ArgumentParser(); a.add_argument('tiles'); a.add_argument('out'); a.add_argument('pbf'); a.add_argument('--assume', default='corn=1,soybeans=1'); a = a.parse_args()
    if os.path.exists(a.out): raise SystemExit(a.out + ' is already there')
    from geo import ROOT, S as s, W, N, E, to_local
    from osm_cut import areas
    crops = [c['id'] for c in json.load(open(f"{ROOT}/cities/{os.environ['CITY']}/city.json"))['farms']['crops']]; shares = {k: float(v) for k, v in (x.split('=') for x in a.assume.split(','))}
    L = pickle.load(open(os.path.join(os.path.dirname(a.pbf), 'layers.pkl'), 'rb'))['area']; order = bake_order(); P = sorted([(p, c) for g, c, *_ in L for p in shapely.get_parts(g) if p.geom_type == 'Polygon' and p.area > 20], key=lambda x: (order.index(x[1]), -x[0].area)); del L
    num = np.array([k for k, x in enumerate(P) if x[1] == 'grass']); geo = np.array([P[k][0] for k in num], object); key = lambda g: (round(g.area, 1), *(round(v, 1) for v in g.bounds)); at = {key(g): i for i, g in enumerate(geo)}
    farm = [(i, t, to_local(g)) for i, t, g in areas([a.pbf], (s - .015, W - .015, N + .015, E + .015), KEYS)[1]]; yards = STRtree([g for _, t, g in farm if t.get('landuse') == 'farmyard']); codes = np.zeros((len(num), 2), 'u1'); rows = []; lost = 0; seen = collections.Counter()
    for id, t, g in farm:
        if t.get('landuse') == 'farmyard': continue
        c, sure = kind(id, t, g.area, len(yards.query(g, predicate='dwithin', distance=NEAR_YARD)) > 0, crops, shares); m = shapely.get_parts(g)
        for p in m:
            if p.area <= 20: continue
            i = at.get(key(p))
            if i is None: lost += 1; continue
            codes[i] = heading(p), c
        seen[c, sure] += g.area / 1e6; o = shapely.point_on_surface(g); rows.append([id, c, int(sure), round(g.area), round(o.x), round(-o.y)])
    print('mapped', {f"{crops[k[0] - 1] if k[0] < MEADOW else ['meadow', 'pasture'][k[0] - MEADOW]}{'' if k[1] else ' (assumed)'}": round(v, 1) for k, v in seen.items()}, 'sq km; shapes not in the tiles as grass', lost, flush=True)
    global G; G = (STRtree(geo), num, codes)
    shutil.copytree(a.tiles, a.out, copy_function=os.link, ignore=shutil.ignore_patterns('meta.json*')); meta = json.load(open(f'{a.tiles}/meta.json'))
    for k in 'gf':
        with Pool() as pool: n = sum(pool.imap_unordered(one, [(k, f, a.tiles, a.out) for f in sorted(os.listdir(f'{a.tiles}/{k}'))], 16))
        print(k, 'grass triangles found', int(n[0]), 'not found', int(n[1]), 'told apart', int(n[2]), 'covering', round(n[3], 1), 'sq km', flush=True)
        if n[1] > n[0] * .01: raise SystemExit('too many not found: these tiles were not baked from this data')
    H = hashlib.sha256(meta['v'].encode())
    for k in 'gf':
        for f in sorted(os.listdir(f'{a.out}/{k}')): H.update(f.encode()); H.update(open(f'{a.out}/{k}/{f}', 'rb').read())
    meta['v'] = H.hexdigest()[:10]; d = json.dumps(meta, separators=(',', ':')).encode()
    open(f'{a.out}/meta.json', 'wb').write(d); open(f'{a.out}/meta.json.gz', 'wb').write(gzip.compress(d, 9, mtime=0))
    json.dump({'crops': crops, 'fields': rows}, open(os.path.join(os.path.dirname(a.out.rstrip('/')), 'farms.json'), 'w'), separators=(',', ':')); print('version', meta['v'])

def bake_order():
    """The order bake.py draws kinds of ground in, read from it as it cannot be imported without baking."""
    import ast
    for l in open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'bake.py')):
        if l.startswith('area_order = '): return ast.literal_eval(l[13:])

if __name__ == '__main__': main()
