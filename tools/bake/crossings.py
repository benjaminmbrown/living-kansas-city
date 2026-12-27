"""Where people cross streets on foot, and how each crossing is painted, for web/src/engine/crossings.ts.

    CITY=<id> python tools/bake/crossings.py region.osm.pbf

Reads the ways OpenStreetMap calls crossings and writes cities/<id>/static/crossings/<x>_<y>.json, one for each square of 8 km that has any: numbers in rows of five, both ends as
x and north in decimetres from the square's south-west corner, and the paint: 0 none, 1 marked in some way or as bars, 2 two lines, 3 both. A crossing by a border is in both squares.
Nothing is made up: a crossing of which the map does not say whether it is painted counts as not painted. Needs cargo in PATH, as osm_cut.py does.
"""
import collections, json, os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)

CELL, NEAR, LONGEST = 8000, 40, 80
def paint(t):
    m, c = t.get('crossing:markings', ''), t.get('crossing', '')
    if m in ('no', 'surface') or (c in ('unmarked', 'no') and m in ('', 'no')): return 0
    if m.startswith('ladder'): return 3
    if m.startswith(('lines', 'dashes', 'dots')): return 2
    return 1 if m or c in ('marked', 'zebra', 'uncontrolled') else 2 if c == 'traffic_signals' else 0
def is_crossing(t): return 'crossing' in (t.get('footway'), t.get('cycleway'), t.get('path'))
def rows(ways):
    """The squares and what is in them, from (x, north) of both ends and the paint."""
    out = collections.defaultdict(list)
    for (x0, n0), (x1, n1), p in ways:
        if not 2 < ((x1 - x0) ** 2 + (n1 - n0) ** 2) ** .5 < LONGEST: continue
        for i in {int((x + d) // CELL) for x in (x0, x1) for d in (-NEAR, NEAR)}:
            for j in {int((n + d) // CELL) for n in (n0, n1) for d in (-NEAR, NEAR)}: out[i, j] += [round((x0 - i * CELL) * 10), round((n0 - j * CELL) * 10), round((x1 - i * CELL) * 10), round((n1 - j * CELL) * 10), p]
    return out

if __name__ == '__main__':
    from geo import fwd
    from osm_cut import cut
    city = os.environ['CITY']; root = os.path.join(HERE, '..', '..', 'cities', city); b = json.load(open(f'{root}/city.json', encoding='utf8'))['bounds']
    _, ways, _ = cut(sys.argv[1:], (b['south'], b['west'], b['north'], b['east']), ['footway', 'cycleway', 'path']); got = []
    for _, at, t in ways.values():
        if is_crossing(t) and len(at) > 1: got.append((tuple(map(float, fwd(*at[0]))), tuple(map(float, fwd(*at[-1]))), paint(t)))
    out = f'{root}/static/crossings'; os.makedirs(out, exist_ok=True); size = 0
    for (i, j), r in rows(got).items():
        with open(f'{out}/{i}_{j}.json', 'w') as f: size += f.write(json.dumps(r, separators=(',', ':')))
    print(len(got), 'crossings', collections.Counter(p for *_, p in got), size, 'bytes')
