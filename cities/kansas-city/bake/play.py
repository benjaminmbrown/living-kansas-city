# /// script
# requires-python = ">=3.10"
# dependencies = ["osmium>=4", "shapely>=2"]
# ///
"""Bake cities/kansas-city/play/play.json: every place to play a sport that OpenStreetMap shows, one row per site and sport.

    uv run cities/kansas-city/bake/play.py --osm .geo/kansas-city/osm/region.osm.pbf

OpenStreetMap maps each court by itself, mostly without a name, so six tennis courts are six nameless shapes. This groups the
courts of one sport that stand in the same park, school, campus, church or club, counts them, and names the group after it.

Every court is listed, and the label says what is known about who may play. One tagged private or residents only is "marked private".
One in a housing area or in no known place is "access unknown", unless it is tagged open, for customers or for members, or has a
name of its own. Neither is named after a home or an address. Schools say they may be closed to the public. Left out: places marked closed or
former, golf courses with no name, and practice baskets. Prints how many shapes each rule dropped.
"""
import argparse, json, math, re
from collections import Counter, defaultdict
from pathlib import Path

CITY = Path(__file__).resolve().parent.parent
# sport tag -> (layer topic, what one is called, what several are called)
SPORTS = {
    'basketball': ('basketball', 'basketball court', 'basketball courts'),
    'tennis': ('tennis', 'tennis court', 'tennis courts'),
    'pickleball': ('pickleball', 'pickleball court', 'pickleball courts'),
    'volleyball': ('volleyball', 'volleyball court', 'volleyball courts'),
    'beachvolleyball': ('volleyball', 'sand volleyball court', 'sand volleyball courts'),
    'golf': ('golf', 'golf course', 'golf courses'),
    'miniature_golf': ('golf', 'mini golf', 'mini golf courses'),
    'driving_range': ('golf', 'driving range', 'driving ranges'),
    'disc_golf': ('discgolf', 'disc golf course', 'disc golf courses'),
    'baseball': ('ballfields', 'baseball field', 'baseball fields'),
    'softball': ('ballfields', 'softball field', 'softball fields'),
    'batting_cage': ('ballfields', 'batting cage', 'batting cages'),
    'soccer': ('fields', 'soccer field', 'soccer fields'),
    'futsal': ('fields', 'futsal court', 'futsal courts'),
    'american_football': ('fields', 'football field', 'football fields'),
    'cricket': ('fields', 'cricket field', 'cricket fields'),
    'skateboard': ('skate', 'skate park', 'skate parks'),
    'bmx': ('skate', 'BMX track', 'BMX tracks'),
    'roller_skating': ('skate', 'roller rink', 'roller rinks'),
    'running': ('more', 'running track', 'running tracks'),
    'athletics': ('more', 'running track', 'running tracks'),
    'horseshoes': ('more', 'horseshoe pit', 'horseshoe pits'),
    'boules': ('more', 'bocce court', 'bocce courts'),
    'shuffleboard': ('more', 'shuffleboard court', 'shuffleboard courts'),
    'table_tennis': ('more', 'table tennis table', 'table tennis tables'),
    'racquet': ('more', 'racquet court', 'racquet courts'),
    'gaga': ('more', 'gaga ball pit', 'gaga ball pits'),
    'climbing': ('more', 'climbing', 'climbing walls'),
    'climbing_adventure': ('more', 'ropes course', 'ropes courses'),
    'archery': ('more', 'archery range', 'archery ranges'),
    'shooting': ('more', 'shooting range', 'shooting ranges'),
    'ice': ('more', 'ice rink', 'ice rinks'),
    'ice_skating': ('more', 'ice rink', 'ice rinks'),
    'ice_hockey': ('more', 'ice rink', 'ice rinks'),
    'bowling': ('more', 'bowling alley', 'bowling alleys'),
    '10pin': ('more', 'bowling alley', 'bowling alleys'),
    'karting': ('more', 'go-kart track', 'go-kart tracks'),
    'axe_throwing': ('more', 'axe throwing', 'axe throwing'),
    'trampoline': ('more', 'trampoline park', 'trampoline parks'),
    'fitness_station': ('more', 'outdoor fitness station', 'outdoor fitness stations'),
}
# places that are one activity whatever their sport tag says
LEISURE = {'golf_course': 'golf', 'miniature_golf': 'miniature_golf', 'disc_golf_course': 'disc_golf', 'ice_rink': 'ice',
           'bowling_alley': 'bowling', 'axe_throwing': 'axe_throwing', 'trampoline_park': 'trampoline', 'fitness_station': 'fitness_station'}
GROUNDS = {'pitch', 'track', 'practice_pitch', 'sports_centre', 'sports_hall', 'court_area', *LEISURE}
CLOSED = {'private', 'no', 'residents', 'resident'}
OPEN = {'yes', 'public', 'permissive'}
BUSINESS = {'golf', 'miniature_golf', 'driving_range', 'ice', 'bowling', 'axe_throwing', 'trampoline', 'karting', 'climbing', 'roller_skating'}

GONE = re.compile(r'\(closed\)|^former\b|\babandoned\b', re.I)
# a hole, tee or basket somebody mapped with the sport's tag: part of a course, not one
HOLE = re.compile(r'^((hole|tee|basket)\s*)?#?\d+\s*[a-z]?$|^(start|finish|practice( basket| area)?|warm ?up)$', re.I)
# mapped as a golf course, but somewhere to hit balls indoors or at targets
RANGES = {'topgolf', 'x golf'}


def site_kind(t):
    """What sort of place an area is, or None when it cannot be the home of a court."""
    a, l, u = t.get('amenity'), t.get('leisure'), t.get('landuse')
    if a in ('school', 'kindergarten') or u == 'education':
        return 'school'
    if a in ('university', 'college'):
        return 'campus'
    if a == 'place_of_worship' or u == 'religious':
        return 'church'
    if l in ('park', 'recreation_ground', 'nature_reserve', 'dog_park') or u == 'recreation_ground':
        return 'park'
    if l in ('sports_centre', 'golf_course', 'stadium', 'water_park', 'fitness_centre', 'marina', 'resort', 'summer_camp', 'miniature_golf', 'disc_golf_course') or a in ('community_centre', 'social_centre'):
        return 'club' if l != 'stadium' else 'stadium'
    if u == 'residential':
        return 'housing'
    return None


def sports_of(t):
    """The sports one shape is for."""
    l = t.get('leisure')
    if t.get('golf') == 'driving_range':
        return ['driving_range']
    if l in LEISURE:
        return [LEISURE[l]]
    if l not in GROUNDS or t.get('disc_golf') or t.get('golf'):
        return []
    found = [s.strip() for s in (t.get('sport') or '').split(';')]
    return list(dict.fromkeys(s for s in found if s in SPORTS and s != 'golf' or s == 'golf' and l == 'sports_centre'))


def verdict(sport, t, site):
    """Why a shape is left out, or None to keep it."""
    name = t.get('name')
    if GONE.search(name or ''):
        return 'closed'
    if sport == 'golf' and t.get('leisure') == 'golf_course' and not name:
        return 'no name'
    if sport == 'driving_range' and site and re.search(r'disc golf', site['name'] or '', re.I):
        return 'disc golf practice'
    return None


def standing(sport, t, site):
    """'private', 'unknown' or '' for a shape: what its label must say about who may play."""
    access = t.get('access')
    if sport == 'golf' and t.get('leisure') == 'golf_course':
        return ''  # a private golf club says so on its card
    if access in CLOSED:
        return 'private'
    if access in OPEN or access in ('customers', 'members') or t.get('name') or sport in BUSINESS:
        return ''
    return 'unknown' if site is None or site['kind'] == 'housing' else ''


def who(sport, tags, kind, place=None):
    """Who may play, only as far as the map says."""
    a = {t.get('access') for t in tags} - {None}
    if a & CLOSED:
        return 'Private club' if sport == 'golf' else 'Marked private'
    if a & {'members'}:
        return 'Members only'
    if a & {'customers'} and kind != 'school':
        return 'For customers'
    if a and a <= OPEN:
        return 'Open to the public'
    if kind == 'club' and sport != 'golf' and re.search(r'\bclub\b', place or '', re.I):
        return 'At a club: may be members only'
    return {'school': 'At a school: may be closed to the public', 'campus': 'On a campus: may be closed to the public',
            'church': 'At a church: ask first'}.get(kind)


def metres(a, b):
    return math.hypot((a['lon'] - b['lon']) * math.cos(math.radians(a['lat'])), a['lat'] - b['lat']) * 111_200


def common(tags, key):
    """A tag's value when every shape that has it agrees."""
    v = {t[key] for t in tags if t.get(key)}
    return v.pop() if len(v) == 1 else None


def group(shapes):
    """Shapes {id, sport, lat, lon, area, tags, site} -> (rows, Counter of dropped shapes by reason)."""
    dropped, kept = Counter(), defaultdict(list)
    for s in shapes:
        why = verdict(s['sport'], s['tags'], s['site'])
        if why:
            dropped[why] += 1
            continue
        name = re.sub(r'^#\d+\s+', '', s['tags'].get('name') or '') or None  # "#3 Wee Golf" is a hole at Wee Golf
        if s['sport'] == 'golf' and (name or '').lower() in RANGES:
            s = {**s, 'sport': 'driving_range'}
        if s['sport'] == 'disc_golf':
            if s['site'] and re.search(r'disc golf', s['site']['name'] or '', re.I):
                name = s['site']['name']  # a hole drawn inside its own course
            elif HOLE.match(name or ''):
                name = None
        what = SPORTS[s['sport']][1]
        whole = s['tags'].get('leisure') in LEISURE or s['tags'].get('leisure') == 'sports_centre' or s['sport'] == 'skateboard'
        site = s['site'] if s['site'] and s['site']['kind'] != 'housing' else None
        # a golf or disc golf course, a rink or a bowling alley is a place by itself; a court belongs to the place it is in
        known = standing(s['sport'], s['tags'], s['site'])  # never mixed in one row
        key = ('own', name, known) if whole and name else ('site', site['id'], known) if site else ('own', name, known) if name else ('near', '', known)
        for g in kept[(what, key)]:
            if key[0] == 'site' or any(metres(s, o) <= (1500 if key[0] == 'own' else 150) for o in g):
                g.append(s)
                break
        else:
            kept[(what, key)].append([s])
    # loose holes beside a course that has a name are that course's
    courses = [g[0] for (what, key), groups in kept.items() if what == 'disc golf course' and key[0] == 'own' for g in groups]
    rows = []
    for (what, key), groups in kept.items():
        if what == 'disc golf course' and key[0] != 'own':
            theirs = [g for g in groups if any(metres(g[0], c) <= 1500 for c in courses)]
            dropped['part of a named course'] += sum(map(len, theirs))
            groups = [g for g in groups if g not in theirs]
        for g in groups:
            tags, site = [s['tags'] for s in g], g[0]['site'] if g[0]['site'] and g[0]['site']['kind'] != 'housing' else None
            topic, one, many = SPORTS[g[0]['sport']]
            place = key[1] if key[0] == 'own' else site['name'] if site else None  # an unnamed park gives a plain name
            single = topic in ('golf', 'discgolf') or g[0]['sport'] in BUSINESS or one in ('skate park', 'running track')
            n = 1 if single else len(g)
            title = one if n == 1 else many
            if key[0] == 'own' and (place.lower() in RANGES or re.search(re.escape(one.split()[0]), place, re.I) or one == 'golf course' and not place.endswith('Country Club')):
                label = place
            elif one == 'disc golf course' and place and place.endswith('Course'):
                label = f'{place} (disc golf)'
            else:
                label = f'{place} {title}' if place else title[0].upper() + title[1:]
            if key[2]:
                label += {'private': ' (marked private)', 'unknown': ' (access unknown)'}[key[2]]
            row = {'id': min(s['id'] for s in g), 'topic': topic, 'type': one[0].upper() + one[1:], 'name': label,
                   'lat': round(sum(s['lat'] for s in g) / len(g), 5), 'lon': round(sum(s['lon'] for s in g) / len(g), 5)}
            more = {'count': None if single else n, 'at': site['name'] if site and site['name'] != place else None,
                    'access': 'Unknown: may be private' if key[2] == 'unknown' else who(g[0]['sport'], tags, site['kind'] if site else None, site['name'] if site else None), 'surface': common(tags, 'surface'),
                    'lit': common(tags, 'lit'), 'holes': common(tags, 'holes'), 'par': common(tags, 'par'),
                    'website': common(tags, 'website')}
            if not (more['holes'] or '1').isdigit():
                more['holes'] = None
            rows.append({**row, **{k: v for k, v in more.items() if v is not None}})
    return sorted(rows, key=lambda r: (r['topic'], r['name'].lower(), r['id'])), dropped


def read(path, b):
    import osmium
    import shapely
    from school_fields import GROUNDS as SHARED
    wkb, sites, shapes, buildings, newest = osmium.geom.WKBFactory(), [], [], [], ''
    keep = ('name', 'access', 'leisure', 'surface', 'lit', 'holes', 'par', 'website')
    # only the tags site_kind() and sports_of() read: every farm field in two states has a landuse
    flt = osmium.filter.TagFilter(
        *(('leisure', v) for v in GROUNDS | {'park', 'recreation_ground', 'nature_reserve', 'dog_park', 'golf_course', 'stadium', 'water_park', 'fitness_centre', 'marina', 'resort', 'summer_camp'}),
        *(('amenity', v) for v in ('school', 'kindergarten', 'university', 'college', 'place_of_worship', 'community_centre', 'social_centre')),
        *(('landuse', v) for v in ('education', 'religious', 'recreation_ground', 'residential')), ('golf', 'driving_range'), ('building', 'school'))
    def near(at):  # the extract can cover whole states: skip what is off the map before any slow work
        return b['south'] - 0.05 <= at.lat <= b['north'] + 0.05 and b['west'] - 0.05 <= at.lon <= b['east'] + 0.05

    for o in osmium.FileProcessor(path).with_locations().with_areas(flt).with_filter(flt):
        if o.is_node():
            if not near(o.location):
                continue
        elif not o.is_area() or not any(near(n.location) for ring in o.outer_rings() for n in ring if n.location.valid()):
            continue
        t = {k.k: k.v for k in o.tags}
        newest = max(newest, f'{o.timestamp:%Y-%m-%d}')
        if o.is_node():
            geom, oid = shapely.Point(o.location.lon, o.location.lat), f'n{o.id}'
        elif o.is_area():
            try:
                geom = shapely.from_wkb(bytes.fromhex(wkb.create_multipolygon(o)))
            except RuntimeError:  # a broken outline
                continue
            oid = f"{'w' if o.from_way() else 'r'}{o.orig_id()}"
        else:
            continue
        at = geom.centroid
        m2 = geom.area * 111_200 ** 2 * math.cos(math.radians(at.y))
        kind = site_kind(t)
        if t.get('building') == 'school' and t.get('name'):
            buildings.append((t['name'], at))
        if kind and o.is_area() and (t.get('name') or kind in ('housing', 'park', 'school', 'campus', 'church')):
            sites.append({'id': oid, 'name': t.get('name'), 'kind': kind, 'geom': geom, 'm2': m2})
        for sport in sports_of(t):
            if b['south'] <= at.y <= b['north'] and b['west'] <= at.x <= b['east']:
                shapes.append({'id': f'{oid}-{sport}', 'oid': oid, 'sport': sport, 'lat': at.y, 'lon': at.x, 'area': m2, 'tags': {k: t[k] for k in keep if k in t}})
    for s in sites:  # school grounds without a name take the one of the school building on them
        if s['kind'] == 'school' and not s['name']:
            s['name'] = SHARED.get(s['id'], {}).get('site') or next((n for n, p in buildings if s['geom'].contains(p)), None)
    tree = shapely.STRtree([s['geom'] for s in sites])
    for s in shapes:
        inside = [sites[i] for i in tree.query(shapely.Point(s['lon'], s['lat']), predicate='within') if sites[i]['id'] != s['oid']]
        # the smallest real place it stands in, one with a name if there is one; housing only when nothing else holds it
        inside.sort(key=lambda x: (x['kind'] == 'housing', not x['name'], x['m2']))
        s['site'] = {k: inside[0][k] for k in ('id', 'name', 'kind')} if inside else None
    return shapes, newest


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--osm', required=True)
    args = ap.parse_args()
    bounds = json.loads((CITY / 'city.json').read_text(encoding='utf-8'))['bounds']
    shapes, stamp = read(args.osm, bounds)  # the newest edit seen: the extract does not carry its own date
    rows, dropped = group(shapes)
    print(f'{len(shapes)} shapes; dropped {dict(dropped)}')
    print(f'{len(rows)} sites:', dict(Counter(r["topic"] for r in rows)))
    print('courts and fields counted:', dict(sum((Counter({r["type"]: r.get("count", 1)}) for r in rows), Counter())))
    head = {'asOf': stamp, 'from': 'OpenStreetMap contributors (https://www.openstreetmap.org/copyright)', 'licence': 'ODbL-1.0'}
    body = ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows)
    out = CITY / 'play' / 'play.json'
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(head, ensure_ascii=False)[:-1] + ',"places":[\n' + body + '\n]}\n', encoding='utf-8', newline='\n')
    print(f'wrote {out} ({out.stat().st_size // 1024} KB), OpenStreetMap as of {stamp}')


if __name__ == '__main__':
    main()
