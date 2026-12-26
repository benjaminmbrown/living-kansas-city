"""Overhead power lines with their towers and poles, from OpenStreetMap.

    CITY=<id> PYTHONPATH=tools/bake python tools/bake/power.py OUT.json area.osm.pbf [another.osm.pbf ...] [--heights DIR]

Needs numpy, pyproj and Rust (see osm_cut.py). Data (c) OpenStreetMap contributors, ODbL 1.0. Only what is mapped as overhead is drawn: cables under the
ground are left out, as is what is inside a substation. Many cities have few of their neighborhood lines mapped, and none are made up.

--heights is a folder of 1 m maps of height above the ground, one for each square kilometre, as cities/kansas-city/bake/trees.py keeps from the USGS laser
survey (public domain). A support that stands clear of trees gets its height from there, unless that is far from its neighbours'; the others get the middle
of their line's, or what is usual for the voltage, and say so. What a support looks like is worked out from the voltage, the number of wires and the height.

OUT: `asOf` the newest edit read; `ops` who runs the lines; `s` the supports, five numbers each: metres east, metres south, height in decimetres, form, and
1 height measured + 2 standing place mapped + 4 already drawn as one of the city's towers; `lines` [voltage in kV or 0, circuits, operator's place in `ops` or -1,
1 for a small line, its supports in order]. Forms: 0 wood pole with a crossarm, 1 single pole with short arms, 2 two poles and a beam, 3 tall with three pairs
of arms, 4 a gantry where a line enters a substation."""
import collections, json, math, os, pathlib, sys
import numpy as np
import geo
from osm_cut import cut, day
CROSS, SINGLE, FRAME, TALL, GANTRY = range(5)
TOWN = f"cities/{os.environ['CITY']}"
#        usual height, least, most, in metres, by voltage from this many kV up
USUAL = [(300, 27, 17, 62), (100, 22, 12, 62), (50, 18, 10, 40), (0, 11.5, 7, 20)]
usual = lambda kv: next(u[1:] for u in USUAL if kv >= u[0])

def volts(t):
    """The highest of the voltages on the supports, in kV; 0 when none is given, or 0, which only says that a wire is dead."""
    return max([round(float(v) / 1000, 1) for v in t.get('voltage', '').replace(',', ';').split(';') if v.strip().replace('.', '', 1).isdigit()] or [0])
def count(t, kv):
    """How many circuits: as given, or from the wires, three to each."""
    for k, by in ('circuits', 1), ('cables', 3):
        if t.get(k, '').isdigit(): return max(1, min(4, int(t[k]) // by))
    return max(1, min(4, len([v for v in t.get('voltage', '').split(';') if v.strip() not in ('', '0')])))
def overhead(t):
    return t.get('power') in ('line', 'minor_line') and t.get('location') not in ('underground', 'underwater', 'indoor') and t.get('tunnel', 'no') == 'no' and t.get('line') not in ('busbar', 'bay', 'internal', 'substation')
def form(kv, circuits, h, tags, small):
    d = tags.get('design', '')
    if d in ('h-frame', 'portal', 'guyed_h-frame'): return FRAME
    if tags.get('power', '').startswith('portal'): return GANTRY
    if d in ('three-level', 'barrel', 'donau') or (circuits > 1 and kv >= 50): return TALL
    if d == 'monopolar' or tags.get('structure') == 'tubular': return SINGLE
    if small or kv < 50: return CROSS
    if kv >= 300: return FRAME
    return FRAME if tags.get('power') == 'tower' and h <= 27 else SINGLE

def lines(nodes, ways, box):
    """The ways as chains of supports, and ways that go on into one another joined. -> chains [(kv, circuits, operator, small, [node, ...])], places"""
    at = {}; W = []
    for i, (ids, pts, t) in sorted(ways.items()):
        if not overhead(t): continue
        for n, p in zip(ids, pts):
            if n not in at: e, k = geo.fwd(*p); at[n] = (float(e), -float(k), p[0], p[1])
        kv = volts(t); W.append([(kv, count(t, kv), t.get('operator', '').strip(), t['power'] == 'minor_line'), list(ids)])
    inside = lambda n: box['west'] <= at[n][2] <= box['east'] and box['south'] <= at[n][3] <= box['north']
    kind = lambda n: nodes[n][2].get('power') if n in nodes else None
    use = collections.Counter(n for _, l in W for n in set(l)); out = []
    for own, l in W:
        # a corner of the drawing that is nothing on the ground: no tag, no other line, and the wire goes straight on
        keep = [l[0]]
        for a, b, c in zip(l, l[1:], l[2:]):
            if kind(b) is None and use[b] == 1:
                u, v, w = at[keep[-1]], at[b], at[c]; one = math.atan2(v[0] - u[0], v[1] - u[1]); two = math.atan2(w[0] - v[0], w[1] - v[1])
                if abs((two - one + math.pi) % (2 * math.pi) - math.pi) < .035 and math.dist(u[:2], w[:2]) < (120 if own[3] else 380): continue
            keep.append(b)
        keep.append(l[-1]); run = []
        for n in keep:   # cut at the edge of the map, one support past it
            if inside(n): run.append(n)
            elif len(run) > 1: out.append((own, run)); run = []
            else: run = []
        if len(run) > 1: out.append((own, run))
    ends = collections.defaultdict(list)
    for i, (own, l) in enumerate(out):
        for n in {l[0], l[-1]}: ends[n].append(i)
    alias = list(range(len(out))); chains = {i: (own, list(l)) for i, (own, l) in enumerate(out)}
    def root(i):
        while alias[i] != i: i = alias[i]
        return i
    for n, two in sorted(ends.items()):
        if len(two) != 2: continue
        a, b = root(two[0]), root(two[1])
        if a == b or chains[a][0] != chains[b][0]: continue
        p, q = chains[a][1], chains[b][1]
        if p[0] == n: p = p[::-1]
        if q[-1] == n: q = q[::-1]
        if p[-1] != n or q[0] != n: continue
        chains[a] = (chains[a][0], p + q[1:]); alias[b] = a; del chains[b]
    return [(*own, l) for own, l in chains.values()], at, kind

def survey(folder, places):
    """The top of what stands at each place, in metres above the ground, where nothing else as tall is around it; None elsewhere."""
    yy, xx = np.mgrid[-14:15, -14:15]; far = np.hypot(xx, yy); core, ring = far <= 4.5, (far >= 9) & (far <= 14); got = {}; squares = collections.defaultdict(list)
    for n, (e, s, *_) in places.items(): squares[math.floor(e / 1000), math.floor(-s / 1000)].append((n, e, -s))
    for (tx, ty), l in squares.items():
        f = pathlib.Path(folder) / f'{tx}_{ty}.npz'
        if not f.exists(): continue
        h = np.load(f)['h'].astype('f4') / 4; w = h.shape[0]; pad = (w - 1000) // 2
        for n, e, k in l:
            i, j = w - 1 - int(k - ty * 1000 + pad), int(e - tx * 1000 + pad)
            if not (14 <= i < w - 14 and 14 <= j < w - 14): continue
            q = h[i - 14:i + 15, j - 14:j + 15]
            if np.percentile(q[ring], 60) < 2: got[n] = float(q[core].max())
    return got

def make(nodes, ways, box, seen=None, drawn=()):
    chains, at, kind = lines(nodes, ways, box); used = sorted({n for c in chains for n in c[4]}); seen = seen or {}; tally = collections.Counter()
    best = {}  # the highest voltage a support carries says what it is
    for c in chains:
        for n in c[4]: best[n] = max(best.get(n, (0, 0, True)), (c[0], c[1], not c[3]))
    small = {n: not b[2] for n, b in best.items()}; H = {}
    for c in chains:
        l = c[4]; ok = {}
        for n in l:
            u, lo, hi = usual(best[n][0])
            if n in seen and lo <= seen[n] <= hi: ok[n] = seen[n]
        run = [ok.get(n) for n in l]
        for i, n in enumerate(l):
            near = sorted(v for v in run[max(0, i - 6):i + 7] if v); mid = near[len(near) // 2] if len(near) > 2 else None
            v = (ok[n], 1) if n in ok and (mid is None or .7 * mid <= ok[n] <= 1.9 * mid) else (mid or usual(best[n][0])[0], 0)
            if n not in H or v[1] > H[n][1]: H[n] = v
    place = {n: i for i, n in enumerate(used)}; S = []
    for n in used:
        e, s = at[n][:2]; h, measured = H[n]; kv, circuits, _ = best[n]; tag = nodes[n][2] if n in nodes else {}; mapped = str(tag.get('power', '')).split(';')[0] in ('tower', 'pole', 'portal')
        f = form(kv, circuits, h, tag, small[n]); there = next((t for t in drawn if math.hypot(t[0] - e, t[1] - s) < 40), None)
        if f == GANTRY: h, measured = min(h, 16), 0
        if there: h, measured, f = there[2], 1, TALL
        S += [round(e, 1), round(s, 1), round(h * 10), f, measured + 2 * mapped + 4 * bool(there)]; tally[f'form {f}'] += 1; tally['height measured'] += measured; tally['place mapped'] += mapped; tally['drawn as a tower'] += bool(there)
    ops = [o for o, _ in collections.Counter(c[2] for c in chains if c[2]).most_common()]; L = [[c[0], c[1], ops.index(c[2]) if c[2] else -1, int(c[3]), [place[n] for n in c[4]]] for c in sorted(chains, key=lambda c: (-c[0], c[4][0]))]
    far = [math.dist(at[a][:2], at[b][:2]) for c in chains for a, b in zip(c[4], c[4][1:])]; tally.update(supports=len(used), lines=len(L), km=round(sum(far) / 1000)); tally['spans over 700 m'] = sum(d > 700 for d in far)
    return dict(ops=ops, s=S, lines=L), tally

if __name__ == '__main__':
    a = sys.argv[1:]; folder = a.pop(a.index('--heights') + 1) if '--heights' in a else None; a = [x for x in a if x != '--heights']; city = json.load(open(f'{TOWN}/city.json', encoding='utf8')); B = city['bounds']
    nodes, ways, _ = cut(a[1:], (B['south'], B['west'], B['north'], B['east']), ['power', 'design', 'structure', 'voltage', 'circuits', 'cables', 'operator', 'location', 'tunnel', 'line', '@'])
    ways = {i: w for i, w in ways.items() if 'power' in w[2]}; drawn = []
    if city.get('moreTowers'):
        for t in json.load(open(f"{TOWN}/static{city['moreTowers']}", encoding='utf8'))['towers']:
            if t.get('arms'): e, k = geo.fwd(t['lon'], t['lat']); drawn.append((float(e), -float(k), t['height']))
    seen = None
    if folder:
        _, at, _ = lines(nodes, ways, B); seen = survey(folder, at)
    d, tally = make(nodes, ways, B, seen, drawn); stamps = [int(w[2]['@']) for w in ways.values() if str(w[2].get('@', '')).isdigit()]
    out = dict(asOf=day(max(stamps)) if stamps else None, **d); json.dump(out, open(a[0], 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
    print(dict(tally), out['asOf'], os.path.getsize(a[0]) // 1024, 'KB')
