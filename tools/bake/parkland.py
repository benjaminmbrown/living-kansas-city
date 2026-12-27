"""What stands in a city's parks: fences and walls, docks, open shelters and the equipment of playgrounds, for "parkland" of city.json (web/src/live/parkland.ts).

    CITY=<id> python tools/bake/parkland.py area.osm.pbf GEO_DIR TILES_DIR OUT.json [--pitches FILE] [--without ID,ID]

--without names OpenStreetMap areas (w1, r2) that have a drawing of their own, such as a theme park with rides.py. Zoos are left out in any case.

GEO_DIR is where osm/layers.pkl of the bake is, TILES_DIR the finished tiles (their heights and buildings). FILE is what pitches.py wrote: the map draws backstops and outfield fences of its own there.
Fences and docks are those of public parks; playgrounds and shelters are taken wherever they are mapped as open to people, so at schools and churches too, but not beside a house outside such grounds: those are likely someone's garden.
Where things are is OpenStreetMap's. What a playground has is mapped for a few of them; the others get a usual set, chosen by the number of their outline so that it is the same on every run.
Nothing is drawn twice: a shelter that is a building of the tiles stays that building and only becomes a roof on posts, a pier that bake.py laid into the ground is left alone, and zoos have zoo.py.
Run it again after a bake with new buildings or heights. Needs cargo in PATH, as osm_cut.py does.
"""
import collections, json, math, os, pickle, random, sys
from pathlib import Path
import numpy as np, shapely
from shapely import LineString as Line, Point, Polygon

import geo
from osm_cut import areas, cut, day

PARKS = ['leisure=park', 'leisure=nature_reserve', 'leisure=recreation_ground', 'landuse=recreation_ground', 'leisure=dog_park', 'leisure=garden']
PUBLIC = ['amenity=school', 'amenity=kindergarten', 'amenity=childcare', 'amenity=college', 'amenity=place_of_worship', 'amenity=community_centre', 'landuse=religious', 'landuse=education', 'landuse=retail', 'landuse=commercial', 'leisure=sports_centre', 'leisure=golf_course', 'tourism=camp_site']
SHUT = ('private', 'no', 'residents', 'customers', 'permit')
# the pieces of a playground, by number in parkland.ts, and the room each takes: the circle around it in metres
TOWER, SWINGS, SLIDE, CLIMBER, SPRING, SPINNER, SPLASH, SAND = range(8); ROOM = [4.2, 3.4, 2.4, 2., .9, 1.5, 3., 2.]
PIECES = {'structure': TOWER, 'multi_play': TOWER, 'swing': SWINGS, 'basketswing': SWINGS, 'slide': SLIDE, 'climbingframe': CLIMBER, 'climbingwall': CLIMBER, 'climbing': CLIMBER, 'springy': SPRING, 'seesaw': SPRING, 'rotating_seesaw': SPRING, 'roundabout': SPINNER, 'spinner': SPINNER,
          'spinning_circle': SPINNER, 'rotator': SPINNER, 'basketrotator': SPINNER, 'splash_pad': SPLASH, 'sandpit': SAND}

def pull(t, k, low, high):
    """A length in metres from a tag, or None."""
    try: v = float(str(t.get(k, '')).replace(' m', '').replace('m', '')); return v if low <= v <= high else None
    except ValueError: return None

def usual(poly, key, rng=None):
    """A usual set of equipment inside an outline: rows of piece, x, north, turn in degrees. The biggest piece takes the widest part, each next one the widest part that is left."""
    rng = rng or random.Random(key); box = shapely.get_coordinates(poly.minimum_rotated_rectangle); e = max(np.diff(box, axis=0), key=lambda v: math.hypot(*v)); turn = math.degrees(math.atan2(e[1], e[0])); free = poly.buffer(-.4); out = []
    want = ([TOWER] if poly.area > 90 else [CLIMBER]) + [SWINGS] + ([TOWER] if poly.area > 700 else []) + rng.sample([SPRING, SPINNER, CLIMBER, SLIDE, SPRING], min(5, int(poly.area // 130))) + ([SWINGS] if poly.area > 500 else [])
    for k in want:
        g = max(shapely.get_parts(free), key=lambda q: q.area, default=None)
        if g is None or g.area < 4: break
        c = shapely.maximum_inscribed_circle(g, .2); r = c.length; x, y = c.coords[0]
        if r < ROOM[k] * .8: continue
        slack = max(0, r - ROOM[k]) * .5; a = rng.uniform(0, math.tau); x, y = x + math.cos(a) * slack, y + math.sin(a) * slack; out.append((k, x, y, (turn + rng.choice((0, 0, 90, 180))) % 360)); free = free.difference(Point(x, y).buffer(ROOM[k] + .6))
    return out

def merged(has, turn):
    """Mapped pieces as rows of piece, x, north, turn. Some maps have a point for every bay of a set of swings or every deck of a tower: points of a kind nearer than one piece is wide are one, along the line they make."""
    out = []
    for k in sorted({m[0] for m in has}):
        P = np.array([m[1:3] for m in has if m[0] == k], float); far = {TOWER: 6., SWINGS: 5.}.get(k, 2.); left = list(range(len(P)))
        while left:
            one = [left[0]] + [j for j in left[1:] if math.dist(P[j], P[left[0]]) < far]; left = [j for j in left if j not in one]; q = P[one]; c = q.mean(0); a = turn
            if len(one) > 1: u = np.linalg.svd(q - c)[2][0]; a = math.degrees(math.atan2(u[1], u[0]))
            out.append((k, *map(float, c), a))
    return out

class Houses:
    """The buildings of the tiles, as listings.py outlines them, but found by the thousand."""
    def __init__(self, tiles):
        from relight import load
        from listings import runs
        self.dir, self.load, self.runs, self.have = tiles, load, runs, {}
    def tile(self, tx, ty):
        if (tx, ty) not in self.have:
            f, out = f'{self.dir}/b/{tx}_{ty}.bin.gz', []
            if os.path.exists(f):
                S = self.load(f)[1]
                if 'p' in S:
                    at = np.column_stack([S['p'][:, 0] / 16 + tx * 1000 + 500, ty * 1000 + 500 - S['p'][:, 2] / 16]); r = self.runs(S['p'], S['a']); i = S['i'].reshape(-1, 3).astype(int); i = i[np.argsort(i[:, 0], kind='stable')]; k = np.searchsorted(i[:, 0], r)
                    out = [(at[a:b].min(0), at[a:b].max(0), at, i[p:q], (int(S['p'][a, 1]) - 2 * int(S['p'][a, 3])) / 16) for a, b, p, q in zip(r[:-1], r[1:], k[:-1], k[1:])]
            self.have[tx, ty] = out
        return self.have[tx, ty]
    def on(self, g):
        """Every building with an outline that meets g, and how high the ground it stands on is."""
        x0, y0, x1, y1 = g.bounds; out = []
        for tx in range(int((x0 - 60) // 1000), int((x1 + 60) // 1000) + 1):
            for ty in range(int((y0 - 60) // 1000), int((y1 + 60) // 1000) + 1):
                for lo, hi, at, i, y in self.tile(tx, ty):
                    if lo[0] < x1 and hi[0] > x0 and lo[1] < y1 and hi[1] > y0:
                        q = shapely.union_all([q for q in shapely.polygons(at[i]) if q.area > 1e-3], grid_size=1 / 16)
                        if q.area and q.intersects(g): out.append((q, y))
        return out

def garden(g, common, homes):
    """Whether it is outside all public grounds and right by a house, so likely someone's own."""
    return not common.contains(g.representative_point()) and any(55 < q.area < 480 and q.intersection(g).area < .3 * g.area for q, _ in homes.on(g.buffer(16)))

def main():
    a = sys.argv[1:]; balls = []
    if '--pitches' in a: i = a.index('--pitches'); balls = json.load(open(a[i + 1], encoding='utf8'))['pitches']; del a[i:i + 2]
    own = set()
    if '--without' in a: i = a.index('--without'); own = set(a[i + 1].split(',')); del a[i:i + 2]
    pbf, geodir, tiles, out = a; b = geo.S, geo.W, geo.N, geo.E; F = [pbf]
    from boats import Level; from zoo import bar
    ok = lambda t: t.get('access') not in SHUT; loc = lambda p: np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T)); fix = lambda g: shapely.make_valid(geo.to_local(g))
    found = areas(F, b, PARKS + PUBLIC + ['tourism=zoo', 'tourism=theme_park', 'leisure=water_park', 'leisure=playground', 'amenity=shelter', 'man_made=pier', 'playground', '@'])[1]; T = {i: t for i, t, _ in found}; A = {i: fix(g) for i, _, g in found}
    parks = shapely.union_all([A[i].buffer(4) for i, t in T.items() if ok(t) and (t.get('leisure') in ('park', 'nature_reserve', 'recreation_ground', 'dog_park') or t.get('landuse') == 'recreation_ground' or t.get('leisure') == 'garden' and t.get('name'))]); zoos = shapely.union_all([A[i] for i, t in T.items() if t.get('tourism') == 'zoo' or i in own]); assert own <= set(T), own - set(T); shapely.prepare(parks) # these have tools of their own
    common = shapely.union_all([parks] + [A[i] for i, t in T.items() if any(t.get(q.split('=')[0]) == q.split('=')[1] for q in PUBLIC)]); shapely.prepare(common)
    nodes, ways, _ = cut(F, b, ['barrier', 'highway', 'playground', 'leisure=playground', 'amenity=shelter', 'man_made=pier', '@']); G = {k: loc(p) for k, (_, p, t) in ways.items() if len(p) > 1}; newest = 0; inside = lambda g: parks.contains(g.interpolate(.5, normalized=True) if g.geom_type == 'LineString' else g.representative_point())
    # ---- fences and walls: open where a way goes through or a gate is, and not where the map makes the fence of a ball field up
    gaps = [Point(*geo.fwd(lo, la)).buffer(1.7) for lo, la, t in nodes.values() if 'gate' in t.get('barrier', '') or t.get('barrier') in ('entrance', 'cycle_barrier')]; courts = []
    for k, g in G.items():
        t = ways[k][2]
        if t.get('highway') and t['highway'] not in ('proposed', 'corridor', 'construction') and t.get('tunnel') in (None, 'no') and t.get('bridge') in (None, 'no'): gaps.append(Line(g).buffer(1.5 if t['highway'] in ('footway', 'path', 'cycleway', 'steps', 'track', 'bridleway') else 3.5))
    for r in balls:
        x, n = r[1], -r[2]
        if r[0] < 2:
            gaps.append(Point(x, n).buffer(13 if r[4] >= 50 else 10))
            if r[5] != 1 and r[4] >= 50 and len(r) > 10 and len(r[10]) > 5: gaps.append(Line([(x + p, n - q) for p, q in zip(r[10][::2] + r[10][:1], r[10][1::2] + r[10][1:2])]).buffer(6))
        elif r[0] in (5, 6): courts.append(Point(x, n).buffer(max(r[4], r[5]) * .75))
    cutter, near = shapely.STRtree(gaps), shapely.STRtree(courts); bars, length = [], collections.Counter()
    for k in sorted(G):
        t = ways[k][2]; kind = bar(t); g = Line(G[k])
        if kind is None or not ok(t) or not inside(g) or zoos.intersects(g.interpolate(.5, normalized=True)): continue
        near_ = [gaps[j] for j in cutter.query(g, 'intersects')]; rest = g.difference(shapely.union_all(near_)) if near_ else g
        high = pull(t, 'height', .4, 6) or ({0: 3. if len(near.query(g, 'intersects')) else 1.3}.get(kind))
        for q in shapely.get_parts(rest):
            if q.geom_type != 'LineString' or q.length < 1.2: continue
            c = shapely.get_coordinates(q.simplify(.1)); bars.append([kind, round((high or 0) * 10), *[round(float(v) * 10) for x, n in c for v in (x, -n)]]); length[kind] += q.length; newest = max(newest, int(t['@']))
    # ---- docks
    L = pickle.load(open(f'{geodir}/osm/layers.pkl', 'rb')); water = [r[0] for r in L['water'] if r[0].area > 200 and r[1] != 'wastewater']; lakes = shapely.STRtree(water); level = Level(tiles, water); laid = shapely.STRtree([g for g, k, fl in L['pier'] if fl != 'yes' and g.area > 20]); decks, floats = [], []; homes = Houses(tiles)
    piers = {f'w{k}': (G[k], ways[k][2]) for k in G if ways[k][2].get('man_made') == 'pier'}
    for i, (g, t) in sorted(piers.items()):
        ring = len(g) > 3 and np.allclose(g[0], g[-1]); shape = shapely.make_valid(Polygon(g)) if ring and (t.get('area') != 'no') else Line(g).buffer((pull(t, 'width', .8, 12) or 1.8) / 2, cap_style='flat', join_style='mitre')
        if not ok(t) or not inside(shape) or len(laid.query(shape.representative_point(), 'within')): continue
        wet = [water[j] for j in lakes.query(shape, 'intersects')]
        if not wet: continue
        p = shapely.union_all(wet).intersection(shape).representative_point(); y = float(level(np.array([[p.x, p.y]]))[0]); float_ = t.get('floating') == 'yes'; floats.append(shape); newest = max(newest, int(t['@']))
        for q in shapely.get_parts(shape):
            if q.geom_type == 'Polygon' and q.area > 1.5: c = shapely.get_coordinates(shapely.orient_polygons(q).exterior.simplify(.05))[:-1]; decks.append([round(y * 100), int(float_), int(t.get('surface') == 'concrete' or t.get('material') == 'concrete'), *[round(float(v) * 10) for x, n in c for v in (x, -n)]])
    # ---- shelters: buildings of the tiles that become roofs on posts, and those that no tile has
    looks, roofs, done = [], [], []; rect = lambda g: shapely.get_coordinates(g.minimum_rotated_rectangle.exterior)[:4]; ten = lambda c: [round(float(v) * 10) for x, n in c for v in (x, -n)]; note = collections.Counter()
    def open_(g, high, base, tables, wet=False):
        """An existing building becomes a roof `high` metres up."""
        c = shapely.get_coordinates(g.buffer(.4, join_style='mitre').simplify(.1).exterior)[:-1]; looks.append({'ring': np.round(np.column_stack([c[:, 0], -c[:, 1]]), 1).ravel().tolist(), 'style': 8, 'open': high, **({'pitch': 1} if not wet else {})}); roofs.append([round(high * 10), round(base * 100), tables, 2 if wet else 0, *ten(rect(g))]); done.append(g)
    for i, t in sorted(T.items()):
        if t.get('amenity') != 'shelter' or not ok(t) or t.get('shelter_type') in ('public_transport', 'basic_hut', 'lean_to', 'changing_rooms', 'field_shelter', 'rock_shelter'): continue
        g = A[i]; high = 2.6 if t.get('shelter_type') == 'gazebo' else 2.8; tables = 0 if t.get('shelter_type') in ('gazebo', 'sun_shelter') or g.area < 25 else min(12, max(1, round(g.area / 14)))
        if zoos.intersects(g) or not 5 < g.area < 1500 or garden(g, common, homes): note['left out'] += 1; continue
        on = [(q, h) for q, h in homes.on(g) if q.intersection(g).area > .3 * min(q.area, g.area)]; newest = max(newest, int(t['@']))
        if not on: roofs.append([round(high * 10), -1, tables, 1, *ten(rect(g))]); note['drawn here'] += 1; continue
        q, floor = max(on, key=lambda o: o[0].intersection(g).area)
        if len(on) > 1 or q.area > 1.8 * g.area or q.geom_type != 'Polygon': note['part of a larger building'] += 1; continue
        if any(q.equals(d) for d in done): continue
        open_(q, high, floor, tables); note['made open'] += 1
    # ---- covered slips: buildings of the tiles that stand in the water by a dock
    for f in floats:
        for q, floor in homes.on(f.buffer(14)):
            if q.geom_type != 'Polygon' or q.area < 60 or any(q.equals(d) for d in done): continue
            wet = shapely.union_all([water[j] for j in lakes.query(q, 'intersects')])
            if wet.intersection(q).area < .85 * q.area: continue
            y = float(level(np.array([[q.centroid.x, q.centroid.y]]))[0]); open_(q, 3.6, y, 0, True); note['covered slips'] += 1; r = rect(q); e = [math.dist(r[j], r[(j + 1) % 4]) for j in range(2)]; u = r[[0, 1, 2, 3]] if e[0] > e[1] else r[[1, 2, 3, 0]]
            if shapely.union_all(floats).intersection(q).area < .08 * q.area: decks.append([round(y * 100), 1, 0, *ten(shapely.get_coordinates(shapely.orient_polygons(Line([(u[0] + u[3]) / 2, (u[1] + u[2]) / 2]).buffer(1.1, cap_style='flat')).exterior)[:-1])])
    # ---- playgrounds
    mapped = [(PIECES.get(t['playground'].split(';')[0]), *map(float, geo.fwd(lo, la)), k) for k, (lo, la, t) in sorted(nodes.items()) if 'playground' in t] + [(PIECES.get(t['playground'].split(';')[0]), *A[i].centroid.coords[0], int(i[1:])) for i, t in sorted(T.items()) if 'playground' in t and t.get('leisure') != 'playground']; mapped = [m for m in mapped if m[0] is not None]; spots = shapely.STRtree([Point(m[1], m[2]) for m in mapped]); play, own = [], set()
    grounds = [(i, t, A[i]) for i, t in sorted(T.items()) if t.get('leisure') == 'playground'] + [(f'n{k}', t, Point(*geo.fwd(lo, la)).buffer(7)) for k, (lo, la, t) in sorted(nodes.items()) if t.get('leisure') == 'playground']
    for i, t, g in grounds:
        if not ok(t) or t.get('indoor') == 'yes' or not 20 < g.area < 12000 or zoos.intersects(g) or not t.get('name') and garden(g, common, homes): note['playgrounds left out'] += 1; continue
        key = int(i[1:]); g = max(shapely.get_parts(g), key=lambda q: q.area); has = [mapped[j] for j in spots.query(g.buffer(3), 'intersects') if j not in own]; own |= {j for j in spots.query(g.buffer(3), 'intersects')}; rng = random.Random(key)
        items = merged(has, rng.choice((0, 90)) + math.degrees(math.atan2(*np.diff(rect(g)[:2], axis=0)[0][::-1]))) or usual(g, key); newest = max(newest, int(t['@']))
        if not items: note['playgrounds too small'] += 1; continue
        play.append([key % 997, int(bool(has)), int(day(int(t['@'])).replace('-', '')), t.get('name', '')[:60], round(g.area), *[round(v) for k, x, n, a in items for v in (k, x * 10, -n * 10, a % 360)]])
    J = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':')); part = lambda l: '[' + ',\n'.join(map(J, l)) + ']'
    Path(out).parent.mkdir(parents=True, exist_ok=True); Path(out).write_text(f'{{"asOf":{J(day(newest))},"bars":{part(bars)},\n"decks":{part(decks)},\n"roofs":{part(roofs)},\n"play":{part(play)},\n"looks":{part(looks)}}}\n', encoding='utf8', newline='\n')
    print(len(bars), 'fences and walls,', {k: round(v / 1000, 1) for k, v in length.items()}, 'km;', len(decks), 'docks;', len(roofs), 'roofs', dict(note), ';', len(play), 'playgrounds,', sum(p[1] for p in play), 'with mapped equipment;', os.path.getsize(out) // 1024, 'KB; edited to', day(newest))

if __name__ == '__main__': main()
