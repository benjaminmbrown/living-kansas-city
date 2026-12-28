"""Numbered highways as lines to show, highlight and click, from OpenStreetMap.

    CITY=<id> PYTHONPATH=tools/bake python tools/bake/routes.py OUT.json area.osm.pbf [another.osm.pbf ...] --state KS=Kansas:K,KS MO=Missouri:MO

Needs Rust (see osm_cut.py). Data (c) OpenStreetMap contributors, ODbL 1.0. A road counts by the number on its signs (`ref`), so Interstates, US highways and
the numbered highways of each --state (its short name, its full name, and what its numbers begin with in the map). County roads, lettered roads, ramps and former routes are
left out. A stretch that is several highways at once has them all. Pieces that follow each other and are alike are joined, and lines are simplified to 3 m.

OUT: `asOf` the newest edit read; `states` the full names by the short ones; `roads` [system, number, what follows it ("Business", "Alternate" ...) or "", miles on the map]; `lines` [[places in
`roads`], line]. System is I, US or a state's short name. A line is [lat, lon, dlat, dlon, ...] in hundred-thousandths of a degree. The miles count a
divided highway once, not each side."""
import collections, json, math, os, pathlib, re, sys
from osm_cut import cut, day
from rails import join, pack, thin

ROADS = ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified', 'residential']
MORE = {'BUS': 'Business', 'BUSINESS': 'Business', 'ALT': 'Alternate', 'ALTERNATE': 'Alternate', 'EXPR': 'Express', 'EXPRESS': 'Express', 'SPUR': 'Spur', 'LOOP': 'Loop', 'BYP': 'Bypass', 'BYPASS': 'Bypass', 'TRUCK': 'Truck'}


def read(ref, states):
    """The highways in a `ref`, as (system, number, what follows it), the most important first."""
    begins = {'I': 'I', 'US': 'US', **{b.upper(): s for s, l in states.items() for b in l}}; out = []
    for r in ref.split(';'):
        m = re.fullmatch(r'([A-Z]+)[ -]*(\d{1,3})(?: ?([A-Z]+))?', r.strip().upper())
        if not m or m[1] not in begins or (m[3] and m[3] not in MORE): continue
        v = (begins[m[1]], int(m[2]), MORE[m[3]] if m[3] else '')
        if v not in out: out.append(v)
    return sorted(out, key=lambda v: (0 if v[0] == 'I' else 1 if v[0] == 'US' else 2, v[2] != '', v[1]))


def main():
    args = sys.argv[1:]; at = args.index('--state') if '--state' in args else len(args); full = {k: v.split(':') for k, v in (s.split('=', 1) for s in args[at + 1:])}; states = {k: v[1].split(',') for k, v in full.items()}; out, *files = args[:at]
    b = json.loads(pathlib.Path(f"cities/{os.environ['CITY']}/city.json").read_text(encoding='utf-8'))['bounds']; alike = collections.defaultdict(list); miles = collections.Counter(); newest = 0; left = collections.Counter()
    for ids, line, t in cut(files, tuple(b[k] for k in ('south', 'west', 'north', 'east')), [*('highway=' + r for r in ROADS), '@'])[1].values():
        if t.get('highway') not in ROADS or not t.get('ref') or len(line) < 2: continue
        roads = tuple(read(t['ref'], states))
        if not roads: left[t['ref']] += 1; continue
        newest = max(newest, int(t.get('@', 0))); one = t.get('oneway') in ('yes', '-1', '1') or t['highway'] == 'motorway'; alike[roads].append([(n, x, y) for n, (x, y) in zip(ids, line)])
        long = sum(math.hypot((c - a) * math.cos(math.radians(e)) * 111320, (d - e) * 111000) for (a, e), (c, d) in zip(line, line[1:])) / 1609.344
        for r in roads: miles[r] += long / (2 if one else 1)
    names = sorted(miles, key=lambda v: (0 if v[0] == 'I' else 1 if v[0] == 'US' else 2, v)); place = {v: i for i, v in enumerate(names)}
    lines = [[[place[r] for r in roads], pack(thin([q[1:] for q in w], 3))] for roads, l in sorted(alike.items(), key=lambda x: -place[x[0][0]]) for w in join(l)]
    path = pathlib.Path(out); path.parent.mkdir(exist_ok=True); path.write_text(json.dumps({'asOf': day(newest), 'states': {k: v[0] for k, v in full.items()}, 'roads': [[*v, round(miles[v], 1)] for v in names], 'lines': lines}, separators=(',', ':')), encoding='utf-8')
    print(len(names), 'highways,', len(lines), 'lines;', path.stat().st_size // 1024, 'KB; newest', day(newest)); print(', '.join(f"{' '.join(map(str, v)).strip()} {miles[v]:.1f}" for v in names)); print('left out:', ', '.join(f'{k} ({n})' for k, n in left.most_common(40)))


if __name__ == '__main__': main()
