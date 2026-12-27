"""Bake cities/kansas-city/static/parks/grounds.json: the outline of every park, large and small, to point at and to click.

    CITY=kansas-city .geo/venv-world/bin/python cities/kansas-city/bake/parks.py --osm .geo/kansas-city/osm/region.osm.pbf

Run it after play.py, complexes.py, school_fields.py, fields.py and disc_golf.py, whose places it counts. Parks, zoos, nature reserves, recreation
grounds, dog parks and named gardens, as OpenStreetMap draws them. Pieces of one name within 800 m of each other are one park. One without a name
on the map says so; it is left out when it is under half an acre, marked private, or lies in a named one. The smallest comes first, since the map takes the
first outline under the pointer, and a park within a larger one names it. Needs osmium, shapely and cargo (tools/bake/osm_cut.py).
"""
import argparse, json, re, sys
from collections import Counter
from pathlib import Path

CITY = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(CITY.parent.parent / 'tools' / 'bake'), str(CITY / 'bake')]
from golf import pack

KEYS = ['tourism=zoo', 'tourism=theme_park', 'leisure=water_park', 'leisure=park', 'leisure=nature_reserve', 'leisure=recreation_ground', 'landuse=recreation_ground', 'leisure=dog_park', 'leisure=garden', 'boundary=protected_area']
WORD = {'park': 'Park', 'nature_reserve': 'Nature reserve', 'recreation_ground': 'Recreation ground', 'dog_park': 'Dog park', 'garden': 'Garden', 'protected_area': 'Protected area', 'zoo': 'Zoo', 'theme_park': 'Theme park', 'water_park': 'Water park'}
NOT = re.compile(r'\b(Pool|Clubhouse|Cemetery)\b|under development', re.I)
ACCESS = {'private': 'Marked private', 'no': 'Marked closed to the public', 'residents': 'Residents only', 'customers': 'Customers only', 'permissive': 'Open to visitors', 'yes': 'Open to the public'}
acres = lambda g: g.area * 86505 * 111017 / 4046.86
METRES = 1 / 100_000  # of a degree, near enough for asking how far apart two shapes are


def kind(t): return t['tourism'] if t.get('tourism') in ('zoo', 'theme_park') else t['leisure'] if t.get('leisure') in WORD else 'recreation_ground' if t.get('landuse') == 'recreation_ground' else 'protected_area'


def size(g):
    a = acres(g); return 'Under half an acre' if a < 0.5 else 'About an acre' if a < 1.5 else f'About {round(a):,} acres'


def pieces(shapes):
    """Named shapes joined with those of their own name nearby: [[id, tags, shape]]."""
    out = []
    for i, t, g in sorted(shapes, key=lambda s: -s[2].area):
        o = next((o for o in out if o[1]['name'] == t['name'] and o[2].distance(g) < 800 * METRES), None)
        if o: o[2] = o[2].union(g); o[1] = {**t, **o[1]}
        else: out.append([i, dict(t), g])
    return out


def count(places, g):
    """What there is to play on in it, most first."""
    import shapely
    n = Counter(); box = g.bounds
    for p in places:
        if box[0] <= p['lon'] <= box[2] and box[1] <= p['lat'] <= box[3] and g.contains(shapely.Point(p['lon'], p['lat'])): n[p['type']] += p.get('count') or 1
    low = lambda k: k if k[:2].isupper() else k[0].lower() + k[1:]
    return ', '.join(f"{c} {low(k)}{'' if c == 1 or k.endswith('s') else 'es' if k.endswith('ch') else 's'}" for k, c in n.most_common())


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); ap.add_argument('--osm', required=True); a = ap.parse_args()
    import shapely
    from osm_cut import areas
    b = json.loads((CITY / 'city.json').read_text(encoding='utf-8'))['bounds']; box = tuple(b[k] for k in ('south', 'west', 'north', 'east'))
    slips = {'Spalsh': 'Splash', ':ees Summit': "Lee's Summit"}  # of the mappers
    right = lambda t: {k: next((v.replace(a, b) for a, b in slips.items() if a in v), v) if k in ('name', 'operator') else v for k, v in t.items()}
    drawn = [(i, right(t), shapely.make_valid(g)) for i, t, g in areas([a.osm], box, KEYS)[1] if not (t.get('military') or t.get('landuse') == 'military' or t.get('building') or t.get('leisure') not in (None, *WORD) or t.get('amenity') == 'grave_yard' or t.get('landuse') == 'cemetery')]
    towns = [(t['name'], g) for _, t, g in areas([a.osm], box, ['admin_level=8'])[1] if t.get('name') and t.get('boundary') == 'administrative']; states = [(t['name'], g) for _, t, g in areas([a.osm], box, ['admin_level=4'])[1] if t.get('name')]
    read = lambda f: json.loads((CITY / 'play' / f).read_text(encoding='utf-8')); day = read('disc_golf.json')['asOf']
    fields = [p for f in ('schools.json', 'fields.json', 'complexes.json') for p in read(f)['places'] if p['type'] not in ('Parking', 'Restrooms', 'Concessions', 'Disc golf hole')]
    fields += [p for f in ('play.json', 'venues.json', 'disc_courses.json') for p in read(f)['places'] if p['topic'] in ('golf', 'discgolf', 'skate')]
    fields = [p for i, p in enumerate(fields) if not any(q['type'] == p['type'] and abs(q['lat'] - p['lat']) < 60 / 111017 and abs(q['lon'] - p['lon']) < 60 / 86505 for q in fields[:i] if p.get('topic') or q.get('topic'))]  # one place in two lists
    kept = pieces([s for s in drawn if s[1].get('name') and not NOT.search(s[1]['name'])]); whole = [s[2] for s in kept]; left = Counter()
    for i, t, g in drawn:
        if t.get('name'): continue
        if kind(t) == 'garden': left['garden without a name'] += 1; continue
        if t.get('access') in ('private', 'no', 'residents', 'customers'): left['private, no name'] += 1; continue
        if acres(g) < 0.5: left['small, no name'] += 1; continue
        if any(w.intersects(g) and w.intersection(g).area > 0.5 * g.area for w in whole): left['in a named one'] += 1; continue
        kept.append([i, dict(t), g])
    rows, n = [], Counter(); kept.sort(key=lambda s: s[2].area)
    for j, (i, t, g) in enumerate(kept):
        mid = g.representative_point(); k = kind(t); n[k] += 1
        town = next((m for m, q in towns if q.contains(mid)), None); state = next((m for m, q in states if q.contains(mid)), None)
        big = next((o for o in kept[j + 1:] if o[1].get('name') and o[1]['name'] != t.get('name') and o[2].contains(mid)), None); play = count(fields, g)
        info = [['City', ', '.join(x for x in (town or 'Outside city limits', state) if x)], ['Size', size(g)], ['Inside', big[1]['name'] if big else None], ['To play', play], ['Run by', t.get('operator')], ['Access', ACCESS.get(t.get('access')) or (None if t.get('name') else 'The map does not say who may use it')], ['Hours', t.get('opening_hours') if re.fullmatch(r'[\w :,;-]{3,60}', t.get('opening_hours') or '') else None]]
        web = t.get('website') or t.get('contact:website') or ''; polys = [p for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon']
        rows.append({'id': f'park-{i}', 'name': t.get('name') or f'{WORD[k]} without a name on the map', 'sub': WORD[k].lower(), **({} if k == 'park' else {'word': WORD[k]}), **({} if t.get('name') else {'unnamed': True}), 'rows': [r for r in info if r[1]], **({'web': web} if re.match(r'https?://\S+$', web) else {}), 'rings': [pack([(y, x) for x, y in r.coords], 1.5) for q in polys for r in (q.exterior, *q.interiors) if len(r.coords) > 3]})
    out = CITY / 'static' / 'parks' / 'grounds.json'; out.parent.mkdir(exist_ok=True)
    out.write_text('{"asOf":' + json.dumps(day) + ',"districts":[' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + ']}\n', encoding='utf-8', newline='\n')
    print(len(rows), 'outlines;', dict(n), '; without a name:', sum('without a name' in r['name'] for r in rows), '; left out:', dict(left), ';', out.stat().st_size // 1024, 'KB')


if __name__ == '__main__': main()
