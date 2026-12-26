"""Train tracks as lines to show, highlight and click, from OpenStreetMap.

    CITY=<id> PYTHONPATH=tools/bake python tools/bake/rails.py OUT.json area.osm.pbf [another.osm.pbf ...] [--same SHORT=Full name ...]

Needs Rust (see osm_cut.py). Data (c) OpenStreetMap contributors, ODbL 1.0. Tracks in use, streetcars included; what is abandoned, disused, planned or a
ride in a park is left out. --same gives the full name of a railroad that some tracks have by its short one. Pieces that follow each other and are alike in every way are joined, and lines are simplified to 1.5 m.

OUT: `asOf` the newest edit read; `ops` who runs them; `names`; `lines` [kind, place in `names` or -1, place in `ops` or -1, highest speed in miles an hour
or 0, line]. Kinds: 0 main line, 1 branch line, 2 siding, spur or yard, 3 streetcar or light rail. A line is [lat, lon, dlat, dlon, ...] in
hundred-thousandths of a degree."""
import collections, json, math, os, pathlib, re, sys
from osm_cut import cut, day

MAIN, BRANCH, YARD, STREET = range(4)
SAME = {'BNSF': 'BNSF Railway', 'Union Pacific': 'Union Pacific Railroad'}


def kind(t):
    if t['railway'] in ('tram', 'light_rail', 'subway'): return STREET
    if t.get('service') or t.get('usage') == 'industrial': return YARD
    return BRANCH if t.get('usage') == 'branch' else MAIN


def mph(t):
    m = re.match(r'(\d+)\s*(mph)?', t.get('maxspeed', '')); return 0 if not m else int(m[1]) if m[2] else round(int(m[1]) / 1.609)


def join(ways):
    """Lines of (node, lon, lat), each run of them with one way in and one way out made into one."""
    ends = collections.defaultdict(list); left = dict(enumerate(ways)); out = []
    for i, w in left.items(): ends[w[0][0]].append(i); ends[w[-1][0]].append(i)
    while left:
        i, w = left.popitem()
        for _ in range(2):
            while True:
                n = w[-1][0]; nxt = [j for j in ends[n] if j in left]
                if len(ends[n]) != 2 or len(nxt) != 1: break
                v = left.pop(nxt[0]); w = w + (v if v[0][0] == n else v[::-1])[1:]
            w = w[::-1]
        out.append(w)
    return out


def thin(p, tol):
    keep = {0, len(p) - 1}; todo = [(0, len(p) - 1)]; k = math.cos(math.radians(p[0][1])) * 111320
    while todo:
        a, b = todo.pop(); ax, ay = p[a]; dx, dy = (p[b][0] - ax) * k, (p[b][1] - ay) * 111000; L = math.hypot(dx, dy); far, at = tol, None
        for i in range(a + 1, b):
            x, y = (p[i][0] - ax) * k, (p[i][1] - ay) * 111000; d = abs(x * dy - y * dx) / L if L > 1e-6 else math.hypot(x, y)
            if d > far: far, at = d, i
        if at: keep.add(at); todo += [(a, at), (at, b)]
    return [p[i] for i in sorted(keep)]


def pack(p):
    c = [(round(y * 1e5), round(x * 1e5)) for x, y in p]; out = [*c[0]]
    for a, b in zip(c, c[1:]): out += [b[0] - a[0], b[1] - a[1]]
    return out


def main():
    args = sys.argv[1:]; at = args.index('--same') if '--same' in args else len(args); same = SAME | dict(s.split('=', 1) for s in args[at + 1:]); out, *files = args[:at]; b = json.loads(pathlib.Path(f"cities/{os.environ['CITY']}/city.json").read_text(encoding='utf-8'))['bounds']
    keys = ['railway=rail', 'railway=tram', 'railway=light_rail', 'railway=subway', 'railway=narrow_gauge']
    ways = cut(files, tuple(b[k] for k in ('south', 'west', 'north', 'east')), [*keys, '@'])[1]; alike = collections.defaultdict(list); newest = 0
    for ids, line, t in ways.values():
        if t.get('railway') not in {k.split('=')[1] for k in keys} or (t['railway'] == 'narrow_gauge' and t.get('usage') == 'tourism') or len(line) < 2: continue
        newest = max(newest, int(t.get('@', 0))); op = t.get('operator') or t.get('owner') or ''; alike[kind(t), t.get('name', ''), same.get(op, op), mph(t)].append([(n, x, y) for n, (x, y) in zip(ids, line)])
    names, ops, lines, miles = [], [], [], collections.Counter()
    place = lambda l, v: -1 if not v else l.index(v) if v in l else (l.append(v), len(l) - 1)[1]
    for (k, name, op, v), l in sorted(alike.items(), key=lambda x: (-x[0][0], x[0][1:])):  # yards first, main lines over them
        for w in join(l):
            p = [q[1:] for q in w]; miles[k] += sum(math.hypot((c - a) * 86500, (d - e) * 111000) for (a, e), (c, d) in zip(p, p[1:])) / 1609; lines.append([k, place(names, name), place(ops, op), v, pack(thin(p, 1.5))])
    lines.sort(key=lambda l: (l[0] != YARD, l[0])); path = pathlib.Path(out); path.parent.mkdir(exist_ok=True)
    path.write_text(json.dumps({'asOf': day(newest), 'ops': ops, 'names': names, 'lines': lines}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(len(lines), 'lines from', sum(map(len, alike.values())), 'ways;', {k: round(v) for k, v in miles.items()}, 'miles;', path.stat().st_size // 1024, 'KB; newest', day(newest))


if __name__ == '__main__': main()
