"""A zoo in detail: its fences and walls, made-up animals where the map says a kind is kept, its small railway, chairlift and boat.

    CITY=<id> python tools/bake/zoo.py ZOO_WAY area.osm.pbf OUT.json CARDS.json [--trees DIR] [--without NAME,NAME]

ZOO_WAY is the number of the OpenStreetMap way around the zoo. OUT is for "zoo" of city.json (web/src/live/zoo.ts), CARDS for a city's own adapter: every kind of animal, building and ride that
OpenStreetMap names, with the day its mapping was last edited. Everything is from OpenStreetMap. Which kinds are kept where is mapped; how many there are, and where they stand, is a guess. An
enclosure is the ground around the animal's point as far as the next fence, wall, building, path or water; --without leaves out names that the map is likely wrong about. A kind whose ground is too small, or that lives indoors, gets a card and no animals.
Needs cargo in PATH, as osm_cut.py does.
"""
import collections, json, math, os, random, re, sys
from pathlib import Path
import numpy as np, shapely
from shapely import LineString as Line, Point, Polygon

import geo
from herds import Meadow, trunks
from osm_cut import areas, cut, day

# what a name on the map is drawn as: the word looked for, the kind (KINDS in web/src/live/herds.ts), how many at most, the room one takes in metres, and the ground it needs in square metres
BEASTS = [('elephant', 4, 5, 3.4, 400), ('giraffe', 5, 5, 2.8, 300), ('zebra', 6, 8, 1.9, 150), ('lion-tailed', None, 0, 0, 0), ('sea lion', None, 0, 0, 0), ('lion', 7, 4, 1.7, 80), ('rhinoceros hornbill', None, 0, 0, 0), ('rhino', 8, 2, 2.6, 200),
          ('hippo', 9, 3, 2.4, 120), ('camel', 10, 3, 2.3, 100), ('oryx', 11, 6, 1.6, 100), ('addax', 11, 5, 1.6, 100), ('kudu', 11, 4, 1.6, 80), ('ostrich', 12, 4, 1.4, 80), (r'emu', 13, 3, 1.1, 60), ('tree kangaroo', None, 0, 0, 0), ('kangaroo', 14, 10, 1.1, 80),
          ('wallab', 15, 6, .8, 40), ('cheetah', 16, 2, 1.4, 80), ('tiger', 17, 1, 1.5, 40), ('leopard tortoise', 33, 2, .6, 20), ('leopard', 18, 1, 1.3, 40), ('gorilla', 19, 5, 1.2, 80), ('chimpanzee', 20, 8, .9, 80), ('baboon', 21, 8, .8, 60),
          ('warthog', 22, 3, 1., 40), ('hog', 23, 3, .9, 30), ('llama', 24, 3, 1.1, 40), ('goat', 25, 5, .7, 30), ('donkey', 26, 2, 1.2, 40), ('sheep', 27, 4, .8, 30), ('flamingo', 28, 18, .5, 40), ('crane', 29, 3, .7, 30), ('stork', 29, 2, .7, 30),
          ('polar bear', 30, 2, 1.7, 100), ('painted dog', 31, 5, .8, 40), ('dingo', 32, 2, .8, 40), ('tortoise', 33, 4, .6, 20)]
WALLS = {'fence': 0, 'wall': 3, 'retaining_wall': 5, 'hedge': 7, 'chain': 1} # 0 chain link, 1 rails of wood, 2 boards, 3 a plain wall, 4 a wall of stone, 5 a retaining wall, 6 glass, 7 a hedge
KINDS = {'Animal': 'Animals', 'viewpoint': 'Overlook', 'carousel': 'Ride', 'restaurant': 'Food', 'cafe': 'Food', 'fast_food': 'Food', 'gift': 'Shop', 'theatre': 'Theater', 'stage': 'Stage', 'aquarium': 'Aquarium', 'train_station': 'Station', 'chair_lift': 'Ride', 'zip_line': 'Ride', 'ferry': 'Ride', 'artwork': 'Sculpture', 'museum': 'Museum'}

def bar(t):
    k = WALLS.get(t.get('barrier'));
    if k is None: return None
    m = t.get('material', ''), t.get('fence_type', '')
    if k == 0 and ('wood' in m or 'split_rail' in m): return 1
    if k == 3: return 6 if 'glass' in m else 4 if 'stone' in m else 3
    return k

def main():
    args = sys.argv[1:]; trees = None
    if '--trees' in args: i = args.index('--trees'); trees = Path(args[i + 1]); del args[i:i + 2]
    skip = set()
    if '--without' in args: i = args.index('--without'); skip = set(args[i + 1].split(',')); del args[i:i + 2]
    way, pbf, out, cards = int(args[0]), *args[1:]; b = geo.S, geo.W, geo.N, geo.E
    _, one, _ = cut([pbf], b, ['tourism=zoo']); ring = one[way][1]; lo, la = [p[0] for p in ring], [p[1] for p in ring]; name = one[way][2]['name']
    nodes, ways, _ = cut([pbf], (min(la) - .001, min(lo) - .001, max(la) + .001, max(lo) + .001), ['barrier', 'zoo', 'attraction', 'tourism', 'highway', 'building', 'natural', 'railway', 'aerialway', 'route=ferry', 'amenity', 'shop', '@'])
    loc = lambda p: np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T)); zoo = Polygon(loc(ring)); G = {k: loc(p) for k, (_, p, _) in ways.items() if len(p) > 1}; T = {k: ways[k][2] for k in G}; inside = {k for k in G if zoo.contains(Line(G[k]).interpolate(.5, normalized=True))}
    shape = lambda k: Polygon(G[k]).buffer(0) if len(G[k]) > 3 and np.allclose(G[k][0], G[k][-1]) else None; pick = lambda f: [q for k in inside if f(T[k]) for q in [shape(k)] if q is not None and q.area > 0]
    bars = [(bar(T[k]), G[k]) for k in sorted(inside) if bar(T[k]) is not None]; water = shapely.union_all([shapely.make_valid(geo.to_local(g)) for _, _, g in areas([pbf], (min(la) - .001, min(lo) - .001, max(la) + .001, max(lo) + .001), ['natural=water'])[1]]); houses = shapely.union_all(pick(lambda t: 'building' in t))
    paths = shapely.union_all([Line(G[k]).buffer(2.2 if T[k]['highway'] in ('footway', 'path', 'steps') else 3.2) for k in inside if T[k].get('highway') and T[k]['highway'] != 'corridor'] + [Line(G[k]).buffer(1.5) for k in inside if T[k].get('railway')])
    stop = shapely.union_all([Line(g).buffer(.9) for _, g in bars] + [houses.buffer(.6), water.buffer(.6), paths]); rooms = [g for g in shapely.get_parts(zoo.buffer(-2).difference(stop)) if g.area > 15]
    # ---- cards
    rows, animals = [], []
    def card(k, t, at, path=None):
        n = (t.get('name') or '').replace('Hippopotomus', 'Hippopotamus') # as one map has it
        if not n or len(n) > 60 or n in skip: return
        beast = next((q for q in BEASTS if re.search(r'\b' + q[0], n.lower())), None); kind = 'Animals' if t.get('attraction') == 'animal' or t.get('zoo') or t.get('tourism') == 'attraction' and t.get('attraction') != 'carousel' else next((KINDS[t[q]] for q in ('attraction', 'aerialway', 'route', 'building', 'amenity', 'shop', 'tourism') if t.get(q) in KINDS), 'Building' if 'building' in t else None)
        if not kind: return
        species = t.get('species'); row = {'id': k, 'name': n, 'type': kind, **({'species': species} if species and re.fullmatch(r"[A-Z][a-z]+( [a-z]+){1,2}", species) else {}), 'lat': round(at[1], 6), 'lon': round(at[0], 6), 'edited': day(int(t['@'])), **({'path': [[round(q[1], 6), round(q[0], 6)] for q in path]} if path else {})}
        rows.append(row)
        if kind == 'Animals' and beast and beast[1] is not None: animals.append((row, beast, k))
    for k, (lo_, la_, t) in sorted(nodes.items()):
        if zoo.contains(Point(*geo.fwd(lo_, la_))): card(f'n{k}', t, (lo_, la_))
    for k in sorted(inside): p = ways[k][1]; closed = p[0][:2] == p[-1][:2]; q = p[:-1] if closed else p; card(f'w{k}', T[k], (sum(a[0] for a in q) / len(q), sum(a[1] for a in q) / len(q)) if closed else p[len(p) // 2][:2], p if closed or 'aerialway' in T[k] or 'route' in T[k] else None)
    links = {k: G[k] for k in inside if T[k].get('railway') == 'miniature' and T[k].get('service') is None}
    if links: k = max(links, key=lambda k: len(links[k])); p = ways[k][1]; rows.append({'id': f'w{k}', 'name': 'Miniature railway', 'type': 'Ride', 'lat': round(p[len(p) // 2][1], 6), 'lon': round(p[len(p) // 2][0], 6), 'edited': day(max(int(T[j]['@']) for j in links)), 'paths': [[[round(q[1], 6), round(q[0], 6)] for q in ways[j][1]] for j in links if not T[j].get('tunnel')]})
    # ---- animals
    herds, count, bare = [], collections.Counter(), []; taken = collections.defaultdict(list)
    for row, (word, kind, most, room, least), key in sorted(animals, key=lambda a: -a[1][3]):
        x, n = map(float, geo.fwd(row['lon'], row['lat'])); at = Point(x, n); near = [g for g in rooms if g.distance(at) < 14]
        if kind == 28 or kind == 9: near = [g for g in rooms if g.distance(at) < 20] # by their pools
        g = max(near, key=lambda g: g.area / (4 + g.distance(at) * 3), default=None); g = g and g.intersection(at.buffer(60 if room > 1.5 else 32))
        if g is None or g.area < least: bare.append(row['name']); continue
        rng = random.Random(int(key[1:])); M = Meadow(g, rng, trunks(trees, g.buffer(9).bounds) if trees else []); M.taken = taken[id(M)]; M.taken += [q for q in taken['all']]; spots = []
        for _ in range(min(most, max(1, round(g.area / (room * room * 9))))):
            for r in (rng.uniform(1.2, 4.5), 1., .5):
                p = M.spot(r + room, (x, n), 60, 90)
                if p: spots.append((p[0], p[1], r)); taken['all'].append((p[0], p[1], r + room)); break
        if not spots: bare.append(row['name']); continue
        d = row['edited'].replace('-', ''); count[word] += len(spots); herds.append([round(x), round(-n), int(key[1:]) % 9973, kind, 1, round(g.area), 0, int(d), [round(v * 10) for a, c, r in spots for v in (a - x, n - c, r)], row['name']])
    # ---- rides
    ends = lambda k: (ways[k][0][0], ways[k][0][-1]); start = max(links, key=lambda k: len(links[k]), default=None); rail = []
    if start:
        at, order = ends(start)[1], [(start, False)]
        while at != ends(start)[0]:
            k = next((k for k in links if k not in [o[0] for o in order] and at in ends(k)), None)
            if k is None: print('the railway is not a loop'); order = []; break
            back = ends(k)[1] == at; order.append((k, back)); at = ends(k)[0] if back else ends(k)[1]
        for k, back in order: q = links[k][::-1] if back else links[k]; hid = 1 if T[k].get('tunnel') else 2 if T[k].get('bridge') else 0; rail += [[round(float(a), 1), round(-float(c), 1), hid] for a, c in q[:-1]]
    line = lambda f: next(([[round(float(a), 1), round(-float(c), 1)] for a, c in G[k]] for k in sorted(inside) if f(T[k])), [])
    newest = max(int(t['@']) for t in T.values() if t.get('@')); J = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
    town = os.environ.get('ZOO_TOWN', ''); Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text('{"asOf":%s,"towns":[%s],"bars":[%s],\n"herds":[%s],\n"rail":%s,\n"lift":%s,\n"boat":%s}\n' % (J(day(newest)), J(f'{name}, {town}'), ',\n'.join(J([k, *[round(float(v) * 10) for a, c in g for v in (a, -c)]]) for k, g in bars), ',\n'.join(map(J, herds)), J(rail), J(line(lambda t: t.get('aerialway') == 'chair_lift')), J(line(lambda t: t.get('route') == 'ferry'))), encoding='utf8', newline='\n')
    Path(cards).write_text('{"asOf":%s,"at":%s,"from":"OpenStreetMap contributors (https://www.openstreetmap.org/copyright)","licence":"ODbL-1.0","places":[\n%s\n]}\n' % (J(day(newest)), J(f'{name}, {town}'), ',\n'.join(map(J, rows))), encoding='utf8', newline='\n')
    print(len(rows), 'cards', collections.Counter(r['type'] for r in rows), len(bars), 'fences and walls', sum(count.values()), 'animals', dict(count), 'without:', bare, 'rail', len(rail), os.path.getsize(out) // 1024, 'KB'); print([(r['name'], r['type'], r['edited']) for r in rows])

if __name__ == '__main__': main()
