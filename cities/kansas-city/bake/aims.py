"""Johnson County, Kansas: zoning, land use, school areas and survey markers, read out of the county's own published PDF maps.

    uv run --no-project --with pymupdf --with pyproj --with numpy --with shapely --with rasterio \
      python cities/kansas-city/bake/aims.py PDF_DIR schools|survey|zoning|landuse|all

PDF_DIR holds the maps as AIMS (Johnson County's mapping office) names them: schooldistricts.pdf, Surveyor4000.pdf, zoning_4000.pdf and
landuse4000.pdf. They are vector drawings with named layers and the map's coordinates inside, so nothing is traced by eye. Writes
../static/aims: school areas as outlines (web/src/live/districts.ts), zoning and land use as a grid of classes (web/src/live/areas.ts) and
survey markers as points. Land use is drawn lot by lot on the county's map; here lots of one kind run together.
The commissioner districts map prints the districts' numbers without their borders, so it gives no layer.
"""
import collections, gzip, json, os, re, sys
from pathlib import Path
import numpy as np, pymupdf, shapely
from pyproj import Transformer
os.environ.setdefault('CITY', 'kansas-city'); HERE = Path(__file__).resolve().parent; sys.path[:0] = [str(HERE.parents[2] / 'tools/bake'), str(HERE)]
import geo
OUT = HERE.parent / 'static/aims'; CREDIT = 'Johnson County AIMS'
PLANE = '+proj=lcc +lat_1=38.71666666666667 +lat_2=39.78333333333333 +lat_0=38.33333333333334 +lon_0=-98 +x_0=400000 +y_0=0 +datum=NAD83 +units=us-ft +no_defs'  # as the PDFs say
TO, BACK = (Transformer.from_crs(a, b, always_xy=True) for a, b in ((4326, PLANE), (PLANE, 4326)))
NAMES = {'Vacant Residential': ('Vacant residential', '#f5edb4'), 'Single-Family Resid.': ('Single-family residential', '#f2d64b'), 'Single-Family Residential': ('Single-family residential', '#f2d64b'), 'Duplex or Triplex': ('Duplex or triplex', '#eeb04f'), 'Other Residential': ('Other residential', '#d98a1f'),
         'Multi-Family Residential': ('Multi-family residential', '#d98a1f'), 'Mobile Home': ('Mobile home', '#a8662b'), 'Office': ('Office', '#e08be0'), 'Business-Office': ('Business: office', '#e08be0'), 'General Commercial': ('General commercial', '#e0453f'), 'Business-Commercial': ('Business: commercial', '#e0453f'),
         'Light Industrial': ('Light industrial', '#b79af0'), 'Heavy Industrial': ('Heavy industrial', '#7a3fd0'), 'Industrial': ('Industrial', '#7a3fd0'), 'Vac. Comm./Indus.': ('Vacant commercial or industrial', '#b9b9b9'), 'Agricutural': ('Agricultural', '#a5cf8a'), 'Agricultural': ('Agricultural', '#a5cf8a'),
         'Govt./Public': ('Government or public', '#4fc3d9'), 'Recreational': ('Recreational', '#1f8a3b'), 'Civic/Parks': ('Civic or parks', '#1f8a3b'), 'Lake': ('Lake', '#3c7fc0'), 'Multi-Use': ('Multi-use', '#f29bb5')}  # as printed: as said here, with colours that tell apart on the map
CELL = 6  # metres to a grid cell

class Map:
    def __init__(self, path):
        self.doc = pymupdf.open(path); p = self.page = self.doc[0]; v = self.doc.xref_get_key(p.xref, 'VP')[1]; num = lambda k: [float(x) for x in re.search(k + r'\s*\[([^\]]+)', v)[1].split()]
        b, g, H = num('BBox'), num('GPTS'), p.rect.height; px = np.array([(b[0], H - b[3], 1), (b[0], H - b[1], 1), (b[2], H - b[1], 1), (b[2], H - b[3], 1)]); ft = np.array([TO.transform(g[i + 1], g[i]) for i in (0, 2, 4, 6)])
        self.m = np.linalg.lstsq(px, ft, rcond=None)[0]; off = np.abs(px @ self.m - ft).max() * .3048; print(Path(path).name, 'position fits its printed corners within', round(off, 1), 'm; feet to a point', self.m[:2].round(3).tolist()); assert off < 3
        self.day = max(re.findall(r'(?:January|February|March|April|May|June|July|August|September|October|November|December) \d\d?, 20\d\d', p.get_text()), key=lambda s: s[-4:]); import datetime; self.day = datetime.datetime.strptime(self.day, '%B %d, %Y').date().isoformat()
    def local(self, xy):
        """page points -> metres east and north of the city's centre"""
        f = np.column_stack([xy, np.ones(len(xy))]) @ self.m; return np.column_stack(geo.fwd(*BACK.transform(f[:, 0], f[:, 1])))
    def drawings(self, *layers):
        if not hasattr(self, 'all'): self.all = self.page.get_drawings()
        return [d for d in self.all if d.get('layer') in layers]
    def spans(self): return [s for b in self.page.get_text('dict')['blocks'] for l in b.get('lines', []) for s in l['spans'] if s['text'].strip()]

def rings(d):
    """The closed lines of one drawing, in page points."""
    out, cur = [], []
    for i in d['items']:
        if i[0] == 're': r = i[1]; out.append([(r.x0, r.y0), (r.x1, r.y0), (r.x1, r.y1), (r.x0, r.y1)]); continue
        if i[0] == 'qu': q = i[1]; out.append([(q.ul.x, q.ul.y), (q.ur.x, q.ur.y), (q.lr.x, q.lr.y), (q.ll.x, q.ll.y)]); continue
        a, b = i[1], i[-1]
        if not cur or abs(cur[-1][0] - a.x) + abs(cur[-1][1] - a.y) > 1e-3:
            if len(cur) > 1: out.append(cur)
            cur = [(a.x, a.y)]
        cur.append((b.x, b.y))
    if len(cur) > 1: out.append(cur)
    # an area that runs off the page comes in the pieces between its crossings of the edge, in order: one ring again
    far = lambda r: abs(r[0][0] - r[-1][0]) + abs(r[0][1] - r[-1][1]) > 1; cut = [r for r in out if far(r)] if all(i[0] == 'l' for i in d['items']) else []
    return [r for r in out if r not in cut] + ([[p for r in cut for p in r]] if cut else [])
def shapes(m, D):
    """An area for each drawing, holes left out (a point is inside when it is in an odd number of rings). Placed in one go: a map has a million corners."""
    R = [[r for r in rings(d) if len(r) > 2] for d in D]; flat = [q for r in R for q in r]; xy = m.local(np.array([p for q in flat for p in q])); at = 0; out = []
    for r in R:
        parts = []
        for q in r: parts.append(shapely.Polygon(xy[at:at + len(q)])); at += len(q)
        parts = sorted((p if p.is_valid else shapely.make_valid(p) for p in parts), key=lambda q: -q.area); g = parts[0] if parts else shapely.Polygon()
        for p in parts[1:]: g = g.symmetric_difference(p)
        out.append(g)
    return out
def polys(g): return [p for p in shapely.get_parts(shapely.get_parts(g)) if p.geom_type == 'Polygon' and p.area > 400]

def schools(folder):
    m = Map(folder / 'schooldistricts.pdf'); S = m.spans(); from golf import pack as packed
    for layer, colour, size, file, word in (('Elementary Attendence', 0xa900e6, (4, 9), 'elementary', 'Elementary school area'), ('Middle Attendence', 0x38a800, (6, 12), 'middle', 'Middle school area'), ('High Attendence', 0x7a8ef5, (16, 16), 'high', 'High school area'), ('School Districts', 0x7a8ef5, (15, 60), 'districts', 'School district')):
        A = shapes(m, m.drawings(layer)); L = [s for s in S if s['color'] == colour and size[0] <= round(s['size']) <= size[1] and (file != 'districts' or round(s['size']) != 16) and s['bbox'][1] > 150]
        at = m.local(np.array([((s['bbox'][0] + s['bbox'][2]) / 2, (s['bbox'][1] + s['bbox'][3]) / 2) for s in L])) if L else np.zeros((0, 2)); names = collections.defaultdict(list); lost = []
        for s, q in zip(L, at):
            hit = [i for i, g in enumerate(A) if g.contains(shapely.Point(q))]
            if hit: names[min(hit, key=lambda i: A[i].area)].append(s)
            else: lost.append((s, q))
        for s, q in lost:  # printed beside its area, for want of room: the nearest one without a name
            free = [i for i in range(len(A)) if not names[i]]
            if free: i = min(free, key=lambda i: A[i].distance(shapely.Point(q))); print('  ', s['text'], 'is printed', round(A[i].distance(shapely.Point(q))), 'm outside an unnamed area, taken as its name'); names[i].append(s)
        D = []; bare = 0
        for i, g in enumerate(A):
            w = []
            for s in sorted(names[i], key=lambda s: (round(s['bbox'][1]), s['bbox'][0])):
                if s['text'].strip() not in w: w.append(s['text'].strip())
            n = re.sub(r'^SM ', 'Shawnee Mission ', ' '.join(w)).replace('ApacheIS', 'Apache IS'); bare += not n; P = polys(g.simplify(3)); R = [r.coords for p in P for r in (p.exterior, *p.interiors)]
            if not R: continue
            D.append({'id': f'{file}-{i}', 'name': n or f'{word}, not named on the map', 'sub': word.lower(), 'rows': [], 'rings': [packed([geo_ll(x, y) for x, y in r]) for r in R]})
        save(file, {'asOf': m.day, 'districts': D}); print(' ', word, len(D), 'areas,', bare, 'without a name'); print('   ', sorted(d['name'] for d in D)[:130])
def geo_ll(x, n): lo, la = geo.inv(x, n); return float(la), float(lo)
def save(name, d): OUT.mkdir(parents=True, exist_ok=True); (OUT / f'{name}.json').write_text(json.dumps(d, separators=(',', ':'), ensure_ascii=False), encoding='utf8'); print('  wrote', name, (OUT / f'{name}.json').stat().st_size // 1024, 'KB')

def survey(folder):
    m = Map(folder / 'Surveyor4000.pdf'); K = {(85, 255, 0): 'g', (255, 170, 0): 'd', (255, 0, 0): 'm'}; P = []
    for d in m.drawings('Section Corners'): r = d['rect']; P.append((K[tuple(round(v * 255) for v in d['fill'])], (r.x0 + r.x1) / 2, (r.y0 + r.y1) / 2))
    seen = collections.Counter()
    for t in m.page.get_texttrace():
        if t.get('layer') != 'Monuments': continue
        for c in t['chars']:
            k = {'#': 'h', ')': 'v', 'X': 'b'}.get(chr(c[0])); seen[chr(c[0])] += 1
            if k: x0, y0, x1, y1 = c[3]; P.append((k, (x0 + x1) / 2, (y0 + y1) / 2))
    xy = m.local(np.array([(p[1], p[2]) for p in P])); q = [geo_ll(x, y) for x, y in xy]; save('survey', {'asOf': m.day, 'points': [list(p) for p in dict.fromkeys((p[0], round(la, 5), round(lo, 5)) for p, (la, lo) in zip(P, q))]}); print('  symbols', dict(seen), 'points', collections.Counter(p[0] for p in P))

def grid(folder, pdf, layer, file, name):
    """The classes of a map as one byte to a cell, row by row from the north, as runs of (class, length)."""
    from rasterio.features import rasterize
    from rasterio.transform import Affine
    m = Map(folder / pdf); D = [d for d in m.drawings(layer) if d['fill']]; key = lambda d: tuple(round(v * 255) for v in d['fill']); S = m.spans(); C = []
    for q in sorted(m.drawings('Legend'), key=lambda d: d['rect'].y0):
        r = q['rect']; y = (r.y0 + r.y1) / 2; t = min((s for s in S if 0 < s['bbox'][0] - r.x1 < 60), key=lambda s: abs((s['bbox'][1] + s['bbox'][3]) / 2 - y)); C.append((key(q), t['text'].strip()))
    print('  classes', C); no = {c: i + 1 for i, (c, _) in enumerate(C)}; miss = collections.Counter(key(d) for d in D if key(d) not in no); assert not miss, miss
    G = list(zip(shapes(m, D), (no[key(d)] for d in D))); G = [(g, k) for g, k in G if g is not None and not g.is_empty]; b = shapely.total_bounds([g for g, _ in G]); x0, y1 = np.floor(b[0] / CELL) * CELL, np.ceil(b[3] / CELL) * CELL; w, h = int(np.ceil((b[2] - x0) / CELL)), int(np.ceil((y1 - b[1]) / CELL))
    a = rasterize(G, out_shape=(h, w), transform=Affine(CELL, 0, x0, 0, -CELL, y1), dtype='u1'); f = a.ravel(); cut = np.flatnonzero(np.diff(f, prepend=255)); n = np.diff(np.append(cut, f.size)); out = bytearray()
    for v, k in zip(f[cut].tolist(), n.tolist()):
        while k: c = min(k, 65535); out += bytes((v, c & 255, c >> 8)); k -= c
    OUT.mkdir(parents=True, exist_ok=True); (OUT / f'{file}.bin.gz').write_bytes(gzip.compress(bytes(out), 9, mtime=0)); share = np.bincount(f, minlength=len(C) + 1) / max(1, (f > 0).sum())
    save(file, {'asOf': m.day, 'name': name, 'from': CREDIT, 'x0': float(x0), 'z0': float(-y1), 'cell': CELL, 'w': w, 'h': h, 'classes': [list(NAMES[t]) for _, t in C]}); print('  grid', w, h, (OUT / f'{file}.bin.gz').stat().st_size // 1024, 'KB', {t: round(float(share[i + 1] * 100), 1) for i, (_, t) in enumerate(C)})

if __name__ == '__main__':
    src, what = Path(sys.argv[1]), sys.argv[2]
    if what in ('schools', 'all'): schools(src)
    if what in ('survey', 'all'): survey(src)
    if what in ('zoning', 'all'): grid(src, 'zoning_4000.pdf', 'Zoning', 'zoning', 'Zoning')
    if what in ('landuse', 'all'): grid(src, 'landuse4000.pdf', 'Land Use', 'landuse', 'Land use')
