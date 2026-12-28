"""A farm that people visit: fences around its pens, made-up animals in them, birds' cages, a pedal tractor track and a wagon ride.

    CITY=<id> python tools/bake/farmstead.py PLACE.json area.osm.pbf OUT.json CARDS.json

OUT is one more file for "zoo" of city.json (web/src/live/zoo.ts), CARDS for a city's own adapter. PLACE.json, written by hand (see cities/kansas-city/bake/farmstead.json), says which mapped
pens to use and which kinds to put in each: "sure" if the map itself names the kind, else the farm says that it keeps the kind and the pen is a guess, and every card says so.
Needs cargo in PATH, as osm_cut.py does.
"""
import heapq, json, math, os, random, sys
from pathlib import Path
import numpy as np, shapely
from shapely import LineString as Line, Polygon

import geo
from herds import Meadow
from osm_cut import cut, day

KINDS = {'cow': (0, 1.7), 'horse': (1, 1.8), 'bison': (2, 1.9), 'hog': (23, .9), 'llama': (24, 1.1), 'goat': (25, .7), 'donkey': (26, 1.2), 'sheep': (27, .8)} # as in web/src/live/herds.ts, and the room one takes

def chain(ways, a, b):
    """The shortest way along these lines from the point nearest a to the one nearest b."""
    near = {}
    for g in ways:
        for p, q in zip(g, g[1:]): d = math.dist(p, q); near.setdefault(p, []).append((q, d)); near.setdefault(q, []).append((p, d))
    s, e = (min(near, key=lambda p: math.dist(p, t)) for t in (a, b)); best, heap = {s: (0, None)}, [(0, s)]
    while heap:
        d, p = heapq.heappop(heap)
        if p == e: break
        if d > best[p][0]: continue
        for q, w in near[p]:
            if d + w < best.get(q, (1e9,))[0]: best[q] = (d + w, p); heapq.heappush(heap, (d + w, q))
    if e not in best: sys.exit('the wagon cannot get from one end to the other along these ways')
    out = [e]
    while best[out[-1]][1]: out.append(best[out[-1]][1])
    return out[::-1]

def main():
    place, pbf, out, cards = sys.argv[1:]; P = json.loads(Path(place).read_text(encoding='utf8')); box = (geo.S, geo.W, geo.N, geo.E)
    _, one, _ = cut([pbf], box, ['tourism=attraction']); ring = one[P['way']][1]; lo, la = [p[0] for p in ring], [p[1] for p in ring]
    nodes, ways, _ = cut([pbf], (min(la) - .001, min(lo) - .001, max(la) + .001, max(lo) + .001), ['attraction', 'building', 'highway', 'leisure', 'man_made', 'amenity', 'shop', '@'])
    loc = lambda p: [(round(x, 1), round(n, 1)) for x, n in zip(*geo.fwd(*np.array([q[:2] for q in p], float).T))]; T = {k: w[2] for k, w in ways.items()}; G = {k: loc(w[1]) for k, w in ways.items()}
    houses = shapely.union_all([Polygon(G[k]).buffer(0) for k, t in T.items() if 'building' in t and len(G[k]) > 3]); J = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':')); T10 = lambda g: [round(float(v) * 10) for a, c in g for v in (a, -c)]
    bars, herds, rows, pens = [], [], [], []; stamp = lambda s: int(s.replace('-', '')); deg = lambda p: [round(p[0] / 86504.67 - 94.5786, 6), round(39.0997 + p[1] / 111017.39, 6)]
    lines = lambda g: [list(q.coords) for q in (g.geoms if hasattr(g, 'geoms') else [g]) if q.length > 1]
    for i, pen in enumerate(P['pens']):
        g = Polygon(G[pen['way']] if 'way' in pen else [(x, -z) for x, z in pen['ring']]).buffer(0); edited = day(int(T[pen['way']]['@'])) if 'way' in pen else pen['day']; clear = g
        for q in pens: clear = clear.difference(q.buffer(.3)) # where two of them overlap or share a side, the fence stands once
        for q in lines(clear.exterior.difference(houses.buffer(.4)).difference(shapely.union_all([q.exterior.buffer(.5) for q in pens])) if pens else clear.exterior.difference(houses.buffer(.4))): bars.append([1, *T10(q)])
        pens.append(g); free = clear.difference(houses.buffer(.6)).buffer(-.6); free = max(shapely.get_parts(free), key=lambda q: q.area); rng = random.Random(pen.get('way', i)); M = Meadow(free, rng, []); mid = free.representative_point(); names = []
        for kind, n in pen['kinds']:
            k, room = KINDS[kind]; spots = []
            for _ in range(n):
                for r in (rng.uniform(1, 3.5), 1., .5) if room >= 1 else (rng.uniform(.5, 1.4), .4, .25):
                    p = M.spot(r + room, (mid.x, mid.y), 60, 90)
                    if p: spots.append((p[0], p[1], r)); break
            if len(spots) < n: print(pen['name'], kind, 'room for', len(spots), 'of', n)
            if spots: herds.append([round(mid.x), round(-mid.y), (pen.get('way', 77) + k) % 9973, k, int(pen.get('sure', False)), round(clear.area), 0, stamp(edited), [round(v * 10) for x, y, r in spots for v in (x - mid.x, mid.y - y, r)], pen['name']]); names.append(kind)
    cages = [[round(c * 10) for c in (q.centroid.x, -q.centroid.y, math.sqrt(q.area / math.pi))] for q in (Polygon(G[k]) for k in P['cages'])]
    track = [[x, -n] for x, n in list(Polygon(G[P['track']]).buffer(-1.4).exterior.coords)[:-1]]; W = P['wagon']; wagon = chain([G[k] for k in W['ways'] if k in G], (W['from'][0], -W['from'][1]), (W['to'][0], -W['to'][1])); wagon = [[x, -n] for x, n in Line(wagon).simplify(.3).coords]
    for c in P['cards']:
        path = None; d = P['read']
        if 'way' in c: k = c['way']; q = ways[k][1]; at = Polygon(G[k]).centroid.coords[0]; d = day(int(T[k]['@'])); key = f'w{k}'; path = [[round(a[1], 6), round(a[0], 6)] for a in q]
        elif 'node' in c: lon, lat, t = nodes[c['node']]; at = tuple(map(float, geo.fwd(lon, lat))); d = day(int(t['@'])); key = f"n{c['node']}"
        elif c.get('wagon'): m = wagon[len(wagon) // 3]; at = (m[0], -m[1]); key = c['id']; path = [deg((x, -z))[::-1] for x, z in wagon]
        else: at = (c['at'][0], -c['at'][1]); key = c['id']
        lon, lat = deg(at); rows.append({'id': key, 'name': c['name'], 'type': c['type'], **({'say': c['say']} if c.get('say') else {}), **({'season': True} if c.get('season') else {}), 'lat': lat, 'lon': lon, 'edited': d, **({'path': path} if path else {})})
    newest = max(int(t['@']) for t in T.values() if t.get('@')); F = lambda g: J([[round(float(a), 1), round(float(b), 1)] for a, b in g]); Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text('{"asOf":%s,"towns":[%s],"season":%s,"bars":[%s],\n"herds":[%s],\n"cages":%s,\n"track":%s,\n"wagon":%s,\n"barns":%s,\n"rail":[],"lift":[],"boat":[]}\n' % (J(day(newest)), J(f"{P['name']}, {P['town']}"), J(P['season']), ',\n'.join(map(J, bars)), ',\n'.join(map(J, herds)), J(cages), F(track), F(wagon), J(P.get('barns', []))), encoding='utf8', newline='\n')
    Path(cards).write_text('{"asOf":%s,"read":%s,"at":%s,"url":%s,"from":"OpenStreetMap contributors (https://www.openstreetmap.org/copyright), and what the farm\'s own page says it has","licence":"ODbL-1.0","places":[\n%s\n]}\n' % (J(day(newest)), J(P['read']), J(f"{P['name']}, {P['town']}"), J(P['page']), ',\n'.join(map(J, rows))), encoding='utf8', newline='\n')
    print(len(bars), 'fences', [(h[9], h[3], len(h[8]) // 3) for h in herds], len(cages), 'cages, track', round(Polygon(track).length), 'm, wagon', round(Line(wagon).length), 'm', [(r['name'], r['edited']) for r in rows], os.path.getsize(out), 'bytes')

if __name__ == '__main__': main()
