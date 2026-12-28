"""Railroad crossings: where the signs, lights and gates stand on each side, and when the made-up trains come, for "railCrossings" of city.json (web/src/live/crossbucks.ts).

    CITY=<id> python tools/bake/railroad.py area.osm.pbf TRAINS.json OUT.json

Where a road crosses a track on the level is OpenStreetMap's, and so is what stands there, where someone mapped it (crossing:barrier, crossing:light, crossing:saltire). Elsewhere it is assumed from the road and the track: gates on a public
road over a line that trains of TRAINS.json use, lights on a larger road over another track, only the crossed boards elsewhere, and nothing on the roads of a rail yard. Tracks next to each other are one crossing.
OUT.json: {"asOf", "places": [[what: 0 boards, 1 lights, 2 gates, 1 if that is assumed, [[x, z, the way one drives there, length of the gate], ..], [[line, seconds until the front of a train is there], ..]], ..]}, lengths in tenths
of a metre, z to the south, degrees from north. Run it again after TRAINS.json changes (cities/kansas-city/bake/trains.py). Needs cargo in PATH, as osm_cut.py does."""
import collections, json, math, os, sys
import numpy as np, shapely

from furniture import HALF
from horns import along

BOARDS, LIGHTS, GATES = range(3)
ROADS = {'motorway': 5, 'trunk': 5, 'primary': 4, 'secondary': 4, 'tertiary': 3, 'unclassified': 2, 'residential': 2, 'living_street': 2, 'service': 1, 'track': 0}; TRACKS = ('rail', 'narrow_gauge', 'preserved')
CLEAR = 4.7 # metres from the middle of the first track to the signs
TOGETHER = 32 # metres between tracks that are one crossing

def rank(t): return ROADS.get(t.get('highway', '').replace('_link', ''), -1)

def what(tags, road, rail, used):
    """What stands at a crossing with the tags of its points, and whether that is assumed; None for nothing."""
    g, l, s = ({t[k] for t in tags if k in t} for k in ('crossing:barrier', 'crossing:light', 'crossing:saltire')); shut = g - {'no'}
    if shut: return GATES, 0
    if 'yes' in l: return LIGHTS, 0
    if 'no' in l or g: return BOARDS, int('yes' not in s) # no gates is mapped, the boards are not
    r = rank(road)
    if r < 0 or (rail.get('service') == 'yard' and r < 2): return None
    return (GATES if used and r >= 2 else LIGHTS if r >= 3 else BOARDS), 1

def width(t):
    n = t.get('lanes', ''); return int(n) * 3.3 + 1 if n.isdigit() else 2 * HALF.get(t.get('highway', '').replace('_link', ''), 2.2)

def sides(at, d, over, road):
    """Where the signs stand: [(x, n, way as (east, north), length of the gate)], for the points `at` where tracks cross a road that runs along `d`; `over` is how squarely they do."""
    one = road.get('oneway'); one = one in ('yes', '1', 'true', '-1') and one; w = width(road); out = []
    for s in (1, -1):
        if one and s != (-1 if one == '-1' else 1): continue
        h = d * s; right = np.array([h[1], -h[0]]); first = min(at, key=lambda p: p @ h); p = first - h * min(13., CLEAR / over + w / 2 * math.sqrt(1 - over * over) / over * .5) + right * (w / 2 + 1.1); out.append((*map(float, p), tuple(map(float, h)), w + .6 if one else w / 2 + .9))
    return out

def main():
    import geo
    from osm_cut import cut, day
    pbf, trains, out = sys.argv[1:]; nodes, ways, _ = cut([pbf], (geo.S, geo.W, geo.N, geo.E), ['railway', 'highway', '@']); T = json.load(open(trains)); on = collections.defaultdict(list); X = {k: q for k, q in nodes.items() if q[2].get('railway') == 'level_crossing'}
    for ids, p, t in ways.values():
        if not (rank(t) >= 0 or t.get('railway') in TRACKS): continue
        for i, k in enumerate(ids):
            if k in X:
                a, b = (np.array(geo.fwd(*p[j][:2]), float) for j in (max(0, i - 1), min(len(p) - 1, i + 1))); v = b - a
                if np.hypot(*v) > .1: on[k].append((v / np.hypot(*v), t))
    left, P = collections.Counter(), []
    for k, (lo, la, t) in sorted(X.items()):
        road = max((q for q in on[k] if 'highway' in q[1]), key=lambda q: rank(q[1]), default=None); rail = next((q for q in on[k] if q[1].get('railway') in TRACKS), None)
        if not road or not rail: left['no road or no track'] += 1; continue
        P.append((np.array(geo.fwd(lo, la), float), *road, *rail, t))
    own = list(range(len(P))); S = shapely.STRtree([shapely.Point(p[0]) for p in P])
    def top(i):
        while own[i] != i: i = own[i]
        return i
    for i, p in enumerate(P):
        for j in S.query(shapely.Point(p[0]), 'dwithin', distance=TOGETHER):
            q = P[j]; v = q[0] - p[0]
            if j > i and abs(p[1] @ q[1]) > .9 and abs(v[0] * p[1][1] - v[1] * p[1][0]) < width(p[2]) / 2 + 1: own[top(int(j))] = top(i)
    groups = collections.defaultdict(list); [groups[top(i)].append(p) for i, p in enumerate(P)]; rows, newest = [], 0; count = collections.Counter()
    for l in groups.values():
        _, d, road, _, rail, _ = max(l, key=lambda p: (rank(p[2]), 'service' not in p[4])); at = [p[0] for p in l]; over = max(.35, min(abs(d[0] * p[3][1] - d[1] * p[3][0]) for p in l)); come = [[n, s] for n, line in enumerate(T['lines']) for s in along(line, [geo.inv(*q) for q in at], geo.fwd)]
        w = what([p[5] for p in l], road, rail if any('service' in p[4] for p in l) and all('service' in p[4] for p in l) else {}, bool(come))
        if w is None: left['in a yard'] += len(l); continue
        newest = max([newest, *(int(p[5].get('@', 0)) for p in l)]); count[w] += 1; rows.append([*w, [[round(x * 10), round(-n * 10), round(math.degrees(math.atan2(*h))) % 360, round(g * 10)] for x, n, h, g in sides(at, d, over, road)], come])
    os.makedirs(os.path.dirname(out), exist_ok=True); open(out, 'w', newline='\n').write(f'{{"asOf":{json.dumps(day(newest))},"places":[' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows) + ']}\n')
    print(len(rows), 'crossings', {(['boards', 'lights', 'gates'][a], 'assumed' if b else 'mapped'): n for (a, b), n in sorted(count.items())}, sum(1 for r in rows if r[3]), 'with trains; left out', dict(left), os.path.getsize(out) // 1024, 'kB, edited to', day(newest))

if __name__ == '__main__': main()
