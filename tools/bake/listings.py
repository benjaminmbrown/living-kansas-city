"""What people know of single places, made ready for the map to put into its tiles as they load (web/src/engine/listings.ts).

    CITY=<id> python tools/bake/listings.py TILES

Reads every cities/<id>/bake/listings/*.json and writes cities/<id>/static/listings/index.json. A file is one place, written by hand:

    { "name": "..", "town": "..", "updated": "2026-12-27", "from": "what it was drawn from, shown to the public",
      "buildings": [ { "at": [lon, lat], "wall": "brick", "shade": 0.86 }, { "at": [lon, lat], "open": 2.9 } ],
      "trees": [ [lon, lat, height, crown] ], "paving": [ { "kind": "plaza", "ring": [[lon, lat], ..] } ],
      "card": { "id": "x-..", "kind": "Apartment complex", "outline": [[lon, lat], ..] } }

`card` is for a place that has no name on the map yet, in a city with `labels.names`: run this again after whatever writes those files. Give `"id"` alone to add to the card there is.
`at` is any point on the building; TILES says what stands there. `open` is a carport or a shelter: a roof of that height in metres on nothing to look through. `paving` is a plaza, parking, gravel,
rubble, worked earth or a strip of a sod field ("kind": "sod", with a "state": ready, young, cut, bare, worked, or track for where a sprinkler's wheels go; "rows": degrees from east towards south) inside a "ring", or along a "line" of some "width" in metres; what comes later lies on top. `fields` turns the farm
fields around a point, each [lon, lat], into sod: [ { "ring": [[lon, lat], ..], "rows": 90, "state": "ready" } ]. A tree without a
crown gets one that suits its height. Draw from what you may use, and write no more in `from` than is so. Pictures you looked at do not belong in the repository.
"""
import glob, json, os, sys
import numpy as np, shapely
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import codec
from geo import fwd
from relight import load

STYLE = {'wood': 0, 'brick': 1, 'brownstone': 2, 'stone': 3, 'concrete': 4, 'glass': 5, 'works': 6, 'civic': 7, 'structure': 8, 'modern': 9}; MAT = {'parking': (16, 64), 'plaza': (17, 64), 'gravel': (17, 13), 'rubble': (17, 21), 'earth': (15, 64)}
SOD, STATE = 202, {'ready': 0, 'young': 1, 'cut': 2, 'bare': 3, 'worked': 4, 'track': 5} # 202: beside MEADOW and PASTURE in farms.py

def runs(p, a):
    """Where each building's corners begin and end in a tile: its ground and its style, shade, height and tint are the same all through."""
    base = p[:, 1].astype('i4') - 2 * p[:, 3].astype('i4'); return np.concatenate([[0], np.flatnonzero((np.abs(np.diff(base)) > 3) | (np.diff(a.astype('i4'), axis=0) != 0).any(1)) + 1, [len(p)]])

def outline(tiles, x, n):
    """The outline, a little wide, of the smallest building over a point, or None."""
    best = None
    for tx in {int((x + d) // 1000) for d in (-60, 0, 60)}:
        for ty in {int((n + d) // 1000) for d in (-60, 0, 60)}:
            f = f'{tiles}/b/{tx}_{ty}.bin.gz'
            if not os.path.exists(f): continue
            S = load(f)[1]; e, c = tx * 1000 + 500, ty * 1000 + 500
            if 'p' not in S: continue
            at = np.column_stack([S['p'][:, 0] / 16 + e, c - S['p'][:, 2] / 16]); r = runs(S['p'], S['a'])
            for a, b in zip(r[:-1], r[1:]):
                if not ((at[a:b].min(0) - 1 < (x, n)) & (at[a:b].max(0) + 1 > (x, n))).all(): continue
                i = S['i'].reshape(-1, 3).astype(int); t = i[(i[:, 0] >= a) & (i[:, 0] < b)]; g = shapely.union_all([q for q in shapely.polygons(at[t]) if q.area > 1e-3], grid_size=1 / 16) # walls have no area from above
                if g.distance(shapely.Point(x, n)) < 1 and (best is None or g.area < best.area): best = g
    return None if best is None else best.buffer(.4, join_style='mitre').simplify(.1)

def grid(poly, cell=8.):
    """Corners and triangles of an outline, with a corner at least every few metres so that it follows the ground."""
    x0, y0, x1, y1 = poly.bounds; P, I = {}, []
    for x in np.arange(x0, x1, cell):
        for y in np.arange(y0, y1, cell):
            for q in shapely.get_parts(shapely.constrained_delaunay_triangles(poly.intersection(shapely.box(x, y, x + cell, y + cell)))):
                if q.geom_type != 'Polygon' or q.area < .01: continue
                c = shapely.get_coordinates(shapely.orient_polygons(q))[:3]; I += [P.setdefault((round(u, 2), round(v, 2)), len(P)) for u, v in c]
    return np.array(list(P)), I

def card(names, d, count):
    """Gives the place a name on the map and a card, or says on the card it has when its model was last updated."""
    read = lambda p: json.load(open(p, encoding='utf8')) if os.path.exists(p) else None
    def write(p, o): json.dump(o, open(p, 'w', encoding='utf8'), separators=(',', ':'), ensure_ascii=False)
    c = d['card']; meta, index = read(f'{names}/meta.json'), read(f'{names}/index.json'); row = next((r for r in index if r[4] == c['id']), None); more = {'m': {'from': d['from'], 'updated': d['updated']}}
    if 'outline' not in c:
        if row is None: raise SystemExit(f"{d['name']}: no card {c['id']}")
        cell = row[6]; rows = read(f'{names}/d/{cell}.json'); rows[c['id']].update(more); write(f'{names}/d/{cell}.json', rows); return
    q = np.array(c['outline'], float); g = shapely.Polygon(np.column_stack(fwd(q[:, 0], q[:, 1]))); m = g.centroid; x, z = round(m.x), round(-m.y); cell = f"{int(x // meta['cell'])}_{int(z // meta['cell'])}"; town = d['town'].split(',')[0]
    index = [r for r in index if r[4] != c['id']] + [[d['name'], x, z, 1, c['id'], town, cell]]; write(f'{names}/index.json', index)
    rows = read(f'{names}/d/{cell}.json') or {}; rows[c['id']] = {'k': c['kind'], 't': town, 'r': [[[round(a), round(b)] for a, b in shapely.get_coordinates(g.exterior)]], **({'b': count} if count else {}), **more}; write(f'{names}/d/{cell}.json', rows)
    if cell not in meta['cells']: meta['cells'].append(cell); write(f'{names}/meta.json', meta)
    near = [r for r in read(f'{names}/{cell}.json') or [] if r[5] != c['id']] + [[d['name'], x, z, round(g.area ** .5), 1, c['id']]]; write(f'{names}/{cell}.json', sorted(near, key=lambda r: -r[3]))

def main():
    tiles = sys.argv[1]; city = os.path.join(HERE, '../../cities', os.environ['CITY']); meta = json.load(open(f'{tiles}/meta.json')); G = codec.heights(f'{tiles}/height.bin.gz', meta['gh'], meta['gw']) / 16; out = []
    def ground(x, n):
        fx, fy = np.clip((np.asarray(x) - meta['gx0']) / meta['cell'], 0, meta['gw'] - 1.001), np.clip((np.asarray(n) - meta['gn0']) / meta['cell'], 0, meta['gh'] - 1.001); i, j = fx.astype(int), fy.astype(int); u, v = fx - i, fy - j
        return (G[j, i] * (1 - u) + G[j, i + 1] * u) * (1 - v) + (G[j + 1, i] * (1 - u) + G[j + 1, i + 1] * u) * v
    for f in sorted(glob.glob(f'{city}/bake/listings/*.json')):
        d = json.load(open(f, encoding='utf8')); looks, trees, paving, fields = [], [], [], []; turn = lambda deg: round(deg / 180 * 256) % 256
        for b in d.get('buildings', []):
            x, n = map(float, fwd(*b['at'])); g = outline(tiles, x, n)
            if g is None: raise SystemExit(f"{d['name']}: no building at {b['at']}")
            c = shapely.get_coordinates(g.exterior)[:-1]; o = {'ring': np.round(np.column_stack([c[:, 0], -c[:, 1]]), 1).ravel().tolist()}
            if 'wall' in b: o['style'] = STYLE[b['wall']]
            if 'open' in b: o['open'] = b['open']; o.setdefault('style', STYLE['structure'])
            if 'shade' in b: o['shade'] = round(b['shade'] * 255)
            looks.append(o)
        for lon, lat, h, *w in d.get('trees', []): x, n = map(float, fwd(lon, lat)); trees += [round(x, 1), round(float(ground(x, n)), 2), round(-n, 1), h, w[0] if w else round(h * .38, 1)]
        for q in d.get('paving', []):
            c = np.array(q.get('ring') or q['line'], float); c = np.column_stack(fwd(c[:, 0], c[:, 1])); P, I = grid(shapely.Polygon(c) if 'ring' in q else shapely.LineString(c).buffer(q['width'] / 2, quad_segs=4), 24. if q['kind'] == 'sod' else 8.); sod = q['kind'] == 'sod'; mat, info = (3, STATE[q['state']]) if sod else MAT[q['kind']]; paving.append({'mat': mat, **({'info': info} if info != 64 else {}), **({'turn': turn(q['rows']), 'kind': SOD} if sod else {}), 'p': np.round(np.column_stack([P[:, 0], ground(P[:, 0], P[:, 1]), -P[:, 1]]), 2).ravel().tolist(), 'i': I})
        for q in d.get('fields', []): c = np.array(q['ring'], float); c = np.column_stack(fwd(c[:, 0], c[:, 1])); fields.append({'ring': np.round(np.column_stack([c[:, 0], -c[:, 1]]), 1).ravel().tolist(), 'turn': turn(q['rows']), 'kind': SOD, 'num': STATE[q['state']]})
        if 'card' in d: card(f'{city}/static/names', d, sum('wall' in b for b in d.get('buildings', [])))
        out.append({k: d[k] for k in ('name', 'town', 'updated', 'from')} | {'looks': looks, 'trees': trees, 'paving': paving} | ({'fields': fields} if fields else {})); print(d['name'], len(looks), 'buildings,', len(trees) // 5, 'trees,', len(paving), 'pieces of paving')
    os.makedirs(f'{city}/static/listings', exist_ok=True); json.dump({'places': out}, open(f'{city}/static/listings/index.json', 'w', encoding='utf8'), separators=(',', ':'), ensure_ascii=False)

if __name__ == '__main__': main()
