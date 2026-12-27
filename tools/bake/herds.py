"""Where made-up cattle, horses, bison and elk can graze on the pastures around a city.

    CITY=<id> python tools/bake/herds.py OUT.json area.osm.pbf [another.osm.pbf ...] [--trees DIR]

OUT is for "herds" of city.json (web/src/live/herds.ts). A pasture is what tools/bake/farms.py takes for one: ground mapped as pasture, and by assumption a meadow of
some size next to a farmyard. Ground mapped as a place where horses are kept has horses, and an enclosure or range
mapped as one of bison, or of bison and elk, has those. Only the ground is real: which animals stand on it, and how many, is a guess,
and each herd says whether its pasture is mapped or assumed. TREES is a folder of trees as cities/kansas-city/bake/trees.py writes them. Each animal gets a circle
to graze round, clear of buildings, streets, water, trees and the other animals. Run it again after a new extract.
"""
import collections, datetime, json, math, os, random, re, sys
from pathlib import Path
import numpy as np, shapely
from scipy.spatial import cKDTree

import geo
from farms import KEYS, NEAR_YARD, PASTURE, kind
from osm_cut import areas, cut, day
from sites import WIDE, Free

CATTLE, HORSES, BISON, ELK = 0, 1, 2, 3
WILD = {'Q82728': BISON, 'Q35517': ELK} # as Wikidata numbers them, which is how the map names a species
RANGE = re.compile(r'\b(bison|buffalo)\b.*\b(grazing|pasture|range|enclosure|herd)\b', re.I)
LEAST, PEN = 4000, 60 # square metres of a pasture, and of a pen where horses are kept

class Meadow(Free):
    """Clear ground that also keeps away from trees, by where their trunks are: a wood is too many crowns to cut out of a field."""
    def __init__(self, g, rng, trunks): super().__init__(g, rng); self.trunks = cKDTree(trunks) if len(trunks) else None
    def ok(self, x, n, room): return super().ok(x, n, room) and (self.trunks is None or self.trunks.query((x, n))[0] > room + 2.5)

SQUARES = {}
def trunks(folder, box):
    """The trees in a box, as [x, north]."""
    x0, n0, x1, n1 = box; out = [np.zeros((0, 2))]
    for tx in range(math.floor(x0 / geo.TILE), math.floor(x1 / geo.TILE) + 1):
        for ty in range(math.floor(n0 / geo.TILE), math.floor(n1 / geo.TILE) + 1):
            f = folder / f'{tx}_{ty}.npy'
            if f not in SQUARES: SQUARES[f] = np.load(f)[:, :2].astype(float) / 10 + (tx * geo.TILE, ty * geo.TILE) if f.exists() else out[0]
            a = SQUARES[f]; out.append(a[(a[:, 0] > x0) & (a[:, 0] < x1) & (a[:, 1] > n0) & (a[:, 1] < n1)])
    return np.concatenate(out)

def herd(area, horses_here, rng):
    """Which animals, and how many: small pastures more often have horses, and no field has a feedlot on it."""
    if horses_here and area < LEAST: return HORSES, 1
    what = HORSES if horses_here or rng.random() < (.4 if area < 40000 else .1) else CATTLE
    return (what, max(2, min(8, round(area / 10000)))) if what == HORSES else (what, max(3, min(40, round(area / 16000))))

def wild(t):
    """The wild grazers the map says are kept on a piece of ground."""
    said = t.get('species:wikidata', '') + ' ' + t.get('note', '') if t.get('attraction') == 'animal' or t.get('zoo') == 'enclosure' else ''
    return [k for q, k in WILD.items() if re.search(q + r'\b', said)] or ([BISON] if RANGE.search(t.get('name', '')) and (t.get('landuse') in ('grass', 'meadow', 'pasture', 'farmland') or t.get('natural') == 'grassland') else [])

def graze(free, n, rng, far=5):
    """[x, north, radius] of the circle each animal goes round, in loose groups."""
    x0, n0, x1, n1 = free.box; out = []
    for left in range(n, 0, -14):
        k = min(left, 14); mid = next((p for p in ((rng.uniform(x0, x1), rng.uniform(n0, n1)) for _ in range(200)) if free.ok(*p, min(6, far + 1))), None)
        if not mid: continue
        for _ in range(k):
            r = rng.uniform(far * .4, far); p = free.spot(r + 1.6, mid, 14 + 9 * math.sqrt(k), 40)
            if p: out.append((p[0], p[1], r))
    return out

def main():
    args = sys.argv[1:]; trees = None
    if '--trees' in args: i = args.index('--trees'); trees = Path(args[i + 1]); del args[i:i + 2]
    out, *files = args; box = (geo.S, geo.W, geo.N, geo.E)
    _, shapes = areas(files, box, KEYS + ['landuse=animal_keeping', 'landuse=grass', 'attraction=animal', 'zoo=enclosure', 'building', 'natural=water', 'water', 'admin_level=8', 'admin_level=4'], edited=True); local = lambda g: shapely.make_valid(geo.to_local(g))
    farm = [(i, t, local(g)) for i, t, g in shapes if not t.get('building') and (t.get('landuse') in ('farmland', 'meadow', 'pasture', 'farmyard') or t.get('landuse') == 'animal_keeping')]
    kept = {i: wild(t) for i, t, _ in shapes if not t.get('building') and wild(t)}; yards = shapely.STRtree([g for _, t, g in farm if t['landuse'] == 'farmyard']); found = [(i, t, g, True) for i, t, q in shapes if i in kept for g in [local(q)] if g.area > LEAST]
    for i, t, g in farm:
        if i in kept or t['landuse'] == 'farmyard' or g.area < (PEN if t['landuse'] == 'animal_keeping' else LEAST): continue
        if t['landuse'] == 'animal_keeping': code, sure = (PASTURE, True) if 'horse' in t.get('animal_keeping', '') else (0, True)
        else: code, sure = kind(i, t, g.area, len(yards.query(g, predicate='dwithin', distance=NEAR_YARD)) > 0, ['-'], {'-': 1})
        if code == PASTURE: found.append((i, t, g, sure))
    tree = shapely.STRtree([f[2] for f in found]); raw = np.array([g for _, t, g in shapes if t.get('building') or t.get('natural') == 'water' or t.get('water')], object) # the rest of the city is no concern
    around = shapely.STRtree([shapely.box(*np.array(geo.inv(np.array([x0 - 30, x1 + 30]), np.array([n0 - 30, n1 + 30]))).T.ravel()) for x0, n0, x1, n1 in (f[2].bounds for f in found)]); solid = [local(g) for g in raw[np.unique(around.query(raw, 'intersects')[0])]]
    _, ways, _ = cut(files, box, ['highway', 'railway=rail', 'waterway=stream', 'waterway=river', '@']); lines, wide = [], []
    for _, line, t in ways.values():
        k = t.get('highway'); w = 7 if t.get('railway') or t.get('waterway') else WIDE.get((k or '').removesuffix('_link'), 3 if k else 0)
        if w and len(line) > 1: lines.append([q[:2] for q in line]); wide.append(w + 1)
    x, n = geo.fwd(*np.array([q for l in lines for q in l], dtype=float).T); q = shapely.linestrings(np.column_stack([x, n]), indices=np.repeat(np.arange(len(lines)), [len(l) for l in lines])); roads = [(q[k], wide[k]) for k in np.unique(tree.query(q, 'dwithin', 20)[0])]
    st, rt = shapely.STRtree(solid), shapely.STRtree([r[0] for r in roads]); adm = lambda k: [(t['name'], geo.to_local(g)) for _, t, g in shapes if t.get('admin_level') == k and t.get('name') and t.get('boundary') == 'administrative']; towns, states = adm('8'), adm('4')
    rows, names, count, taken = [], [], collections.Counter(), []
    for i, t, g, sure in sorted(found, key=lambda f: (f[0] not in kept, not f[3], f[2].area)): # what is mapped comes first where two overlap
        mid = g.representative_point()
        if any(q.contains(mid) for q in taken): count['on another'] += 1; continue
        pen = t.get('landuse') == 'animal_keeping' and g.area < LEAST; clear = g.buffer(-.5 if pen else -2).difference(shapely.union_all([solid[k].buffer(4) for k in st.query(g, 'dwithin', 8)] + [roads[k][0].buffer(roads[k][1]) for k in rt.query(g, 'dwithin', 20)]))
        if clear.area < (PEN / 2 if pen else LEAST / 2): count['no room'] += 1; continue
        rng = random.Random(i); what, n = (kept[i][0], max(6, min(24, round(clear.area / 9000)))) if i in kept else herd(clear.area, t['landuse'] == 'animal_keeping', rng); at = graze(Meadow(clear, rng, trunks(trees, g.buffer(9).bounds) if trees and not pen else []), n, rng, 1.4 if pen else 5)
        if not at: count['no room'] += 1; continue
        taken.append(g); town = next((m for m, q in towns if q.contains(mid)), None); state = next((m for m, q in states if q.contains(mid)), None); where = ', '.join(x for x in (town or 'Outside city limits', state) if x)
        if where not in names: names.append(where)
        d = datetime.datetime.fromtimestamp(int(t['@']), datetime.timezone.utc); count[('cattle', 'horses', 'bison', 'elk')[what], 'mapped' if sure else 'assumed'] += len(at)
        # where two kinds share the ground, the first loose group is of the first kind and the rest of the second
        for j, k in enumerate(kept.get(i, [what])):
            some = at if len(kept.get(i, [])) < 2 else at[:14] if j == 0 else at[14:]
            if some: rows.append([round(mid.x), round(-mid.y), int(i[1:]) % 9973 + j, k, int(sure), round(g.area), names.index(where), d.year * 10000 + d.month * 100 + d.day, [round(v * 10) for x, n, r in some for v in (x - mid.x, mid.y - n, r)]])
    Path(out).parent.mkdir(parents=True, exist_ok=True); newest = max(int(t['@']) for _, _, t in ways.values() if t.get('@'))
    Path(out).write_text('{"asOf":' + json.dumps(day(newest)) + ',"towns":' + json.dumps(names) + ',"herds":[' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows) + ']}\n', encoding='utf-8', newline='\n'); print(len(rows), 'herds;', dict(count), ';', os.path.getsize(out) // 1024, 'KB')

if __name__ == '__main__': main()
