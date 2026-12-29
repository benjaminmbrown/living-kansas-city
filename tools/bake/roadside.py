"""What stands beside and across streets and paths: bus stops, bollards, gates, barrier arms, billboards, storm sirens, utility cabinets, charging stations, concrete blocks, shared bookcases, repair stands, fitness stations, clocks on a post, memorial stones, old guns, cabooses, obelisks, mail collection boxes, planters, bag stations for dogs, water taps and oil wells, for "roadside" of city.json (web/src/live/roadside.ts).

    CITY=<id> python tools/bake/roadside.py area.osm.pbf TILES_DIR OUT_DIR [--drawn PARKLAND.json]

Where they are is OpenStreetMap's; what they look like is the usual for their kind, billboards stay blank, and nobody's name is on anything. What stands beside a street is kept off its pavement, and looks at it. A gate lies across the way
or along the fence that it is mapped on, and one on neither is left out; it stands open unless it is mapped as locked, private or closed. A bus stop gets a shelter of its own only if none of PARKLAND.json stands there.
OUT_DIR gets index.json and one file for each square of CELL metres: [[kind, variant, x, z, the way it faces, size], ..], in tenths of a metre and degrees, z to the south. Needs cargo in PATH, as osm_cut.py does.
"""
import collections, json, math, os, sys
import numpy as np, shapely
from shapely import LineString as Line, Point

import geo
from furniture import HALF, PATHS, beside, faces, outdoors, turn
from osm_cut import cut, day

CELL = 8000
STOP, BOLLARD, GATE, ARM, BILLBOARD, SIREN, CABINET, CHARGER, BLOCK, BOOKS, REPAIR, FITNESS, CLOCK, STONE, GUN, CABOOSE, OBELISK, MAIL, PLANTER, BAGS, TAP, WELL = range(22) # as in roadside.ts
KEYS = ['highway', 'barrier', 'advertising=billboard', 'emergency=siren', 'man_made=street_cabinet', 'amenity=charging_station', 'amenity=public_bookcase', 'amenity=bicycle_repair_station', 'amenity=clock', 'leisure=fitness_station', 'man_made=obelisk', 'historic', 'amenity=post_box', 'man_made=planter', 'barrier=planter', 'amenity=vending_machine', 'man_made=water_tap', 'man_made=petroleum_well', '@']
GYM = {'parallel_bars': 1, 'box': 2, 'sit-up': 3, 'sit_up': 3, 'bench': 3}
OTHER = ('fountain', 'garden', 'grove', 'tree', 'bench', 'bridge', 'bell', 'capsule', 'mausoleum', 'statue', 'sign', 'mural', 'sculpture', 'flag', 'building', 'house', 'trail of', 'plaza') # a memorial of that name is something else than a stone
TONES = {'yellow': 1, 'black': 2, 'red': 3, 'white': 4, 'silver': 5, 'gray': 5, 'grey': 5, 'green': 6, 'brown': 7, 'beige': 4}

def number(v, least, most, other):
    try: return min(most, max(least, float(str(v).split(';')[0].replace('m', ''))))
    except ValueError: return other

def kind(t):
    """What a point is drawn as, its variant, and its size in metres where it has one; or None."""
    b, tone = t.get('barrier'), TONES.get(t.get('colour', '').lower(), 0)
    if t.get('highway') == 'bus_stop': return STOP, int(t.get('bench') == 'yes') + 2 * int(t.get('shelter') == 'yes' or t.get('covered') == 'yes') + 4 * int(t.get('bin') == 'yes'), 0
    if b == 'bollard': return BOLLARD, tone or (5 if t.get('material') == 'concrete' else 0), number(t.get('height'), .4, 1.4, .95)
    if b == 'gate': return GATE, int(t.get('locked') == 'yes' or t.get('access') in ('private', 'no') or t.get('motor_vehicle') in ('no', 'private')), 0
    if b == 'lift_gate': return ARM, 0, 0
    if b == 'block': return BLOCK, int(t.get('material') not in (None, 'concrete')), 0
    if t.get('advertising') == 'billboard': return BILLBOARD, 0, 0
    if t.get('emergency') == 'siren': return SIREN, 0, 0
    if t.get('man_made') == 'street_cabinet': return CABINET, tone, number(t.get('height'), .3, 2, 1.1)
    if t.get('amenity') == 'public_bookcase': return BOOKS, 0, 0
    if t.get('amenity') == 'bicycle_repair_station': return REPAIR, 0, 0
    if t.get('leisure') == 'fitness_station': return FITNESS, GYM.get(t.get('fitness_station', '').split(';')[0], 0), 0
    if t.get('amenity') == 'clock': return (CLOCK, 0, 0) if t.get('support') in ('pole', 'poles') and t.get('display') != 'digital' else None
    if t.get('man_made') == 'obelisk': return OBELISK, 0, number(t.get('height'), 2, 30, 6)
    past, name = t.get('historic'), t.get('name', '').lower()
    if past == 'cannon' or past == 'memorial' and 'cannon' in name: return GUN, int('gun' in name or name.startswith('m1')), 0
    if past == 'boundary_stone': return STONE, 2, 0
    if past == 'memorial' and 'tourism' not in t and t.get('support') not in ('wall', 'wall_mounted') and t.get('memorial') in (None, 'plaque', 'war_memorial', 'memorial', 'stele', 'stone') and not any(w in name for w in OTHER): return STONE, int(t.get('memorial') in ('war_memorial', 'stele', 'memorial')), 0
    if t.get('amenity') == 'post_box': return None if t.get('access') in ('private', 'no') or t.get('support') in ('wall', 'wall_mounted') else (MAIL, int(t.get('operator:type') == 'private'), 0) # letter boxes of homes are nobody's business
    if 'planter' in (t.get('man_made'), b): return PLANTER, {'wood': 1, 'plastic': 2, 'metal': 2, 'brick': 3}.get(t.get('material'), 0), 0
    if t.get('amenity') == 'vending_machine' and t.get('vending') == 'excrement_bags': return BAGS, int(t.get('bin') == 'yes'), 0
    if t.get('man_made') == 'water_tap': return TAP, 0, 0
    if t.get('man_made') == 'petroleum_well': return (WELL, int(t.get('substance') != 'oil'), 0) if t.get('substance') in (None, 'oil') and not any(w in t for w in ('disused', 'abandoned')) else None # where no oil is named, only the head of the well
    if t.get('amenity') == 'charging_station': return CHARGER, 0, round(number(t.get('capacity'), 1, 12, 2))
    return None

def width(t):
    """How wide a way is, metres."""
    h = t.get('highway', '').replace('_link', ''); n = t.get('lanes', '')
    if h in PATHS: return 3.4 if h == 'track' else 1.5
    return min(9., int(n) * 3.3 if n.isdigit() else 4.4 if h == 'service' else 2 * HALF.get(h, 2.2))

def across(p, on):
    """The way a gate faces, as (east, north), and how wide it is: across the street or path it is on, or else along its fence. `on` are the ways through it: [(points, index of the gate, tags)]."""
    way = lambda c, i: c[min(len(c) - 1, i + 1)] - c[max(0, i - 1)]; S = [q for q in on if 'highway' in q[2]]
    if S: c, i, t = max(S, key=lambda q: width(q[2])); d = way(c, i); return (tuple(map(float, d)), width(t)) if np.hypot(*d) > 0 else None
    for c, i, t in on:
        d = way(c, i)
        if t.get('barrier') and np.hypot(*d) > 0: return (float(d[1]), float(-d[0])), 1.3
    return None

def main():
    from parkland import Houses
    a = sys.argv[1:]; drawn = []
    if '--drawn' in a: i = a.index('--drawn'); drawn = [(sum(r[4:12:2]) / 40, -sum(r[5:12:2]) / 40) for r in json.load(open(a[i + 1], encoding='utf8'))['roofs']]; del a[i:i + 2]
    pbf, tiles, out = a; nodes, ways, _ = cut([pbf], (geo.S, geo.W, geo.N, geo.E), KEYS); homes = Houses(tiles); streets, half, at_node = [], [], collections.defaultdict(list); left, cells, newest, seen = collections.Counter(), collections.defaultdict(list), 0, collections.defaultdict(set)
    things = {k: q for k, q in nodes.items() if q[2] and kind(q[2])}
    for ids, p, t in ways.values():
        if t.get('historic') == 'railway_car' and t.get('railway_car', 'caboose') == 'caboose' and len(p) > 4: # the outline of a car on show
            r = np.array(shapely.Polygon(np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T))).minimum_rotated_rectangle.exterior.coords); d = max(r[1] - r[0], r[2] - r[1], key=lambda q: np.hypot(*q)); L = float(np.hypot(*d)); m = r[:4].mean(0)
            if 7 < L < 16: X, Z = round(float(m[0]) * 10), round(-float(m[1]) * 10); cells[math.floor(X / 10 / CELL), math.floor(Z / 10 / CELL)].append([CABOOSE, 0, X, Z, turn(*map(float, d)), round(L * 10)]); newest = max(newest, int(t.get('@', 0)))
        if len(p) < 2 or not ('highway' in t or 'barrier' in t): continue
        c = np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T)); h = t.get('highway', '').replace('_link', '')
        for i, k in enumerate(ids):
            if k in things: at_node[k].append((c, i, t))
        if h in HALF and t.get('tunnel') in (None, 'no') and t.get('area') != 'yes': n = t.get('lanes', ''); streets.append(Line(c)); half.append(int(n) * 1.65 + .5 if n.isdigit() else HALF[h])
    S = shapely.STRtree(streets); roofs = shapely.STRtree([Point(q) for q in drawn])
    for k, (lo, la, t) in sorted(things.items()):
        v, how, size = kind(t); x, n = map(float, geo.fwd(lo, la)); f = faces(t)
        if t.get('indoor') == 'yes' or t.get('level', '0') not in ('0', '') or t.get('location') in ('indoor', 'underground', 'roof'): left['indoors'] += 1; continue
        if v in (GATE, ARM):
            q = across(k, at_node[k])
            if q is None: left['a gate on no way'] += 1; continue
            f, size = q
            if v == ARM and size < 2.5: left['an arm over a path'] += 1; continue
        elif v not in (BOLLARD, BLOCK):
            for j in S.query(Point(x, n).buffer(14), 'intersects'): x, n = beside(x, n, streets[j], half[j], 1.2 if v in (STOP, CABINET) else .8 if v in (CHARGER, REPAIR, BOOKS, CLOCK, STONE, MAIL, PLANTER, BAGS, TAP) else 2.5)
        at = Point(x, n)
        if any(q.buffer(1 if v == STONE else .1).intersects(at) for q, _ in homes.on(at.buffer(1.2))): left['in a building'] += 1; continue
        if (round(x), round(n)) in seen[v]: left['twice'] += 1; continue
        seen[v].add((round(x), round(n)))
        if f is None:
            j = S.query_nearest(at, max_distance=120 if v == BILLBOARD else 40)
            if len(j):
                L = streets[j[0]]
                if v in (BILLBOARD, BOLLARD): s = L.project(at); p, q = L.interpolate(max(0, s - 2)), L.interpolate(min(L.length, s + 2)); f = q.x - p.x, q.y - p.y # it is read by those who drive along
                else: q = L.interpolate(L.project(at)); f = q.x - x, q.y - n
            if not f or math.hypot(*f) < .1: f = math.sin(k), math.cos(k)
        if v == STOP and how & 2 and len(roofs.query(at, 'dwithin', distance=14)): how &= 5
        X, Z = round(x * 10), round(-n * 10); cells[math.floor(X / 10 / CELL), math.floor(Z / 10 / CELL)].append([v, how, X, Z, turn(*f), round(size * 10)]); newest = max(newest, int(t.get('@', 0)))
    os.makedirs(out, exist_ok=True); size = 0
    for f in os.listdir(out):
        if f.endswith('.json'): os.remove(os.path.join(out, f)) # this tool's own, of an earlier run
    for (x, z), l in sorted(cells.items()): s = json.dumps(l, separators=(',', ':')); size += len(s); open(f'{out}/{x}_{z}.json', 'w', newline='\n').write(s)
    json.dump({'asOf': day(newest), 'cell': CELL, 'cells': [f'{x}_{z}' for x, z in sorted(cells)]}, open(f'{out}/index.json', 'w', newline='\n'), separators=(',', ':'))
    print(sum(map(len, cells.values())), 'things', dict(sorted(collections.Counter(r[0] for l in cells.values() for r in l).items())), 'in', len(cells), 'files,', size // 1000, 'kB; left out', dict(left), 'edited to', day(newest))

if __name__ == '__main__': main()
