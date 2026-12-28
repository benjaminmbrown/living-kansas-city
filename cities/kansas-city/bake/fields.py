# /// script
# requires-python = ">=3.10"
# dependencies = ["shapely>=2"]
# ///
"""Bake cities/kansas-city/play/fields.json: the sports fields and courts that school_fields.py does not cover, one by one, with their outlines.

    uv run cities/kansas-city/bake/fields.py --osm .geo/kansas-city/osm/region.osm.pbf

Run it after school_fields.py and complexes.py: a field in one of their files is left out here. Outlines, positions and names are OpenStreetMap's.
A field is named by its own name or number if the map gives one, and by the park, campus, club or church it lies in. One that lies in no named
place says so and no more: it is never named after a home or an address. What the label says about who may play follows play.py. A shape with no
sport is kept only on named grounds, as a "Sports field" whose sport the map does not give. Prints what was left out.
"""
import argparse, json, re
from collections import Counter
from play import GONE, SPORTS, site_kind, standing, who
from school_fields import CITY, HARD, KINDS, SKIP, SOC, kind as kind_of, side

MORE = {k: (SPORTS[k][1][0].upper() + SPORTS[k][1][1:], HARD) for k in ('skateboard', 'bmx', 'roller_skating', 'horseshoes', 'boules', 'shuffleboard', 'table_tennis', 'racquet', 'gaga')} | {
    'cricket': ('Cricket field', SOC), 'rugby': ('Rugby field', SOC), 'disc_golf': None, 'golf': None}
NUMBER = re.compile(r'^(?:(?:field|court|diamond)\s*)?#?\s*(\d{1,2}[A-Za-z]?)$', re.I)


def what(t):
    """(type, (marker, color)) of a shape; None when it is no field or court; a type of its own when the map gives no sport."""
    if t.get('golf') or t.get('disc_golf') or t.get('indoor') == 'yes': return None
    s = [x.strip() for x in (t.get('sport') or '').split(';') if x.strip()]
    if s == ['baseball'] and (t.get('baseball') == 'softball' or re.search('softball', t.get('name') or '', re.I)): return KINDS['softball']
    if t.get('leisure') == 'track' and re.search(r'\b(pump|bike|bmx)\b', t.get('name') or '', re.I): return 'Bike track', HARD
    k = kind_of(t)
    if k: return k
    for x in s:
        if x in MORE: return MORE[x]
    return ('Sports field', SOC) if not s or s == ['multi'] else None


def label(t, kind, site, area, many, state):
    """What a field is called: its own name or number, else its kind, with where on the grounds when there are more of it; then the place."""
    own = re.sub(r'\s+', ' ', t.get('name') or '').strip(); n = NUMBER.match(own or t.get('ref') or '')
    first = f"{'Court' if 'court' in kind.lower() else 'Field'} {n[1].upper()}" if n else own or (f'{area} {kind[0].lower()}{kind[1:]}' if many and site else kind)
    name = f'{first}, {site}' if site and site.lower() not in first.lower() else first
    return name + {'private': ' (marked private)', 'unknown': ' (access unknown)', '': ''}[state]


def rows_of(fields, sites, skip):
    """fields [(id, tags, shape)], sites [{id, name, kind, geom}] -> (rows, left out by reason)."""
    import shapely
    tree, left, kept = shapely.STRtree([s['geom'] for s in sites]), Counter(), []
    for i, t, g in fields:
        if i in skip or i == 'w922219320': left['on another list'] += 1; continue # that one is for tractors with pedals (bake/farmstead.json)
        k = what(t)
        if not k: left['not a field or court'] += 1; continue
        if GONE.search(t.get('name') or ''): left['closed'] += 1; continue
        c = g.centroid; c = c if g.contains(c) else g.representative_point()
        # a place whose outline is the field's own is no place it lies in
        inside = [sites[j] for j in tree.query(c, predicate='within') if sites[j]['id'] != i and sites[j]['geom'].area > 1.2 * g.area]
        if any(SKIP.search(s['name'] or '') for s in inside): left['home for young people'] += 1; continue
        inside.sort(key=lambda s: (s['kind'] == 'housing', not s['name'], s['kind'] != 'campus', s['geom'].area)); s = inside[0] if inside else None
        site = s if s and s['kind'] != 'housing' else None; name = site and site['name']
        if k[0] == 'Sports field' and not name: left['no sport given, on no named grounds'] += 1; continue
        big = max(g.geoms, key=lambda q: q.area) if g.geom_type == 'MultiPolygon' else g
        ring = shapely.transform(shapely.transform(big.exterior, lambda p: p * [86505, 111017]).simplify(0.6), lambda p: p / [86505, 111017])
        kept.append((i, t, k, site, name, side(c.x, c.y, site['geom'].bounds) if name else None, standing('', t, s), c, ring))
    many, out = Counter((n, k[0]) for _, _, k, _, n, *_ in kept), []
    for i, t, (kind, (mark, color)), site, name, area, state, c, ring in kept:
        out.append({'id': i, 'type': kind, 'name': label(t, kind, name, area, many[(name, kind)] > 1, state), 'at': name, 'area': area, 'mark': mark, 'color': color,
                    'access': 'Unknown: may be private' if state == 'unknown' else who('', [t], site and site['kind'], name), 'sport': 'Not given on the map' if kind == 'Sports field' else None,
                    'surface': {'artificial_turf': 'Artificial turf', 'grass': 'Grass'}.get(t.get('surface')), 'lit': True if t.get('lit') == 'yes' else None,
                    'lat': round(c.y, 6), 'lon': round(c.x, 6), 'path': [[round(y, 5), round(x, 5)] for x, y in ring.coords]})
    return sorted(out, key=lambda r: (r['at'] or '~', r['type'], -r['lat'], r['lon'])), left


def read(path, b):
    from osm_cut import areas, day
    only = ['leisure=pitch', 'leisure=track', *(f'leisure={v}' for v in ('park', 'recreation_ground', 'nature_reserve', 'golf_course', 'stadium', 'water_park', 'fitness_centre', 'marina', 'resort', 'summer_camp', 'sports_centre')),
            *(f'amenity={v}' for v in ('school', 'kindergarten', 'university', 'college', 'place_of_worship', 'community_centre', 'social_centre')), *(f'landuse={v}' for v in ('education', 'religious', 'recreation_ground', 'residential')), 'building=school']
    _, drawn = areas([path], tuple(b[k] for k in ('south', 'west', 'north', 'east')), only, edited=True)
    fields, sites, schools, newest = [], [], [], day(max(t['@'] for _, t, _ in drawn))
    for i, t, g in drawn:
        if t.get('building') == 'school' and t.get('name'): schools.append((t['name'], g.centroid))
        if t.get('leisure') in ('pitch', 'track'): fields.append((i, t, g))
        elif (k := site_kind(t)) and not t.get('building'): sites.append({'id': i, 'name': t.get('name'), 'kind': k, 'geom': g})
    for s in sites:
        if s['kind'] == 'school' and not s['name']: s['name'] = next((n for n, p in schools if s['geom'].contains(p)), None)
    return fields, sites, newest


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); ap.add_argument('--osm', required=True); a = ap.parse_args()
    fields, sites, newest = read(a.osm, json.loads((CITY / 'city.json').read_text(encoding='utf-8'))['bounds'])
    skip = {p['id'] for f in ('schools.json', 'complexes.json') for p in json.loads((CITY / 'play' / f).read_text(encoding='utf-8'))['places']}
    rows, left = rows_of(fields, sites, skip)
    print(len(rows), 'fields and courts;', dict(Counter(r['type'] for r in rows))); print('left out:', dict(left)); print('on no named grounds:', sum(1 for r in rows if not r.get('at')))
    head = json.dumps({'asOf': newest, 'from': 'OpenStreetMap contributors (https://www.openstreetmap.org/copyright)', 'licence': 'ODbL-1.0'})
    out = CITY / 'play' / 'fields.json'; out.write_text(head[:-1] + ',"places":[\n' + ',\n'.join(json.dumps({k: v for k, v in r.items() if v is not None}, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]}\n', encoding='utf-8', newline='\n')
    print(out.stat().st_size // 1024, 'KB, OpenStreetMap as of', newest)


if __name__ == '__main__': main()
