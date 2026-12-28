"""Where made-up people walk, play and work, for "people" of city.json (web/src/live/people.ts).

    CITY=<id> python tools/bake/people.py area.osm.pbf GEO_DIR OUT.json [TREES_DIR]

GEO_DIR is where osm/layers.pkl of the bake is; TREES_DIR has the surveyed trees, which crews that mow keep clear of. The file holds places only, from OpenStreetMap: paths through parks and along trails; sidewalks with many shops and restaurants near, and paths in zoos and theme parks, each with how busy it may get; doors of churches, schools, shops, libraries and restaurants, each
with places in its own parking lot from which one can walk straight to it; and strips of lawn to mow. Who is there, and when, is made up by the map from the clock: nothing here is a record of anybody.
The lawns are a small random share of all houses, chosen by a number and not by anything known about them. Doors are a guess: the point of the building nearest to its parking.
Needs cargo in PATH, as osm_cut.py does.
"""
import collections, json, math, os, pickle, random, sys
import numpy as np, shapely, shapely.ops
from shapely import LineString as Line, Point

import geo
from osm_cut import areas, cut, day

SHUT = ('private', 'no', 'permit'); WORSHIP, SCHOOL, SHOP, CIVIC, FOOD, HOMES, SEASON, EVENTS = range(8) # DOORS in people.ts
LAWNS, CREWS, STALLS = .012, .12, 12
KEPT = ('apartments', 'school', 'church', 'office', 'hospital', 'civic', 'public', 'college', 'university', 'commercial', 'dormitory', 'government') # whose grass a crew mows
TOWN, PARK = 0, 1 # BUSY in people.ts
EAT = ('restaurant', 'fast_food', 'cafe', 'bar', 'pub', 'theatre', 'cinema', 'nightclub', 'ice_cream', 'marketplace')

def kind(t):
    a, s = t.get('amenity'), t.get('shop')
    if a == 'place_of_worship': return WORSHIP if t.get('religion') in (None, 'christian') else CIVIC # the others keep other days, and which is not on the map
    if a == 'school': return SCHOOL
    if a in ('library', 'community_centre', 'townhall') or t.get('tourism') == 'museum': return CIVIC
    if a in ('restaurant', 'fast_food', 'cafe', 'bar', 'pub'): return FOOD
    return SHOP if s and s not in ('vacant', 'car', 'car_repair', 'storage_rental', 'trailer') else None

def main():
    pbf, geodir, out, *more = sys.argv[1:]; b = geo.S, geo.W, geo.N, geo.E; F = [pbf]; ten = lambda c: [round(float(v) * 10) for x, n in c for v in (x, -n)]; fix = lambda g: shapely.make_valid(geo.to_local(g)); local = lambda p: np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T))
    L = pickle.load(open(f'{geodir}/osm/layers.pkl', 'rb')); houses = [r[0] for r in L['osm_building']] + [r[0] for r in L['named_building']]; H = shapely.STRtree(houses)
    nodes, shapes = areas(F, b, ['leisure=park', 'leisure=nature_reserve', 'leisure=recreation_ground', 'leisure=garden', 'tourism=zoo', 'tourism=theme_park', 'amenity', 'shop', 'tourism=museum', 'landuse=military', 'leisure=stadium', 'building=apartments', 'landuse=winter_sports', '@']); newest = max(int(t['@']) for _, t, _ in shapes if t.get('@'))
    G = [(i, t, fix(g)) for i, t, g in shapes]; parks = shapely.union_all([g.buffer(3) for _, t, g in G if (t.get('leisure') in ('park', 'nature_reserve', 'recreation_ground', 'garden') or t.get('tourism')) and t.get('access') not in SHUT]); shapely.prepare(parks); count = collections.Counter()
    # ---- walks
    _, ways, _ = cut(F, b, ['highway']); lines, crowd = [], collections.defaultdict(list); lively = shapely.STRtree([Point(*map(float, geo.fwd(lo, la))) for lo, la, t in nodes.values() if t.get('amenity') in EAT or t.get('shop')] + [g.centroid for _, t, g in G if t.get('amenity') in EAT or t.get('shop')])
    gates = [g for _, t, g in G if t.get('tourism') in ('theme_park', 'zoo') and 'Festival' not in t.get('name', '')] # a fair that is there for a few weeks has no crowd all summer
    for k, (_, p, t) in ways.items():
        if t.get('highway') not in ('footway', 'path', 'cycleway', 'pedestrian') or t.get('access') in SHUT or t.get('foot') == 'no' or t.get('footway') in ('sidewalk', 'crossing', 'traffic_island') or t.get('indoor') == 'yes' or t.get('area') == 'yes' or t.get('tunnel') not in (None, 'no') or t.get('bridge') not in (None, 'no') or len(p) < 2: continue # on a bridge they would walk in the creek
        g = Line(local(p))
        if parks.contains(g.interpolate(.5, normalized=True)) or t.get('highway') == 'cycleway' or 'trail' in t.get('name', '').lower(): lines.append((g, t.get('bicycle') not in ('no', 'dismount') and (t.get('highway') == 'cycleway' or t.get('bicycle') in ('yes', 'designated', 'permissive') or 'mtb:scale' in t)))
    for _, p, t in ways.values(): # whoever has a ticket may walk there, so it does not matter that the paths are marked as private
        if len(p) < 2 or t.get('highway') not in ('footway', 'path', 'pedestrian') or t.get('area') == 'yes' or t.get('indoor') == 'yes' or t.get('access') == 'no' or t.get('tunnel') not in (None, 'no') or t.get('bridge') not in (None, 'no'): continue
        g = Line(local(p))
        if any(q.contains(g.interpolate(.5, normalized=True)) for q in gates): crowd[PARK, 100].append(g)
    inside = shapely.union_all(gates); shapely.prepare(inside)
    for _, p, t in ways.values(): # by the number of doors within 150 m, in three steps
        if len(p) < 2 or t.get('access') in SHUT or not (t.get('footway') == 'sidewalk' or t.get('highway') == 'pedestrian' and t.get('area') != 'yes') or t.get('tunnel') not in (None, 'no') or t.get('bridge') not in (None, 'no'): continue
        g = Line(local(p))
        if inside.intersects(g): continue
        n = len(lively.query(g.interpolate(.5, normalized=True), 'dwithin', 150))
        if n >= 8: crowd[TOWN, 45 if n >= 25 else 28 if n >= 14 else 14].append(g)
    busy = []; tracks = shapely.union_all([r[0] for r in L['rail']]).buffer(2.2)
    for (k, many), l in sorted(crowd.items()):
        for g in shapely.get_parts(shapely.line_merge(shapely.union_all(l).difference(tracks) if k == TOWN else shapely.union_all(l))): # nobody strolls along the streetcar's rails
            g = g.simplify(.5)
            if g.length < 25: continue
            n = max(1, math.ceil(g.length / 400))
            for s in range(n): q = shapely.ops.substring(g, s / n, (s + 1) / n, normalized=True); c = ten(q.coords); busy.append([k, many, c[0], c[1], *[v - w for v, w in zip(c[2:], c[:-2])]]); count['metres of ' + ('sidewalk', 'park path')[k]] += round(q.length)
    lines = [(g, b) for g, b in lines if not inside.contains(g.interpolate(.5, normalized=True))]; walks, rides = [], 0
    for g, bikes in [(g, b) for b in (True, False) for g in shapely.get_parts(shapely.line_merge(shapely.union_all([l for l, c in lines if c == b])))]: # those for bicycles too come first
        g = g.simplify(.7)
        if g.length < 45: continue
        for s in range(max(1, math.ceil(g.length / 900))): # long ones in pieces, so that only what is near is looked at
            n = max(1, math.ceil(g.length / 900)); q = shapely.ops.substring(g, s / n, (s + 1) / n, normalized=True); c = ten(q.coords); walks.append([c[0], c[1], *[v - w for v, w in zip(c[2:], c[:-2])]]); count['metres of path'] += round(q.length); rides += bikes; count['metres for bicycles'] += round(q.length) * bikes
    # ---- doors
    lots = [g for _, t, g in G if t.get('amenity') == 'parking' and t.get('access') not in SHUT and t.get('parking', 'surface') == 'surface' and g.area > 150]; P = shapely.STRtree(lots); doors, used = [], set()
    want = [(i, kind(t), g) for i, t, g in G if kind(t) is not None and t.get('access') not in SHUT] + [(f'n{i}', kind(t), Point(*map(float, geo.fwd(lo, la)))) for i, (lo, la, t) in nodes.items() if kind(t) is not None]
    for i, k, g in sorted(want, key=lambda w: (w[1], w[0])):
        near = [houses[j] for j in H.query(g, 'intersects')]
        if not near: count['no building'] += 1; continue
        house = max(near, key=lambda q: q.intersection(g).area if g.area else -q.area); key = tuple(round(v) for v in house.bounds)
        if house.area < 60 or (key, k) in used or (key in used and k != FOOD): count['same building'] += 1; continue
        by = [lots[j] for j in P.query(house, 'dwithin', 70)]
        if not by: count['no parking'] += 1; continue
        lot = min(by, key=lambda q: q.distance(house) - min(q.area, 4000) / 150); used |= {key, (key, k)}; edge, _ = shapely.ops.nearest_points(house.exterior if house.geom_type == 'Polygon' else house.boundary, lot.representative_point()); rng = random.Random(int(''.join(filter(str.isdigit, i)))); x0, n0, x1, n1 = lot.bounds; free = lot.buffer(-2.5); spots = []
        others = [houses[j].buffer(-.3) for j in H.query(Line([edge, lot.representative_point()]).buffer(60), 'intersects')]
        for _ in range(90):
            if len(spots) >= min(STALLS, 2 + lot.area / 90): break
            q = Point(rng.uniform(x0, x1), rng.uniform(n0, n1)); way = Line([edge, q])
            if free.contains(q) and 9 < way.length < 110 and not any(o.intersects(way) for o in others): spots.append((q.x, q.y))
        if len(spots) < 2: count['no way to the door'] += 1; continue
        c = ten([(edge.x, edge.y), *spots]); doors.append([k, c[0], c[1], *[v - c[j % 2] for j, v in enumerate(c[2:])]]); count['WORSHIP SCHOOL SHOP CIVIC FOOD'.split()[k]] += 1
    # ---- lots that keep hours of their own: beside apartments, at parks one pays to enter, and at stadiums. Points 45 m apart in each
    flats = [g for _, t, g in G if t.get('building') == 'apartments']; pay = [g for _, t, g in G if t.get('tourism') in ('theme_park', 'zoo') or 'Farmstead' in t.get('name', '') and t.get('leisure') == 'park']; schools = shapely.STRtree([g for _, t, g in G if t.get('amenity') == 'school']); fields = [g for _, t, g in G if t.get('leisure') == 'stadium' and g.area > 28000 and not any(w in t.get('name', '') for w in ('School', 'District')) and not len(schools.query(g, 'intersects'))]; trees = [(EVENTS, shapely.STRtree(fields), fields, 450), (SEASON, shapely.STRtree(pay), pay, 120), (HOMES, shapely.STRtree(flats), flats, 35)]; marks = []
    for g in [g for _, t, g in G if t.get('amenity') == 'parking' and g.area > 150]:
        k = next((k for k, tree, _, r in trees if len(tree.query(g, 'dwithin', r))), None)
        if k is None: continue
        x0, n0, x1, n1 = g.bounds; q = [(x, n) for x in np.arange(x0 + 20, x1, 45) for n in np.arange(n0 + 20, n1, 45) if g.contains(Point(x, n))] or [g.representative_point().coords[0]]; count['HOMES SEASON EVENTS'.split()[k - 5]] += 1; marks += [[k, *ten([p])] for p in q]
    # ---- lawns to mow
    road = [r[0] for r in L['road']]; R = shapely.STRtree(road); hard = [r[0] for r in L['water']]; W = shapely.STRtree(hard); home = [r[0] for r in L['osm_building'] if r[1] in ('house', 'residential', 'detached', 'yes') and 90 < r[0].area < 420]; lawns = []
    for i, g in enumerate(home):
        rng = random.Random(i * 7919)
        if rng.random() > LAWNS: continue
        c = shapely.get_coordinates(g.minimum_rotated_rectangle)[:4]; m = c.mean(0); u = (c[1] - c[0]) / (np.linalg.norm(c[1] - c[0]) or 1); v = np.array([-u[1], u[0]]); a, d = np.linalg.norm(c[1] - c[0]) / 2, np.linalg.norm(c[2] - c[1]) / 2
        if len(R.query(g, 'dwithin', 45)) == 0: continue
        for w, half, along, o in sorted([(v, d, a, u), (-v, d, a, u), (u, a, d, v), (-u, a, d, v)], key=lambda _: rng.random()):
            mid = m + w * (half + 5); e = o * min(along, 7); strip = Line([mid - e, mid + e]).buffer(2.8, cap_style='flat')
            if np.linalg.norm(e) < 4 or len(H.query(strip, 'intersects')) or len(R.query(strip, 'dwithin', 4)) or len(W.query(strip, 'intersects')): continue
            lawns.append(ten([mid - e, mid + e])); break
    # ---- grass that crews mow: a strip of 9 metres by 12 to 30 beside large buildings, clear of roads, paths, car parks and whatever else is mapped
    ways_ = shapely.STRtree([Line(local(p)) for _, p, t in ways.values() if len(p) > 1 and t.get('highway')]); not_grass = shapely.STRtree([g for _, t, g in G if t.get('amenity') == 'parking' or t.get('leisure') in ('pitch', 'playground', 'swimming_pool', 'track') or t.get('natural') or t.get('water')]); crews = []
    def wooded(strip): # the surveyed trees, where there are any: DIR/<tx>_<ty>.npy with east and north in decimetres (see cities/kansas-city/bake/trees.py)
        if not more: return False
        x0, n0, x1, n1 = strip.bounds
        for tx in range(int(x0 // 1000), int(x1 // 1000) + 1):
            for ty in range(int(n0 // 1000), int(n1 // 1000) + 1):
                f = f'{more[0]}/{tx}_{ty}.npy'
                if os.path.exists(f):
                    t = np.load(f)[:, :2] / 10 + (tx * 1000, ty * 1000)
                    if shapely.dwithin(shapely.points(t), strip, .5).any(): return True
        return False
    for i, g in enumerate([r[0] for r in L['osm_building'] if r[1] in KEPT and r[0].area > 420]):
        rng = random.Random(i * 6151)
        if rng.random() > CREWS: continue
        c = shapely.get_coordinates(g.minimum_rotated_rectangle)[:4]; m = c.mean(0); u = (c[1] - c[0]) / (np.linalg.norm(c[1] - c[0]) or 1); v = np.array([-u[1], u[0]]); a, d = np.linalg.norm(c[1] - c[0]) / 2, np.linalg.norm(c[2] - c[1]) / 2
        for w, half, side, o in sorted([(v, d, a, u), (-v, d, a, u), (u, a, d, v), (-u, a, d, v)], key=lambda _: rng.random()):
            mid = m + w * (half + 6.5); e = o * min(side, 15); strip = Line([mid - e, mid + e]).buffer(5, cap_style='flat')
            if np.linalg.norm(e) < 6 or len(H.query(strip, 'intersects')) or len(R.query(strip, 'dwithin', 5)) or len(W.query(strip, 'intersects')) or len(ways_.query(strip, 'dwithin', 1.2)) or len(not_grass.query(strip, 'intersects')) or wooded(strip): continue
            crews.append(ten([mid - e, mid + e])); break
    J = lambda v: json.dumps(v, separators=(',', ':')); open(out, 'w', encoding='utf8', newline='\n').write('{"asOf":%s,\n"rides":%s,\n"walks":[%s],\n"busy":[%s],\n"doors":[%s],\n"lots":%s,\n"lawns":%s,\n"crews":%s}\n' % (J(day(newest)), rides, ',\n'.join(map(J, walks)), ',\n'.join(map(J, busy)), ',\n'.join(map(J, doors)), J(marks), J(lawns), J(crews)))
    print(len(walks), 'walks', len(doors), 'doors', len(lawns), 'lawns', len(crews), 'crews', dict(count), os.path.getsize(out) // 1024, 'KB')

if __name__ == '__main__': main()
