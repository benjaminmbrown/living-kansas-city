"""Bake cities/kansas-city/static/waters/: rivers, creeks and streams as lines the map draws as water, letters and lets people click.

    CITY=kansas-city <python with shapely> cities/kansas-city/bake/waters.py <layers.pkl from tools/bake/osm_extract.py> <day of the OpenStreetMap extract>

The map's tiles hold only water mapped as areas: big rivers, lakes and ponds. A creek is mapped as a line, so it comes from here.
  named.json    {"asOf", "waters": [[name, kind, miles, [[x, z], ...] for its lettering, url or null, [segment, ...]], ...]}
  <cx>_<cz>.json  [segment, ...]  streams without a name, by square of CELL metres
  meta.json     {"cell", "cells"}
A segment is [width, hidden, x, z, dx, dz, ...] in metres, z to the south. `hidden` is 1 where the tiles already hold the water; its width is then
the water's own, measured. Elsewhere the width is a guess from the kind of stream, for looks. Stretches in pipes and culverts are left out.
A name used by several creeks is one water per creek: pieces that come within JOIN metres of each other are the same one.
"""
import json, math, pickle, sys
from collections import defaultdict
from pathlib import Path
import shapely
from shapely.ops import linemerge
from shapely.strtree import STRtree

ROOT = Path(__file__).resolve().parents[3]; OUT = ROOT / 'cities/kansas-city/static/waters'
CELL, JOIN, TILE = 8000, 400, 1609.344
WIDE = {'river': 16, 'canal': 6, 'stream': 8, '': 4}
# a page to read about a name that raises questions
PAGES = {'Negro Creek': 'https://www.jocogov.org/sites/default/files/files/2021-10/cmo-report-on-the-history-of-negro-creek-johnson-county-kansas.pdf'}
src, day = sys.argv[1], sys.argv[2]
L = pickle.load(open(src, 'rb')); areas = [a for a in (g[0] for g in L['water']) if a.area > 200]; tree = STRtree(areas)
lines = [(g, w, n) for g, w, n, tunnel in L['waterway'] if g.length > 1]; open_ = [(g, w, n) for g, w, n, tunnel in L['waterway'] if not tunnel and g.length > 1]

def split(g):
    """The parts of a line over mapped water, with its width there, and the parts that are not."""
    near = [areas[i] for i in tree.query(g, 'intersects')]
    if not near: return [], parts(g)
    u = shapely.union_all(near); wet = [(p, u) for p in parts(g.intersection(u))]
    return wet, parts(g.difference(u))
def parts(g): return [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'LineString' and p.length > 3]
def merged(gs): return parts(linemerge(gs)) if len(gs) > 1 else parts(gs[0])
def row(g, w, hidden, tol):
    c = [(round(x), round(-y)) for x, y in g.simplify(tol).coords]; c = [p for i, p in enumerate(c) if not i or p != c[i - 1]]
    if len(c) < 2: return None
    out = [w, hidden, *c[0]]
    for a, b in zip(c, c[1:]): out += [b[0] - a[0], b[1] - a[1]]
    return out
def rows(gs, w, tol):
    out = []
    for g in merged(gs):
        wet, dry = split(g)
        for p, u in wet: d = sorted(u.boundary.distance(p.interpolate(f, True)) for f in (.1, .3, .5, .7, .9)); out.append(row(p, max(4, round(2 * d[2])), 1, tol))
        out += [row(p, w, 0, tol) for p in dry]
    return [r for r in out if r]

by = defaultdict(list)
for i, (g, w, n) in enumerate(lines):
    if n: by[n].append(i)
under = {id(g) for g, w, n, t in L['waterway'] if t}
waters = []
for n, idx in by.items():
    gs = [lines[i][0] for i in idx]; up = list(range(len(gs)))
    def root(i):
        while up[i] != i: i = up[i]
        return i
    t = STRtree(gs)
    for a, b in zip(*t.query(gs, 'dwithin', JOIN)): up[root(a)] = root(b)
    groups = defaultdict(list)
    for k in range(len(gs)): groups[root(k)].append(k)
    for ks in groups.values():
        kinds = [lines[idx[k]][1] for k in ks]; kind = max(set(kinds), key=lambda q: sum(gs[k].length for k in ks if lines[idx[k]][1] == q)); total = sum(gs[k].length for k in ks); dry = [gs[k] for k in ks if id(gs[k]) not in under]
        if not dry or total < 150: continue
        kind = 'river' if n.endswith('River') or kind == 'river' and not n.endswith(('Creek', 'Branch')) else kind
        seg = rows(dry, WIDE[kind], 3)
        # names along it: one about every 3 km, in the middle of a stretch
        spots = []
        for g in sorted(merged(dry), key=lambda q: -q.length):
            k = max(1, round(g.length / 3000))
            for j in range(k):
                p = g.interpolate((j + .5) / k, True)
                if all(math.hypot(p.x - x, -p.y - z) > 1800 for x, z in spots): spots.append([round(p.x), round(-p.y)])
        waters.append([n, kind, round(total / TILE, 1), spots, PAGES.get(n), seg])
waters.sort(key=lambda q: -q[2])
OUT.mkdir(parents=True, exist_ok=True); dump = lambda f, d: (OUT / f).write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
dump('named.json', {'asOf': day, 'waters': waters})
cells = defaultdict(list)
for g in merged([g for g, w, n in open_ if not n]):
    for r in rows([g], WIDE[''], 3): cells[f'{r[2] // CELL}_{r[3] // CELL}'].append(r)
for f in OUT.glob('*_*.json'): f.unlink()
for k, v in cells.items(): dump(f'{k}.json', v)
dump('meta.json', {'cell': CELL, 'cells': sorted(cells)})
size = lambda g: sum(f.stat().st_size for f in OUT.glob(g))
print(len(waters), 'named waters,', size('named.json'), 'bytes;', len(cells), 'cells,', size('*_*.json'), 'bytes'); [print(' ', w[0], w[1], w[2], 'mi', len(w[3]), 'labels', len(w[5]), 'segments, widest', max(s[0] for s in w[5])) for w in waters[:22]]
