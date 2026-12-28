"""What people know of single places, made ready for the map to put into its tiles as they load (web/src/engine/listings.ts).

    CITY=<id> python tools/bake/listings.py TILES

Reads every cities/<id>/bake/listings/*.json and writes cities/<id>/static/listings/index.json. A file is one place, written by hand:

    { "name": "..", "town": "..", "updated": "2026-12-27", "from": "what it was drawn from, shown to the public",
      "buildings": [ { "at": [lon, lat], "wall": "brick", "shade": 0.86, "high": 7 }, { "at": [lon, lat], "open": 2.9 } ],
      "trees": [ [lon, lat, height, crown] ], "felled": [ [lon, lat, radius] ], "paving": [ { "kind": "plaza", "ring": [[lon, lat], ..] } ],
      "card": { "id": "x-..", "kind": "Apartment complex", "outline": [[lon, lat], ..] } }

`card` is for a place that has no name on the map yet, in a city with `labels.names`: run this again after whatever writes those files. Give `"id"` alone to add to the card there is.
`at` is any point on the building, `wall` one of STYLE or "barn"; TILES says what stands there. `open` is a carport or a shelter: a roof of that height in metres on nothing to look through. `paving` is a plaza, parking, gravel,
rubble, worked earth, a garden bed ("kind": "bed", with "plants": flowers, mixed, grasses or shrubs), water in a basin, a painted pool (what water the map has there goes), pavers of red brick, a terrace of tan ones, or a strip of a sod field ("kind": "sod", with a "state": ready, young, cut, bare, worked, or track for where a sprinkler's wheels go; "rows": degrees from east towards south) inside a "ring", or along a "line" of some "width" in metres; what comes later lies on top. `fields` turns the farm
fields around a point, each [lon, lat], into sod: [ { "ring": [[lon, lat], ..], "rows": 90, "state": "ready" } ]. A tree without a
crown gets one that suits its height. Draw from what you may use, and write no more in `from` than is so. Pictures you looked at do not belong in the repository.
"""
import glob, json, os, sys
import numpy as np, shapely
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import codec
from geo import fwd
from relight import load

STYLE = {'wood': 0, 'brick': 1, 'brownstone': 2, 'stone': 3, 'concrete': 4, 'glass': 5, 'works': 6, 'civic': 7, 'structure': 8, 'modern': 9}; MAT = {'parking': (16, 64), 'plaza': (17, 64), 'gravel': (17, 13), 'rubble': (17, 21), 'earth': (15, 64), 'bed': (41, 64), 'water': (37, 64), 'pool': (26, 64), 'pavers': (42, 64), 'terrace': (42, 20)}
# what grows in a bed: the share of clipped evergreens, upright ones, shrubs, grasses and flowers (KINDS in gardens.ts), and how many square metres each plant has
PLANTS = {'flowers': ((.04, .02, .12, .16, .66), 1.5), 'mixed': ((.12, .06, .3, .2, .32), 2.4), 'grasses': ((.02, 0, .12, .7, .16), 1.8), 'shrubs': ((.2, .1, .55, .1, .05), 3.6)}; WIDE = (.55, .5, .7, .45, .3)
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

def plant(poly, what, seed):
    """Plants scattered over a bed, the same on every run: rows of x, north, half the width, kind and a number of its own."""
    share, room = PLANTS[what]; rng = np.random.default_rng(seed); x0, y0, x1, y1 = poly.bounds; step = room ** .5; xs, ys = np.meshgrid(np.arange(x0, x1, step), np.arange(y0, y1, step)); at = np.column_stack([xs.ravel(), ys.ravel()]) + rng.uniform(-.42, .42, (xs.size, 2)) * step
    at = at[shapely.contains_xy(poly.buffer(-.3), at[:, 0], at[:, 1])]; drift = np.floor(at / 4.5) # kinds and colours keep together in drifts a few metres wide, as gardeners set them
    def lot(k): return np.modf(np.abs(np.sin(drift[:, 0] * 12.9898 + drift[:, 1] * 78.233 + k) * 43758.5453))[0]
    kind = np.minimum(np.searchsorted(np.cumsum(share), np.where(rng.random(len(at)) < .7, lot(seed), rng.random(len(at)))), 4); own = np.clip(np.where(rng.random(len(at)) < .75, lot(seed + 5.), rng.random(len(at))), 0, .999)
    return np.column_stack([at, np.array(WIDE)[kind] * rng.uniform(.75, 1.25, len(at)), kind, own])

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
        d = json.load(open(f, encoding='utf8')); looks, trees, paving, fields, plants = [], [], [], [], []; turn = lambda deg: round(deg / 180 * 256) % 256
        for b in d.get('buildings', []):
            x, n = map(float, fwd(*b['at'])); g = outline(tiles, x, n)
            if g is None: raise SystemExit(f"{d['name']}: no building at {b['at']}")
            c = shapely.get_coordinates(g.exterior)[:-1]; o = {'ring': np.round(np.column_stack([c[:, 0], -c[:, 1]]), 1).ravel().tolist()}
            if 'wall' in b: o['style'] = STYLE['wood' if b['wall'] == 'barn' else b['wall']]
            if b.get('wall') == 'barn': o['tint'] = 10 # see buildings.ts
            if 'open' in b: o['open'] = b['open']; o.setdefault('style', STYLE['structure'])
            if 'high' in b: o['high'] = b['high']
            if 'shade' in b: o['shade'] = round(b['shade'] * 255)
            looks.append(o)
        for lon, lat, h, *w in d.get('trees', []): x, n = map(float, fwd(lon, lat)); trees += [round(x, 1), round(float(ground(x, n)), 2), round(-n, 1), h, w[0] if w else round(h * .38, 1)]
        for q in d.get('paving', []):
            c = np.array(q.get('ring') or q['line'], float); c = np.column_stack(fwd(c[:, 0], c[:, 1])); g = shapely.Polygon(c, [np.column_stack(fwd(*np.array(h, float).T)) for h in q.get('holes', [])]) if 'ring' in q else shapely.LineString(c).buffer(q['width'] / 2, quad_segs=4); P, I = grid(g, 24. if q['kind'] == 'sod' else 8.); sod = q['kind'] == 'sod'; mat, info = (3, STATE[q['state']]) if sod else MAT[q['kind']]; paving.append({'mat': mat, **({'info': info} if info != 64 else {}), **({'turn': turn(q['rows']), 'kind': SOD} if sod else {}), 'p': np.round(np.column_stack([P[:, 0], ground(P[:, 0], P[:, 1]), -P[:, 1]]), 2).ravel().tolist(), 'i': I})
            if 'plants' in q: w = plant(g, q['plants'], len(paving)); w[:, 1] *= -1; plants += [v for r in w for v in (round(r[0], 1), round(r[1], 1), round(r[2], 2), int(r[3]), round(r[4], 2))]
        dry = [[v for lon, lat in q['ring'] for x, n in [map(float, fwd(lon, lat))] for v in (round(x, 1), round(-n, 1))] for q in d.get('paving', []) if q['kind'] == 'pool' and 'ring' in q]
        for q in d.get('fields', []): c = np.array(q['ring'], float); c = np.column_stack(fwd(c[:, 0], c[:, 1])); fields.append({'ring': np.round(np.column_stack([c[:, 0], -c[:, 1]]), 1).ravel().tolist(), 'turn': turn(q['rows']), 'kind': SOD, 'num': STATE[q['state']]})
        if 'card' in d: card(f'{city}/static/names', d, sum('wall' in b for b in d.get('buildings', [])))
        felled = [[round(x, 1), round(-n, 1), r] for lon, lat, r in d.get('felled', []) for x, n in [map(float, fwd(lon, lat))]] # trees that are no longer there
        out.append(({'felled': felled} if felled else {}) | {k: d[k] for k in ('name', 'town', 'updated', 'from')} | {'looks': looks, 'trees': trees, 'paving': paving} | ({'fields': fields} if fields else {}) | ({'plants': plants} if plants else {}) | ({'dry': dry} if dry else {})); print(d['name'], len(looks), 'buildings,', len(trees) // 5, 'trees,', len(paving), 'pieces of paving,', len(plants) // 5, 'plants')
    os.makedirs(f'{city}/static/listings', exist_ok=True); json.dump({'places': out}, open(f'{city}/static/listings/index.json', 'w', encoding='utf8'), separators=(',', ':'), ensure_ascii=False)

if __name__ == '__main__': main()
