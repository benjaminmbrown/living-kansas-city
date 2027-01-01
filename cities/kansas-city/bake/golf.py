"""Bake cities/kansas-city/static/golf/: golf courses hole by hole, with greens, tees, fairways and cart paths.

    python3 cities/kansas-city/bake/golf.py ways.json 2026-12-20

ways.json is what ways.py pulls out of the OpenStreetMap extracts, and the date is the extracts'. Courses are the named ones of play/play.json.
  index.json  {"asOf", "courses": [{"id" (as in play.json), "name", "box": [south, west, north, east], "holes", "carts" (metres)}]}
  <id>.json   {"holes": [[number, loop, par, handicap, yards, line]], "greens": [line], "tees": [line], "fairways": [line], "carts": [line], "ponds": [ring]}
  edges.json  {"asOf", "districts": [{"id", "name", "sub", "rows", "rings": [line]}]}: the outline of every course that has one, as web/src/live/districts.ts reads it
golf_numbers.json numbers holes that OpenStreetMap has greens and tees for but no holes: [number, par, tee way, green way], worked out by fitting
the published scorecard (every tee's yards) and the walk from each green to the next tee to the mapped greens and tees, then checked by eye on a
plot. Holes that could be told apart only by guessing are left out. Such courses carry "fitted": true.
"ponds" are the waters among the holes, which the made-up players and carts go round; `golf.py ponds region.osm.pbf` puts them in again after a full run
(needs Rust, tools/bake/osm_cut.py). Left out are what is smaller than 150 square metres, and lakes and rivers of more than 20 hectares.
golf_former.json holds closed courses that are still shown; `golf.py former 2026-12-27` puts only those in again.
A line is [lat, lon, dlat, dlon, ...] in hundred-thousandths of a degree. A hole runs from tee to green. Par, handicap and yards are what
OpenStreetMap has, null where it has none. `loop` names the course a hole belongs to where a club has several. Standard library only.
"""
import json, math, re, sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent; OUT = ROOT / 'static' / 'golf'
NEAR = 450  # metres from a course's edge that a hole drawn outside it may start

def metres(a, b): return math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 86500)
def length(p): return sum(map(metres, p, p[1:]))
def thin(p, tol):
    if len(p) < 3: return p
    q = [((lo - p[0][1]) * 86500, (la - p[0][0]) * 111200) for la, lo in p]; bx, by = q[-1]; L = math.hypot(bx, by)
    d = [abs(x * by - y * bx) / L if L > 1e-6 else math.hypot(x, y) for x, y in q]; i = max(range(len(d)), key=d.__getitem__)
    return thin(p[:i + 1], tol)[:-1] + thin(p[i:], tol) if d[i] > tol else [p[0], p[-1]]
def pack(p, tol=1.0):
    c = [(round(a * 1e5), round(b * 1e5)) for a, b in thin(p, tol)]; out = [*c[0]]
    for a, b in zip(c, c[1:]): out += [b[0] - a[0], b[1] - a[1]]
    return out
def inside(p, edges):
    """Even-odd over every edge line, so the parts of a course drawn in several pieces need no joining."""
    n = 0
    for e in edges:
        for (a, b), (c, d) in zip(e, e[1:]):
            if (a > p[0]) != (c > p[0]) and p[1] < (d - b) * (p[0] - a) / (c - a) + b: n += 1
    return n % 2 == 1
def middle(p): return [sum(q[i] for q in p) / len(p) for i in (0, 1)]
def played(tee, green, fairways):
    """From tee to green by way of the fairways that lie between them, so that a hole that bends is drawn bent."""
    a, b = middle(tee), middle(green); line, L = [a, b], metres(a, b); mids = []
    for f in fairways:
        m = middle(f); near = min(metres(b, q) for q in f)
        if L > 230 and near < 90 and metres(a, m) + metres(m, b) < 1.22 * L and min(metres(a, m), metres(m, b)) > 60: mids.append((near, m))
    if mids:
        m = min(mids)[1]; off = length([a, m, b]) - L
        if off > 8: line = [a, m, b]
    return [[round(x, 6) for x in q] for q in line]
def yards(t):
    v = t.get('dist') or t.get('distance') or t.get('dist:white') or ''; m = re.fullmatch(r'(\d+)\s*(yds?|yards|y|m)?', v.strip())
    return None if not m else round(int(m[1]) * (1.0936 if m[2] == 'm' else 1))
def acres(l):
    """Acres of rings of [lat, lon]; one that lies in another is ground left out, as the houses in the middle of a course."""
    size = lambda e: abs(sum(a[1] * b[0] - b[1] * a[0] for a, b in zip(e, e[1:]))) / 2 * 111200 * 86500 / 4046.86
    return sum(-size(e) if any(e is not o and size(o) > size(e) and inside(e[0], [o]) for o in l) else size(e) for e in l)
def joined(l):
    """A course's edge as closed rings: a relation has it in pieces."""
    l = [list(e) for e in l if len(e) > 1]; out = []
    while l:
        r = l.pop(0)
        while r[0] != r[-1]:
            k = next((i for i, e in enumerate(l) if r[-1] in (e[0], e[-1])), None)
            if k is None: return None
            e = l.pop(k); r += e[1:] if e[0] == r[-1] else e[::-1][1:]
        out.append(r)
    return out
def whole(v, lo, hi): return int(v) if v and v.isdigit() and lo <= int(v) <= hi else None

def former(day):
    """Adds the courses of golf_former.json, which are closed: shown as they were, and always said to be closed. Outline and cart paths are OpenStreetMap's; greens and fairways are traced from public aerial pictures."""
    index, edges = (json.loads((OUT / f).read_text(encoding='utf8')) for f in ('index.json', 'edges.json'))
    for c in json.loads(Path(__file__).with_name('golf_former.json').read_text(encoding='utf8')):
        index['courses'] = [q for q in index['courses'] if q['id'] != c['id']]; edges['districts'] = [q for q in edges['districts'] if q['id'] != c['id']]
        pts = [q for n in ('greens', 'tees', 'fairways', 'carts') for l in c[n] for q in l]; carts = sum(length(l) for l in c['carts'])
        index['courses'].append({'id': c['id'], 'name': c['name'], 'box': [round(f(q[i] for q in pts), 5) for f in (min, max) for i in (0, 1)], 'holes': 0, 'carts': round(carts), 'status': c['status'], 'from': c['from']})
        edges['districts'].append({'id': c['id'], 'name': c['name'], 'sub': 'closed golf course', 'rows': [['Status', c['status']], ['At', c['at']], ['Cart paths', f'{carts / 1609.344:.1f} miles'], ['Land', f"About {round(acres(c['rings']) / 5) * 5} acres"], ['Shown', 'As it was, without hole numbers'], ['From', c['from']]], 'rings': [pack(r, 1.0) for r in c['rings']]})
        (OUT / f"{c['id']}.json").write_text(json.dumps({'holes': [], **{n: [pack(l, .5) for l in c[n]] for n in ('greens', 'tees', 'fairways', 'carts')}}, separators=(',', ':')), encoding='utf8'); print('closed:', c['name'], len(c['greens']), 'greens')
    for f, v in (('index.json', index), ('edges.json', edges)): (OUT / f).write_text(json.dumps(v, ensure_ascii=False, separators=(',', ':')), encoding='utf8')

def ponds(pbf):
    """Adds the waters within 60 metres of a hole to the file of every open course."""
    sys.path.insert(0, str(ROOT.parents[1] / 'tools' / 'bake')); from osm_cut import cut
    courses = [c for c in json.loads((OUT / 'index.json').read_text(encoding='utf8'))['courses'] if not c.get('status')]; b = [c['box'] for c in courses]
    _, ways, rels = cut([pbf], (*(min(q[i] for q in b) - .01 for i in (0, 1)), *(max(q[i] for q in b) + .01 for i in (2, 3))), ['natural=water', 'r/natural=water'])
    line = lambda w: [(la, lo) for lo, la in ways[w][1]]; rings = [line(w) for w, v in ways.items() if v[2].get('natural') == 'water']
    for members, _ in rels.values(): rings += joined([line(w) for w, role in members if role == 'outer' and w in ways]) or []
    rings = [(r, [f(q[i] for q in r) for f in (min, max) for i in (0, 1)]) for r in rings if len(r) > 3 and r[0] == r[-1] and 150 < acres([r]) * 4046.86 < 200000]; total = 0
    for c in courses:
        d = json.loads((OUT / f"{c['id']}.json").read_text(encoding='utf8')); got = {}
        for h in d['holes']:
            la, lo = h[5][0], h[5][1]; q = [(la, lo)]
            for i in range(2, len(h[5]), 2): la += h[5][i]; lo += h[5][i + 1]; q.append((la, lo))
            q = [(a / 1e5, b / 1e5) for a, b in q]; e = [f(p[i] for p in q) for f in (min, max) for i in (0, 1)]
            for r, x in rings:
                if x[0] < e[2] + 60 / 111200 and x[2] > e[0] - 60 / 111200 and x[1] < e[3] + 60 / 86500 and x[3] > e[1] - 60 / 86500: got[tuple(r[0]), len(r)] = r
        d['ponds'] = [pack(thin(r[:len(r) // 2 + 1], 1.5)[:-1] + thin(r[len(r) // 2:], 1.5), 0) for _, r in sorted(got.items())]; total += len(got); (OUT / f"{c['id']}.json").write_text(json.dumps(d, separators=(',', ':')), encoding='utf8')
    print(total, 'waters at', len(courses), 'courses')

def main():
    if sys.argv[1] == 'ponds': return ponds(sys.argv[2])
    if sys.argv[1] == 'former': return former(sys.argv[2])
    ways = json.load(open(sys.argv[1])); day = sys.argv[2]
    named = {p['id'][:-5]: p for p in json.load(open(ROOT / 'play' / 'play.json'))['places'] if p['type'] == 'Golf course'}; land = {}; holed = {}; numbers = json.load(open(Path(__file__).with_name('golf_numbers.json'))); byid = {w['id']: w for w in ways if 'p' in w}
    club = {n: k for k, p in named.items() for n in ('Bluffs', 'National') if n in p['name'] and not (n == 'National' and ('Bluffs' in p['name'] or 'Creek' in p['name']))}  # two courses that wind through each other: the name on the hole decides
    for w in ways:
        k = w['id'] if isinstance(w['id'], str) else f"w{w['id']}"
        if w['tags'].get('leisure') == 'golf_course' and (k in named or w['tags'].get('disused') == 'yes' or 'closed' in w['tags'].get('name', '').lower()): land[k] = w.get('outer') or [w['p']]; holed[k] = w.get('inner') or []  # a closed course keeps its ground, so that a neighbour does not get its greens
    for k, p in named.items():
        if k not in land: print('no outline, matched by nearness:', p['name']); land[k] = [[[p['lat'], p['lon']]] * 2]
    box = {k: [f(q[i] for e in l for q in e) for f in (min, max) for i in (0, 1)] for k, l in land.items()}
    def course(p):
        got = [k for k, l in land.items() if box[k][0] <= p[0] <= box[k][2] and box[k][1] <= p[1] <= box[k][3] and inside(p, l)]
        if got: return min(got, key=lambda k: (box[k][2] - box[k][0]) * (box[k][3] - box[k][1]))
        d, k = min((min(metres(p, q) for e in l for q in e), k) for k, l in land.items()); return k if d < (900 if len(land[k][0]) == 2 else NEAR) else None
    kinds = {'hole': 'holes', 'green': 'greens', 'tee': 'tees', 'fairway': 'fairways', 'cartpath': 'carts'}; by = defaultdict(lambda: defaultdict(list)); lost = Counter(); where = {}
    for w in ways:
        t = w['tags']; kind = kinds.get(t.get('golf')) or ('carts' if t.get('golf') == 'path' or t.get('golf_cart') in ('yes', 'designated') and t.get('highway') in ('path', 'service', 'track', 'footway', 'cycleway') else None)
        if not kind or 'p' not in w or len(w['p']) < 2: continue
        if kind == 'holes' and length(w['p']) < 40: continue
        k = club.get(t.get('name', '').split(' ')[0]) or course(w['p'][len(w['p']) // 2])
        if k not in named: lost[(k, kind)] += 1; where[k] = w['p'][0]; continue
        by[k][kind].append(w)
    for (k, kind), n in lost.items(): print(f'left out: {n} {kind} at {k or "no course"} near {where[k]}')
    OUT.mkdir(parents=True, exist_ok=True); [f.unlink() for f in OUT.glob('*.json')]; index = []; edges = []
    for k, p in sorted(named.items(), key=lambda x: x[1]['name']):
        c = by.get(k, {}); holes = []
        away = lambda p, kind: min((metres(p, q) for g in c.get(kind, []) for q in g['p']), default=None)
        for w in c.get('holes', []):
            a, b = w['p'][0], w['p'][-1]; ga, gb, ta, tb = away(a, 'greens'), away(b, 'greens'), away(a, 'tees'), away(b, 'tees')
            if None not in (ga, gb, ta, tb) and ga < 25 and tb < 25 and gb > 60 and ta > 60: print('  drawn from green to tee, turned round:', w['tags'].get('ref')); w['p'] = w['p'][::-1]
            elif gb is not None and gb > 60: print('  ends', round(gb), 'm from any mapped green:', w['tags'].get('ref'))
            t = w['tags']; m = re.fullmatch(r'(\D+?)\s+\d+', t.get('name', '')); loop = m[1] if m and m[1].lower() != 'hole' else None
            par = whole(t.get('par'), 3, 6); loop = None if loop in club else loop
            holes.append([whole(t.get('ref'), 1, 36), loop, par, whole(t.get('handicap'), 1, 18) if par or 'par' not in t else None, yards(t), pack(w['p'], 0.5)])
        fitted = p['id'] in numbers and not holes
        if fitted: holes = [[n, None, par, None, None, pack(played(byid[t]['p'], byid[g]['p'], [w['p'] for w in c.get('fairways', []) if min(c['greens'], key=lambda v: min(metres(middle(v['p']), q) for q in w['p']))['id'] == g]), 0.5)] for n, par, t, g in numbers[p['id']]['holes']]
        have = [h[0] for h in holes]; gap = [n for n in range(1, len(holes) + 1) if n not in have]
        if have.count(None) == 1 and len(holes) in (9, 18) and len(gap) == 1: print('  the one without a number must be', gap[0]); holes[have.index(None)][0] = gap[0]
        if len(holes) == 27 and not any(h[1] for h in holes):  # a second nine under the same numbers: the one without handicaps
            for h in holes: h[1] = None if h[3] else 'Separate nine'
        twice = [r for r, n in Counter((h[1], h[0]) for h in holes).items() if n > 1 or r[1] is None]
        print(f"{p['name']}: {len(holes)} holes, par {sum(h[2] is not None for h in holes)}, handicap {sum(h[3] is not None for h in holes)}, yards {sum(h[4] is not None for h in holes)}, {len(c.get('greens', []))} greens, {round(sum(length(w['p']) for w in c.get('carts', [])) / 1609, 1)} miles of cart path", f'TWICE OR UNNUMBERED {sorted(twice, key=str)}' if twice else '')
        rings = joined(land[k]) if len(land[k][0]) > 2 or len(land[k]) > 1 else None
        if rings: rings += joined(holed.get(k) or []) or []
        if rings: short = re.sub(r' golf course$', '', p['name']); miles = sum(length(w['p']) for w in c.get('carts', [])) / 1609.344; edges.append({'id': p['id'], 'name': short, 'sub': 'golf course', 'rows': [*([['Holes on the map', str(len(holes))]] if holes else []), *([['Cart paths', f'{miles:.1f} miles']] if miles > .05 else []), ['Land', f'About {round(acres(rings) / 5) * 5} acres'], ['From', 'OpenStreetMap']], 'rings': [pack(r, 2.0) for r in rings]})
        else: print('  no closed outline:', p['name'])
        if not any(c.values()): continue
        pts = [q for l in c.values() for w in l for q in w['p']]
        index.append({'id': p['id'], 'name': re.sub(r' golf course$', '', p['name']), 'box': [round(f(q[i] for q in pts), 5) for f in (min, max) for i in (0, 1)], 'holes': len(holes), **({'fitted': True} if fitted else {}), 'carts': round(sum(length(w['p']) for w in c.get('carts', [])))})
        holes.sort(key=lambda h: (h[1] or '', h[0] or 99)); d = {'holes': holes, **{n: [pack(w['p'], 1.0) for w in c.get(n, [])] for n in ('greens', 'tees', 'fairways', 'carts')}}
        (OUT / f"{p['id']}.json").write_text(json.dumps(d, separators=(',', ':')), encoding='utf8')
    (OUT / 'index.json').write_text(json.dumps({'asOf': day, 'courses': index}, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    (OUT / 'edges.json').write_text(json.dumps({'asOf': day, 'districts': edges}, ensure_ascii=False, separators=(',', ':')), encoding='utf8')
    former(day)
    print(len(edges), 'outlines'); print(len(index), 'courses,', sum(c['holes'] for c in index), 'holes,', sum(f.stat().st_size for f in OUT.glob('*.json')), 'bytes')

if __name__ == '__main__': main()
