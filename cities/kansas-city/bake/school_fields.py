# /// script
# requires-python = ">=3.10"
# dependencies = ["osmium>=4", "shapely>=2"]
# ///
"""Bake cities/kansas-city/play/schools.json: the sports fields of schools, one by one, with their outlines.

    uv run cities/kansas-city/bake/school_fields.py --osm .geo/kansas-city/osm/region.osm.pbf

Outlines and positions are OpenStreetMap's. A field belongs to the school whose grounds it lies in. Grounds without a name take the name of the
school building or school point that stands in them. No school here publishes field numbers that we know of, so none is given: fields of one kind are told apart
by where they lie on the grounds. GROUNDS holds what was read by hand from the USGS aerial photo of August 16, 2023, where one site serves several
schools. A shape with no sport is left out unless that photo shows what it is. play.json keeps the counts per school and sport ("6 tennis
courts"), for the layers of one sport; this file is the detail. Prints which schools have no fields, and what was left out.
"""
import argparse, json, math, re
from collections import Counter, defaultdict
from pathlib import Path

CITY = Path(__file__).resolve().parent.parent
LEVELS = ('high', 'middle', 'elementary', 'other')  # other: an academy, a charter or a private school whose name gives no level
SKIP = re.compile(r'Residential Center|Detention|Juvenile')  # not places to point visitors to
WEST, RIDGE, HILLS = 'Blue Valley West High School', 'Pleasant Ridge Middle School', 'Cedar Hills Elementary School'
PEN = 'Bullpen or batting cage'
# grounds -> the school most of it belongs to, the fields of its neighbors, and what the photo shows where the map gives no sport or a vague one
GROUNDS = {'w1062799574': {
    'school': WEST, 'level': 'high', 'site': 'Blue Valley West school grounds',  # what play.json calls the whole site
    'others': {RIDGE: ['r14167378', 'w526006178', 'w1062462798', 'w1062462799', 'w1062462814', 'r14180602', 'w1062902165'], HILLS: ['w1061911678', 'w1061911679']},
    'types': {'w1063480876': PEN, 'w1063480877': PEN, 'w1063480888': PEN, 'w1063830727': PEN, 'w910525155': 'Practice field', 'w1062902164': 'Practice field', 'w1061911678': 'Grass field', 'w1061911679': 'Paved play area'}}}
# sport tag -> what one is called, its marker and its color
BALL, SOC, FOOT, HARD, RUN, JUMP = ('ballfield', '#4a86d8'), ('goal', '#3f9a5f'), ('FB', '#e0922a'), ('goal', '#9a5fd0'), ('TR', '#c0504d'), ('TF', '#c0504d')
COURT = lambda icon: (icon, '#9a5fd0')
KINDS = {'baseball': ('Baseball field', BALL), 'softball': ('Softball field', BALL), 'batting_cage': (PEN, BALL), 'soccer': ('Soccer field', SOC), 'american_football': ('Football field', FOOT), 'lacrosse': ('Lacrosse field', SOC),
         'field_hockey': ('Field hockey field', SOC), 'tennis': ('Tennis court', COURT('tennis')), 'pickleball': ('Pickleball court', COURT('pickleball')), 'basketball': ('Basketball court', COURT('basketball')), 'volleyball': ('Volleyball court', COURT('volleyball')), 'beachvolleyball': ('Sand volleyball court', COURT('volleyball')),
         'futsal': ('Futsal court', HARD), 'running': ('Running track', RUN), 'athletics': ('Jumping or throwing area', JUMP), 'multi': ('Multi-use field', SOC)}
OWN = {PEN: BALL, 'Practice field': SOC, 'Grass field': SOC, 'Paved play area': HARD}


def level(name):
    """'high', 'middle', 'elementary' or 'other', from a school's name."""
    if re.search(r'\b(Middle|Junior High|Jr\.? High)\b', name): return 'middle'
    if re.search(r'\b(Elementary|Primary|Grade School)\b', name): return 'elementary'
    return 'high' if re.search(r'\bHigh School\b', name) else 'other'


def kind(tags):
    """(type, (marker, color)) of a shape, or None when its sport is unknown."""
    if tags.get('leisure') == 'track' and tags.get('sport') in (None, 'running', 'athletics', 'running;athletics', 'athletics;running'): return 'Running track', RUN
    s = [x.strip() for x in (tags.get('sport') or '').split(';')]; s = [x for x in dict.fromkeys(s) if x in KINDS]
    if len(s) > 1: s = [x for x in s if x not in ('multi', 'running', 'athletics')] or s[:1]
    if s == ['multi'] and tags.get('surface') in ('asphalt', 'concrete', 'paved', 'acrylic'): return 'Multi-use court', HARD
    if not s: return None
    if len(s) == 1: return KINDS[s[0]]
    names = [KINDS[x][0].rsplit(' ', 1)[0].lower() for x in s]; w = f"{', '.join(names[:-1])} and {names[-1]} field"
    return w[0].upper() + w[1:], KINDS[s[0]][1]


def side(x, y, box):
    """Where on the grounds: 'Northwest', 'East', 'Middle'. x, y in degrees, box the grounds' west, south, east, north."""
    u, v = (x - box[0]) / (box[2] - box[0]), (y - box[1]) / (box[3] - box[1])
    ns, ew = 'North' if v > 2 / 3 else 'South' if v < 1 / 3 else '', 'east' if u > 2 / 3 else 'west' if u < 1 / 3 else ''
    return (ns + ew).capitalize() or 'Middle'


def rows_of(ground, fields):
    """One row per field of a school's grounds: {id, school, level, box, hand} and [{id, tags, lon, lat, path}] -> (rows, left out by reason)."""
    hand, out, left = ground['hand'], [], Counter()
    whose = {i: s for s, ids in hand.get('others', {}).items() for i in ids}
    for f in fields:
        t = f['tags']; what = hand.get('types', {}).get(f['id']); k = (what, OWN[what]) if what else kind(t)
        if not k: left['no sport given'] += 1; continue
        if t.get('access') in ('private', 'no') and level(ground['school']) == 'other': left['private'] += 1; continue
        name, (mark, color) = k; at = whose.get(f['id'], ground['school'])
        out.append({'id': f['id'], 'type': name, 'at': at, 'level': level(at) or ground['level'], 'mark': mark, 'color': color, 'area': side(f['lon'], f['lat'], ground['box']), 'surface': {'artificial_turf': 'Artificial turf', 'grass': 'Grass'}.get(t.get('surface')),
                    'lit': True if t.get('lit') == 'yes' else None, 'shared': sorted({ground['school'], *hand['others']}) if hand.get('others') else None, 'lat': round(f['lat'], 6), 'lon': round(f['lon'], 6), 'path': f['path']})
    many = Counter((r['at'], r['type']) for r in out)
    for r in out:
        w = f"{r['area']} {r['type'][0].lower()}{r['type'][1:]}" if many[(r['at'], r['type'])] > 1 else r['type']; r['name'] = f"{w}, {r['at']}"
    return sorted(out, key=lambda r: (r['at'], r['type'], -r['lat'], r['lon'])), left


def read(path, b):
    import osmium, shapely
    wkb, grounds, fields, named, newest = osmium.geom.WKBFactory(), [], [], [], ''
    flt = osmium.filter.TagFilter(('leisure', 'pitch'), ('leisure', 'track'), ('amenity', 'school'), ('building', 'school'))
    near = lambda p: b['south'] <= p.lat <= b['north'] and b['west'] <= p.lon <= b['east']
    for o in osmium.FileProcessor(path).with_locations().with_areas(flt).with_filter(flt):
        t = {k.k: k.v for k in o.tags}
        if o.is_node():
            if near(o.location) and t.get('amenity') == 'school' and t.get('name'): named.append((t['name'], shapely.Point(o.location.lon, o.location.lat)))
            continue
        if not o.is_area() or not any(near(n.location) for r in o.outer_rings() for n in r if n.location.valid()): continue
        try: g = shapely.from_wkb(bytes.fromhex(wkb.create_multipolygon(o)))
        except RuntimeError: continue
        i = f"{'w' if o.from_way() else 'r'}{o.orig_id()}"; stamp = f'{o.timestamp:%Y-%m-%d}'; newest = max(newest, stamp)
        if t.get('leisure') in ('pitch', 'track'): fields.append((i, t, g))
        elif t.get('amenity') == 'school': grounds.append((i, t, g))
        elif t.get('name'): named.append((t['name'], g.centroid))
    return grounds, fields, named, newest


def schools_of(grounds, named):
    """School grounds that have a name, with the school's name, its level and the outline."""
    schools = []
    for i, t, g in grounds:
        hand = GROUNDS.get(i, {}); inside = [n for n, p in named if g.contains(p)]
        name = hand.get('school') or t.get('name') or next(iter(sorted(inside, key=lambda n: level(n) == 'other')), None)
        if name and not SKIP.search(name): schools.append({'id': i, 'school': name, 'level': hand.get('level') or level(name), 'box': g.bounds, 'hand': hand, 'geom': g})
    return schools


def main():
    import shapely
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); ap.add_argument('--osm', required=True); a = ap.parse_args()
    grounds, fields, named, newest = read(a.osm, json.loads((CITY / 'city.json').read_text(encoding='utf-8'))['bounds'])
    schools = schools_of(grounds, named)
    tree, mine, loose = shapely.STRtree([s['geom'] for s in schools]), defaultdict(list), 0
    for i, t, g in fields:
        c = g.centroid; c = c if g.contains(c) else g.representative_point(); hit = sorted(tree.query(g.centroid, predicate='within'), key=lambda n: schools[n]['geom'].area)
        if not hit: loose += 1; continue
        big = max(g.geoms, key=lambda q: q.area) if g.geom_type == 'MultiPolygon' else g
        ring = shapely.transform(shapely.transform(big.exterior, lambda p: p * [86505, 111017]).simplify(0.6), lambda p: p / [86505, 111017])
        mine[hit[0]].append({'id': i, 'tags': t, 'lon': c.x, 'lat': c.y, 'path': [[round(y, 6), round(x, 6)] for x, y in ring.coords]})
    rows, left, bare = [], Counter(), []
    for n, s in enumerate(schools):
        if s['level'] not in LEVELS: continue
        r, l = rows_of(s, mine[n]); rows += r; left += l
        if not r: bare.append(s['school'])
    want = [s for s in schools if s['level'] in LEVELS]; have = {s['school'] for s in schools}
    print('school grounds by level:', dict(Counter(s['level'] for s in want)), ';', len(bare), 'have no fields mapped')
    print('grounds without any name:', sum(1 for i, t, g in grounds) - len(schools))
    print('named but without grounds:', sorted({n for n, p in named if level(n) != 'other' and not any(s['geom'].contains(p) for s in schools)} - have))
    print(len(rows), 'fields;', dict(Counter(r['type'] for r in rows))); print('left out:', dict(left), ';', loose, 'fields are on no school grounds')
    head = json.dumps({'asOf': newest, 'from': 'OpenStreetMap contributors (https://www.openstreetmap.org/copyright)', 'licence': 'ODbL-1.0'})
    out = CITY / 'play' / 'schools.json'; out.write_text(head[:-1] + ',"places":[\n' + ',\n'.join(json.dumps({k: v for k, v in r.items() if v is not None}, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]}\n', encoding='utf-8', newline='\n')
    print(out.stat().st_size // 1024, 'KB, OpenStreetMap as of', newest)


if __name__ == '__main__': main()
