"""Turn ground where building has begun, but which the map and the survey still have as woods and fields, into a building site in a city's tiles.

    CITY=<id> python tools/bake/cleared.py TILES OUT MORE.json

MORE is the file of sites that tools/bake/sites.py takes with --more. Inside each ring the trees go, and what was drawn as something green becomes bare ground. Streets, buildings
and all else stay. OUT is a folder that does not exist yet; unchanged files in it are hard links to TILES, so never write into them in place. Run it after farms.py.
"""
import gzip, hashlib, json, os, shutil, sys
import numpy as np, shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from relight import load, save

GREEN, BARE = (1, 2, 3, 8, 24, 25), 15 # park, wood, grass, wetland, scrub, reserve; construction: their places in MAT of bake.py

def bare(oa, tri, east, north, ring):
    """Makes the green triangles whose middle is in the ring bare. Returns how many."""
    t = tri[np.isin(oa[tri[:, 0], 0], GREEN)]
    if len(t): t = t[shapely.contains_xy(ring, east[t].mean(1), north[t].mean(1))]
    oa[t.ravel(), :3] = BARE, 128, 0; return len(t)

def main():
    old, new, more = sys.argv[1:4]
    if os.path.exists(new): raise SystemExit(new + ' is already there')
    from geo import to_local
    rings = [(m['name'], to_local(shapely.Polygon([(b, a) for a, b in m['ring']]))) for m in json.load(open(more, encoding='utf8'))]; meta = json.load(open(f'{old}/meta.json')); shutil.copytree(old, new, copy_function=os.link, ignore=shutil.ignore_patterns('meta.json*')); H = hashlib.sha256(meta['v'].encode())
    for name, g in rings:
        x0, n0, x1, n1 = g.bounds; trees = pieces = 0
        for k, size in (('g', 1000), ('f', 4000), ('t', 1000)):
            for tx in range(int(x0 // size), int(x1 // size) + 1):
                for ty in range(int(n0 // size), int(n1 // size) + 1):
                    f = f'{new}/{k}/{tx}_{ty}.bin.gz'
                    if not os.path.exists(f): continue
                    h, S = load(f); e, n = (tx + .5) * size, (ty + .5) * size
                    if k == 't':
                        if S.get('t') is None: continue
                        keep = ~shapely.contains_xy(g, S['t'][:, 0] / 16 + e, n - S['t'][:, 2] / 16); trees += int((~keep).sum()); S['t'], S['c'] = (S['t'][keep], S['c'][keep]) if keep.any() else (None, None)
                    elif 'oa' in S: S['oa'] = S['oa'].copy(); pieces += bare(S['oa'], S['oi'].reshape(-1, 3).astype(int), S['op'][:, 0] / 16 + e, n - S['op'][:, 2] / 16, g)
                    save(f, h, S); H.update(open(f, 'rb').read())
        print(name, round(g.area / 4046.86, 1), 'acres;', trees, 'trees taken out,', pieces, 'pieces of ground made bare')
        if not trees and not pieces: raise SystemExit('nothing there to clear: is the ring in the right place?')
    meta['v'] = H.hexdigest()[:10]; d = json.dumps(meta, separators=(',', ':')).encode(); open(f'{new}/meta.json', 'wb').write(d); open(f'{new}/meta.json.gz', 'wb').write(gzip.compress(d, 9, mtime=0)); print('version', meta['v'])

if __name__ == '__main__': main()
