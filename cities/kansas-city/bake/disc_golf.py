"""Bake cities/kansas-city/play/disc_golf.json and disc_courses.json: disc golf courses hole by hole.

    .geo/venv-world/bin/python cities/kansas-city/bake/disc_golf.py --osm .geo/kansas-city/osm/region.osm.pbf

Two sources. COUNTY holds the courses of the Johnson County Park & Recreation District: the tees and baskets were computed from the coordinates
inside the district's own course maps (GeoPDF), and which basket belongs to which tee was read by eye. They lie within about 2 m of OpenStreetMap's
points where both have the same tee or basket. The rest is OpenStreetMap's, by id. Heritage Park is in complexes.py.

A hole's line is straight from tee to basket unless OpenStreetMap maps its bends. Where a map has no line, none is drawn and the card says what is
missing; where a map gives no number, none is given. Lengths on the district's
holes are those printed on its maps, which follow the bends. disc_courses.json has the courses with none
of play.json or venues.json within 300 m of a hole: run it after play.py and venues.py. Needs osmium.
"""
import argparse, json, math, re
from pathlib import Path
import osmium

PLAY = Path(__file__).resolve().parent.parent / 'play'
K = 111320 * math.cos(math.radians(38.98)); M = 111200
far = lambda a, b: math.hypot((a[0] - b[0]) * M, (a[1] - b[1]) * K)
long = lambda p: sum(far(a, b) for a, b in zip(p, p[1:]))
SCHOOL = 'At a school: may be closed to the public'
SPOT = 'OpenStreetMap marks the spot, but not whether it is a tee or a basket'
JC = 'https://jcprd.com/DocumentCenter/View/'
KC = 'https://kcdiscgolf.org/courses/'

# course, park, page, source, day of the map; then hole -> (length printed on the map in feet, or both, tee, baskets with the one of the printed length first). None: the map has no numbers
COUNTY = [
    ('Shawnee Mission Park disc golf course', 'Shawnee Mission Park', JC + '28888/Shawnee-Mission-Park-Disc-Golf-Map', 'Johnson County Park & Recreation District course map, May 10, 2024', '2024-05-10', [
        (1, 365, (38.982513, -94.786831), [(38.982204, -94.78561), (38.982211, -94.785966), (38.982027, -94.78537)]),
        (2, 467, (38.982552, -94.785087), [(38.98253, -94.783445), (38.982459, -94.78392), (38.98255, -94.784109)]),
        (3, 355, (38.982937, -94.782892), [(38.983457, -94.781848), (38.983412, -94.782223)]),
        (4, 305, (38.984199, -94.781694), [(38.984392, -94.782734), (38.984657, -94.782903)]),
        (5, 217, (38.984887, -94.782641), [(38.984901, -94.783399), (38.984815, -94.783615)]),
        (6, 268, (38.985105, -94.783233), [(38.985827, -94.78305), (38.985996, -94.783283)]),
        (7, 362, (38.985907, -94.783623), [(38.985552, -94.78481), (38.985731, -94.784787), (38.985454, -94.785078)]),
        (8, 318, (38.985155, -94.784415), [(38.98481, -94.785448), (38.984703, -94.785605), (38.984797, -94.785775)]),
        (9, 342, (38.98472, -94.786612), [(38.985049, -94.787733), (38.984918, -94.788216), (38.98504, -94.788401)]),
        (10, 391, (38.984746, -94.788428), [(38.985099, -94.789725), (38.985161, -94.789243), (38.985257, -94.789951)]),
        (11, 396, (38.984835, -94.789799), [(38.985023, -94.791166), (38.985103, -94.790657), (38.98514, -94.79151)]),
        (12, 442, (38.984708, -94.790946), [(38.983527, -94.791288), (38.983849, -94.791428)]),
        (13, 284, (38.98306, -94.790862), [(38.983817, -94.790622), (38.983904, -94.790822), (38.984237, -94.790821)]),
        (14, 419, (38.98409, -94.790488), [(38.983024, -94.78994), (38.983216, -94.790273)]),
        (15, 251, (38.983784, -94.789897), [(38.984449, -94.790111), (38.984565, -94.790244)]),
        (16, 418, (38.984455, -94.789122), [(38.983308, -94.789126), (38.983583, -94.78924)]),
        (17, 316, (38.983355, -94.788801), [(38.983633, -94.787773), (38.983608, -94.788093), (38.983673, -94.787514)]),
        (18, 418, (38.983521, -94.78703), [(38.983045, -94.785739), (38.983077, -94.786017), (38.983259, -94.785786)]),
        (None, None, None, [(38.982439, -94.788125)]),
    ]),
    ('Art Nine disc golf course', 'Shawnee Mission Park', JC + '28888/Shawnee-Mission-Park-Disc-Golf-Map', 'Johnson County Park & Recreation District course map, May 10, 2024', '2024-05-10', [
        (None, 138, (38.981837, -94.787981), [(38.981443, -94.7881)]),
        (None, 117, (38.981331, -94.788145), [(38.98107, -94.788384)]),
        (None, 109, (38.980616, -94.788041), [(38.980541, -94.787667)]),
        (None, 140, (38.98073, -94.787601), [(38.98073, -94.787124)]),
        (None, 133, (38.980906, -94.787288), [(38.980949, -94.787757)]),
        (None, 121, (38.981209, -94.787836), [(38.981191, -94.787418)]),
        (None, 100, (38.981308, -94.787275), [(38.981031, -94.787148)]),
        (None, 117, (38.981048, -94.786887), [(38.98134, -94.786969)]),
        (None, 133, (38.981355, -94.787334), [(38.981557, -94.78771)]),
    ]),
    ('Big Bull Creek disc golf course', 'Big Bull Creek Park', JC + '7072/Big-Bull-Creek-Park-North-Map---disc-golf-course-PDF', 'Johnson County Park & Recreation District course map, October 16, 2023', '2023-10-16', [
        (1, 668, (38.769197, -94.975223), [(38.769029, -94.977559), (38.769085, -94.976503)]),
        (2, 461, (38.768663, -94.977481), [(38.768626, -94.975916), (38.768424, -94.976417)]),
        (3, 279, (38.767959, -94.976383), [(38.768223, -94.977303)]),
        (4, 513, (38.768508, -94.978522), [(38.76873, -94.980267), (38.768828, -94.979689)]),
        (5, 543, (38.768197, -94.980219), [(38.768239, -94.982113), (38.768298, -94.981283)]),
        (6, 182, (38.768602, -94.982006), [(38.768712, -94.9814)]),
        (7, 317, (38.7687, -94.980928), [(38.769359, -94.980198)]),
        (8, 430, (38.769187, -94.979865), [(38.770177, -94.97904), (38.769925, -94.979322)]),
        (9, 321, (38.770252, -94.979582), [(38.770467, -94.980635), (38.770272, -94.980469)]),
        (10, 619, (38.770553, -94.981133), [(38.769018, -94.982047), (38.769979, -94.981522), (38.770062, -94.981332)]),
        (11, 357, (38.770088, -94.981754), [(38.770992, -94.981266), (38.771007, -94.981481)]),
        (12, 408, (38.77137, -94.981289), [(38.772453, -94.981442), (38.772241, -94.981273)]),
        (13, 368, (38.772726, -94.981262), [(38.77245, -94.980021), (38.772359, -94.980728)]),
        (14, 641, (38.772046, -94.980109), [(38.771186, -94.978147), (38.771556, -94.979098)]),
        (15, 547, (38.770861, -94.978776), [(38.77122, -94.98064), (38.771227, -94.980054)]),
        (16, 450, (38.770626, -94.980047), [(38.770526, -94.978468), (38.770585, -94.978905)]),
        (17, 609, (38.769691, -94.97904), [(38.769845, -94.976952), (38.769908, -94.977771)]),
        (18, 636, (38.770931, -94.977491), [(38.769848, -94.975745), (38.770438, -94.976606)]),
    ]),
    ('Lexington Lake Park disc golf course', 'Lexington Lake Park', JC + '47007/Lexington-Lake-Park---DiscGolf', 'Johnson County Park & Recreation District course map, December 20, 2023', '2023-12-20', [
        (None, (214, 216), (38.968237, -95.002886), [(38.968738, -95.002495), (38.968751, -95.002704)]),
        (None, (146, 142), (38.968809, -95.002352), [(38.969153, -95.0023), (38.969156, -95.002118)]),
        (None, (221, 269), (38.969356, -95.002029), [(38.969948, -95.001954), (38.970047, -95.002206)]),
        (None, (208, 214), (38.97023, -95.002608), [(38.970347, -95.00195), (38.970546, -95.002014)]),
        (None, (288, 363), (38.970784, -95.001894), [(38.970804, -95.002901), (38.970625, -95.003114)]),
        (None, (186, 264), (38.970417, -95.003488), [(38.969941, -95.00338), (38.969695, -95.003522)]),
        (None, (229, 384), (38.969584, -95.003785), [(38.969001, -95.003772), (38.968693, -95.003602)]),
        (None, (217, 230), (38.968873, -95.00313), [(38.968327, -95.003237), (38.96832, -95.003473)]),
        (None, (287, 325), (38.968044, -95.003274), [(38.96813, -95.00227), (38.967727, -95.002206)]),
        (None, None, None, [(38.967069, -95.003471)]),
    ]),
]
# course, park, page, how it is mapped, box (south, west, north, east)
MAPPED = [
    ('LaBenite Park disc golf course', 'LaBenite Park', KC + 'labenite', 'lines', (39.155, -94.402, 39.174, -94.382)),
    ('Hidden Valley disc golf course', 'Hidden Valley Park', KC + 'hidden-valley', 'lines', (39.162, -94.513, 39.175, -94.499)),
    ('Swope Park disc golf course', 'Swope Park', KC + 'swope', 'lines', (39.000, -94.550, 39.022, -94.528)),
    ('Legacy Park disc golf course', 'Legacy Park', None, 'lines', (38.933, -94.325, 38.953, -94.303)),
    ('Lakeside Hills disc golf course', 'Lake Olathe Park', KC + 'lakeside-hills', 'lines', (38.863, -94.877, 38.885, -94.853)),
    ('Prairie Center disc golf course', 'Prairie Center Park', KC + 'prairie-center', 'lines', (38.885, -94.860, 38.905, -94.836)),
    ('Bad Rock Creek disc golf course', 'Stocksdale Park', KC + 'bad-rock-creek', 'points', (39.225, -94.400, 39.243, -94.376)),
    ('Harmony Elementary School disc golf baskets', 'Harmony Elementary School', None, 'points', (38.866, -94.702, 38.876, -94.690)),
    ('Blue Valley West school grounds disc golf course', 'Blue Valley West school grounds', None, 'spots', (38.822, -94.697, 38.840, -94.678)),
]

pt = lambda p: {'lat': round(p[0], 6), 'lon': round(p[1], 6)}
line = lambda p: [[round(a, 6), round(b, 6)] for a, b in p]
feet = lambda ps: sorted({round(long(p) * 3.2808 / 10) * 10 for p in ps})
some = lambda n, what: f'{n} {what}' + ('s' if n > 1 else '')
slug = lambda s: re.sub(r'[^a-z0-9]+', '-', s.lower()).strip('-')


def row(course, park, url, key, number, at, **more):
    """One marker: a hole, or a basket that belongs to none."""
    name = f'Disc golf hole {number}, {course}' if number else f'Disc golf hole, {course}'
    return {'id': f'dg-{slug(course)}-{key}', 'name': name, 'unnumbered': None if number else True, 'mark': str(number or 'discgolf'), 'type': 'Disc golf hole', 'at': park, 'area': course, 'color': '#b0568f', 'url': url, **pt(at), **more}


def county():
    rows, off = [], []
    for course, park, url, source, day, holes in COUNTY:
        for i, (number, said, tee, baskets) in enumerate(holes, 1):
            if tee is None:
                rows.append({**row(course, park, url, f'b{i}', None, baskets[0], source=source, asOf=day), 'name': f'Disc golf basket, {course}', 'has': "Its map shows no tee for it", 'type': 'Disc golf basket', 'unnumbered': None}); continue
            paths = [[tee, b] for b in baskets]
            off.append((course, number, said, round(long(paths[0]) * 3.2808)))
            rows.append(row(course, park, url, number or f'h{i}', number, baskets[0], has=some(len(baskets), 'basket position'), printed=sorted(said) if isinstance(said, tuple) else [said], paths=[line(p) for p in paths], source=source, asOf=day))
    return rows, off


def read(pbf):
    """Every disc golf shape of the extract: id, tags, points; and the day of the extract, taken from the newest edit among all sports in it."""
    out = []; new = None
    for o in osmium.FileProcessor(str(pbf)).with_locations().with_filter(osmium.filter.KeyFilter('disc_golf', 'sport')):
        t = dict(o.tags); new = max(new or o.timestamp, o.timestamp)
        if o.is_relation() or not (t.get('disc_golf') or t.get('sport') == 'disc_golf'): continue
        p = [(o.location.lat, o.location.lon)] if o.is_node() else [(n.location.lat, n.location.lon) for n in o.nodes if n.location.valid()]
        if p: out.append((('n' if o.is_node() else 'w') + str(o.id), t, p))
    return out, new.date()


def number(t):
    m = re.match(r'(\d{1,2})', t.get('ref') or t.get('name') or ''); return int(m[1]) if m else None


mid = lambda p: (sum(a for a, _ in p) / len(p), sum(b for _, b in p) / len(p))


def mapped(shapes):
    rows, left = [], []
    for course, park, url, how, (s, w, n, e) in MAPPED:
        here = [x for x in shapes if s < x[2][0][0] < n and w < x[2][0][1] < e]
        kind = lambda k: [x for x in here if x[1].get('disc_golf') == k]
        tees, baskets, lines = kind('tee'), kind('basket'), kind('hole')
        if how == 'spots':  # points of the sport and no more
            rows += [{**row(course, park, url, i, None, p[0], has=f'{SPOT}. {SCHOOL}'), 'name': f'Disc golf spot, {course}', 'type': 'Disc golf spot', 'unnumbered': None} for i, t, p in here if t.get('sport') == 'disc_golf' and len(p) == 1]
            left.append((course, len(here))); continue
        baskets = [b for b in baskets if 'practice' not in (b[1].get('name') or '').lower()]
        by = {}
        for i, t, p in lines:
            k = number(t)
            if k is None:  # the number of the nearest numbered basket to its end, if one stands there
                near = min(((far(b[2][0], p[-1]), number(b[1])) for b in baskets if number(b[1])), default=(99, None)); k = near[1] if near[0] < 6 else None
            if k is None:  # or of the tee at its start
                near = min(((far(mid(b[2]), p[0]), number(b[1])) for b in tees if number(b[1])), default=(99, None)); k = near[1] if near[0] < 12 else None
            by.setdefault(k, []).append((i, p))
        for k, ps in sorted(by.items(), key=lambda q: q[0] or 99):
            for group in ([ps] if k else [[x] for x in ps]):
                rows.append(row(course, park, url, k or group[0][0], k, group[0][1][-1], has=f'{len(group)} layouts' if len(group) > 1 else None, feet=feet([p for _, p in group]), paths=[line(p) for _, p in group]))
        if how == 'lines':
            for k in sorted({number(x[1]) for x in tees} - {None} - set(by)):
                at = next(mid(p) for _, t, p in tees if number(t) == k); rows.append(row(course, park, url, k, k, at, has='Tee only: the basket is not mapped yet'))
        else:
            nums = sorted({number(x[1]) for x in tees + baskets} - {None})
            for k in nums:
                b = [x[2][0] for x in baskets if number(x[1]) == k]; t = [mid(x[2]) for x in tees if number(x[1]) == k]
                rows.append(row(course, park, url, k, k, (b or t)[0], has=(some(len(b), 'basket') + (' and ' + some(len(t), 'tee') if t else '') if b else some(len(t), 'tee')) + ' mapped, without the line of play' + (f'. {SCHOOL}' if 'School' in park else '')))
            for i, _, p in baskets:
                if number(_) is None: rows.append({**row(course, park, url, i, None, p[0], has='Basket only, without a number on the map'), 'name': f'Disc golf basket, {course}', 'type': 'Disc golf basket'})
        left.append((course, len(tees), len(baskets), len(lines), sorted(x['mark'] for x in rows if x['area'] == course)))
    return rows, left


def main():
    a = argparse.ArgumentParser(); a.add_argument('--osm', type=Path, required=True); o = a.parse_args()
    shapes, day = read(o.osm); c, off = county(); m, left = mapped(shapes); rows = c + m
    for x in off: print(*x, '' if x[2] is None or min(abs(x[3] - s) for s in (x[2] if isinstance(x[2], tuple) else (x[2],))) < 25 else '  <-- differs from the length on the map')
    for x in left: print(*x)
    ids = [r['id'] for r in rows]; assert len(ids) == len(set(ids)), [i for i in ids if ids.count(i) > 1]
    head = json.dumps({'asOf': str(day), 'from': 'OpenStreetMap contributors (https://www.openstreetmap.org/copyright), but for rows with a "source", which are read from the maps of that source', 'licence': 'ODbL-1.0 for the rows from OpenStreetMap'})
    save = lambda f, rs: (PLAY / f).write_text(head[:-1] + ',"places":[\n' + ',\n'.join(json.dumps({k: v for k, v in r.items() if v is not None}, ensure_ascii=False, separators=(',', ':')) for r in rs) + '\n]}\n', encoding='utf8')
    save('disc_golf.json', rows)
    listed = [(q['lat'], q['lon']) for f in ('play.json', 'venues.json') for q in json.loads((PLAY / f).read_text(encoding='utf8'))['places'] if q['topic'] == 'discgolf']; first = {}
    for r in rows: first.setdefault(r['area'], []).append(r)
    save('disc_courses.json', [{'id': 'dgc-' + slug(k), 'topic': 'discgolf', 'type': 'Disc golf course', 'name': k, **pt(mid([(r['lat'], r['lon']) for r in v])), 'at': v[0]['at'], 'website': v[0].get('url'), 'source': v[0].get('source'), 'asOf': v[0].get('asOf'), 'access': SCHOOL if 'School' in v[0]['at'] else None} for k, v in first.items() if not any(far((r['lat'], r['lon']), q) < 300 for r in v for q in listed)])
    print(len(rows), 'places')


if __name__ == '__main__': main()
