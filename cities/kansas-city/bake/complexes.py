"""Bake cities/kansas-city/play/complexes.json: sports complexes field by field, with their restrooms, playgrounds and parking.

    python3 cities/kansas-city/bake/complexes.py

Outlines and positions are OpenStreetMap's, asked for by id from the Overpass API. Field numbers are OpenStreetMap's too, and were checked by eye
against each complex's own map on 2026-12-24. Which building has restrooms or concessions, which lot serves which fields and what the
areas are called were read by hand from those maps. What OpenStreetMap does not have yet is a point in SPOTS, without an outline and marked
approximate. Heritage Park was checked against the park district's maps of 2012 (whole park) and 2021 (soccer), and Kenneth Road and Martin City
against Jackson County's maps of Blue River Parkway, which number no fields: those are listed without a number rather than given one.
Standard library only.
"""
import json, math, sys, time, urllib.parse, urllib.request
from datetime import date
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'play' / 'complexes.json'
API = 'https://overpass-api.de/api/interpreter'
BV = {'at': 'Blue Valley Recreation Sports Complex', 'url': 'https://www.bluevalleyrec.org/sports-complex-in-overland-park/'}
OP = {'at': 'Scheels Overland Park Soccer Complex', 'url': 'https://www.opkansas.org/recreation-fun/sports-facilities/scheels-overland-park-soccer-complex/'}
HP = {'at': 'Heritage Park', 'url': 'https://www.jcprd.com/facilities/facility/details/Heritage-Park-22'}
COUNTY = 'https://www.makeyourdayhere.com/Facilities/Blue-River-Parkway'
KR = {'at': 'Kenneth Road Soccer Complex, Blue River Parkway', 'url': COUNTY}
MC = {'at': 'Martin City Sports Complex, Blue River Parkway', 'url': COUNTY}
# how OpenStreetMap names a field there, and how the card does
SAID = {BV['at']: ('F{}', 'Field {}, Blue Valley'), OP['at']: ('{}', 'Field {}, Scheels'), HP['at']: ('Field {}', '{} field {}, Heritage Park')}
BALL, SOC, FOOT = 'Baseball & softball field', 'Soccer field', 'Football field'
# area -> colour, then id -> field number
FIELDS = [
    (BV, BALL, 'North fields', '#3fae5a', {'w134841570': 18, 'w134841545': 19, 'w134841556': 20, 'w134841561': 21, 'w134841557': 22, 'w134841547': 23, 'w83021980': 24, 'w83038861': 25}),
    (BV, BALL, 'Main fields', '#4a86d8', {'r14332644': 5, 'r14332643': 6, 'r14332642': 7, 'r14332641': 8, 'r14332638': 9, 'r14332637': 10, 'r14332640': 11, 'r14332639': 12}),
    (BV, BALL, 'West fields', '#e0922a', {'r14329794': 13, 'r14329795': 14, 'r14329796': 15}),
    (BV, BALL, 'Community park fields', '#d84f4f', {'r14319595': 16, 'r14319594': 17}),
    (BV, BALL, 'East fields', '#9a5fd0', {'r14337411': 2}),
    (OP, SOC, 'Pod A', '#3f9a5f', {'w195232389': 1, 'w195232393': 2, 'w195232398': 3, 'w195232392': 4}),
    (OP, SOC, 'Pod B', '#3f9a5f', {'w195232391': 5, 'w195232390': 6, 'w195232394': 7, 'w195232396': 8, 'w195232397': 9}),
    (OP, SOC, 'Pod C', '#3f9a5f', {'w195233107': 10, 'w195233105': 11, 'w195233097': 12}),
    (HP, SOC, 'Heritage Soccer Park', '#3f9a5f', {'w254373557': 1, 'w254373564': 2, 'w254373572': 3, 'w254373559': 4, 'w254373576': 5, 'w254373561': 6, 'w254373554': 7, 'w173553395': 8, 'w173553398': 9, 'w173553394': 10, 'w173553400': 11,
        'w254373569': 12, 'w254373584': 13, 'w922181953': 14, 'w173553403': 15, 'w173553393': 16, 'w173553390': 17, 'w173553404': 18}),
    (HP, FOOT, 'Football complex', '#e0922a', {'w173553399': 1, 'w173553396': 2, 'w1319993635': '2A', 'w173553405': 3, 'w173553401': 4, 'w173553391': 5, 'w173553402': 6, 'w173553406': 7, 'w173553392': 8, 'w173553407': 9, 'w526003069': 10}),
    (HP, 'Softball field', 'Softball complex', '#4a86d8', {'w133113979': 'A', 'w133113974': 'B', 'w133113975': 'C', 'w133113978': 'D'}),
    (KR, SOC, 'North side, on the old polo fields', '#3f9a5f', dict.fromkeys(['w555523199', 'w555523200', 'w555523201', 'w555523202', 'w555523195', 'w555523196', 'w555523197', 'w555523198'])),
    (KR, SOC, 'South side, by the entrance', '#3f9a5f', dict.fromkeys(['w555523194', 'w555523193', 'w555523192', 'w555523191'])),
    (MC, BALL, '140th Street and Holmes Road', '#4a86d8', dict.fromkeys(['w133114337', 'w133114321', 'w133114323', 'w133114326'])),
]
RC, REST, PLAY, PARK, FOOD, DOG = 'Restrooms and concessions', 'restroom', 'playground', 'P', 'coffee', 'pin'
# id -> complex, name, marker, what is there
THINGS = {
    'w563917282': (BV, f'{RC}, fields 22 to 25', REST, RC), 'w563917284': (BV, f'{RC}, fields 18 to 21', REST, RC), 'w318900107': (BV, f'{RC}, north entrance', REST, RC),
    'w321691181': (BV, f'{RC}, fields 5 to 8', REST, RC), 'w321691180': (BV, f'{RC}, fields 9 to 12', REST, RC), 'w1000189339': (BV, f'{RC}, fields 13 to 15', REST, RC),
    'w1000188939': (BV, f'{RC}, fields 16 and 17', REST, RC), 'w554548087': (BV, f'{RC}, fields 2 to 4', REST, RC),
    'w886042354': (BV, 'Playground, main fields', PLAY, None), 'w874446981': (BV, 'Playground, east fields', PLAY, None), 'w1076218559': (BV, 'Climbing rocks, west fields', PLAY, None),
    'w318900151': (BV, 'Parking for fields 18 to 29', PARK, None), 'r14329703': (BV, 'Parking for fields 13 to 15', PARK, None), 'r14323190': (BV, 'Parking for fields 16 and 17', PARK, None),
    'w544682198': (OP, 'Scheels Field House', REST, 'Restrooms, concessions, first aid and AED'), 'n5517618174': (OP, f'{RC}, Pod B', REST, 'Restrooms, concessions and AED'), 'n3791378460': (OP, f'{RC}, Pod C', REST, 'Restrooms, concessions and AED'),
    'w544682205': (OP, 'Playground, Pod A', PLAY, None), 'w375794594': (OP, 'Playground, Pod C', PLAY, None), 'w875902759': (OP, 'Playground, south lot', PLAY, None),
    'r14321549': (OP, 'Parking Lot A', PARK, None), 'r14319959': (OP, 'Parking Lot B', PARK, None), 'r14319960': (OP, 'Parking Lot B, north end', PARK, None), 'r14319598': (OP, 'Parking Lot C', PARK, None), 'r14321552': (OP, 'Parking Lot D', PARK, None), 'r14323051': (OP, 'South parking lot', PARK, None),
    'n4795930625': (HP, 'Restrooms, soccer park', REST, 'Restrooms'), 'n4795930624': (HP, 'Concessions, soccer park', FOOD, None), 'w288721937': (HP, 'Concessions, softball complex', FOOD, None),
    'w882542744': (HP, 'Restrooms, marina', REST, 'Restrooms'), 'w150958551': (HP, 'Restrooms, shelters 2 and 3', REST, 'Restrooms'), 'w254559539': (HP, 'Restrooms, shelter 4', REST, 'Restrooms'), 'w254559535': (HP, 'Restrooms, shelters 6 and 7', REST, 'Restrooms'),
    'w882542749': (HP, 'Restrooms, shelters 9 and 10', REST, 'Restrooms'), 'w1319993638': (HP, 'Restrooms, off-leash dog area', REST, 'Restrooms'),
    'w882542747': (HP, 'Playground, shelter 1', PLAY, None), 'w882542742': (HP, 'Playground, shelters 2 and 3', PLAY, None), 'w254356237': (HP, 'Playground, shelters 9 and 10', PLAY, None),
    **{i: (HP, f'Shelter {n}, Heritage Park', f'S{n}', None) for i, n in {'w882542746': 1, 'w882542743': 2, 'w882542740': 3, 'w254559534': 4, 'w254559542': 5, 'w882542750': 6, 'w254356240': 7, 'w254362687': 8, 'w254356249': 9, 'w254356248': 10, 'w882542751': 11}.items()},
    'w254357417': (HP, 'MACTA Equestrian Area', DOG, None), 'w254357706': (HP, 'White Fox Manor Equestrian Area', DOG, 'For White Fox Manor boarders'),
    'w253124582': (HP, 'Off-leash dog area, Heritage Park', DOG, None), 'w1394544716': (HP, 'Small dog area, Heritage Park', DOG, None),
    'w1319991871': (HP, 'Parking Lots A and B, soccer park', PARK, None), 'w1319991870': (HP, 'Parking Lot C, soccer park', PARK, None), 'w1319991869': (HP, 'Parking Lot D, soccer park', PARK, None), 'w1319991868': (HP, 'Parking Lot E, soccer park', PARK, None),
    'w1319991875': (HP, 'Parking Lot F, soccer park', PARK, None), 'w1319991874': (HP, 'Parking Lot G, soccer park', PARK, None), 'w1319991873': (HP, 'Parking Lot H, soccer park', PARK, None), 'w1319991872': (HP, 'Parking Lot I, soccer park', PARK, None),
    'w254365774': (HP, 'Parking, football complex', PARK, None), 'w254356251': (HP, 'Parking, softball complex', PARK, None), 'w254559538': (HP, 'Horse trailer parking, Heritage Park', PARK, None),
    'w555523189': (KR, 'Parking, north side of Kenneth Road complex', PARK, None), 'w555523190': (KR, 'Parking, Kenneth Road complex', PARK, None),
}
# disc golf holes: number -> its throwing lines, tee to basket (holes 2 and 7 have two; the marker stands at the first one's basket)
HOLES = [(HP, 'Disc golf course', '#b0568f', {1: ['w954332540'], 2: ['w954332543', 'w954335488'], 3: ['w954332545'], 4: ['w954332547'], 5: ['w954332549'], 6: ['w954332551'], 7: ['w954332553', 'w954335487'], 8: ['w954332555'], 9: ['w954332557'], 10: ['w954332559'], 11: ['w954332561'], 12: ['w954332563'], 13: ['w954332565'], 14: ['w954332567'], 15: ['w954332569'], 16: ['w954332570'], 17: ['w954332572'], 18: ['w954332574']})]
# not in OpenStreetMap on 2026-12-24: id, complex, name, marker, type, area, colour, lat, lon, what is there
SPOTS = [
    *[(f'bv-f{n}', BV, f'Field {n}, Blue Valley', f'F{n}', BALL, a, c, la, lo, None) for n, a, c, la, lo in [
        (3, 'East fields', '#9a5fd0', 38.87977, -94.68747), (4, 'East fields', '#9a5fd0', 38.87890, -94.68744),
        (26, 'North fields', '#3fae5a', 38.88297, -94.69287), (27, 'North fields', '#3fae5a', 38.88315, -94.69205), (28, 'North fields', '#3fae5a', 38.88248, -94.69174), (29, 'North fields', '#3fae5a', 38.88225, -94.69260)]],
    ('bv-rc26', BV, f'{RC}, fields 26 to 29', REST, 'Restrooms', None, None, 38.88272, -94.69229, RC),
    ('bv-vb', BV, 'Volleyball, north fields', 'VB', 'Volleyball court', 'North fields', '#2a9d8f', 38.88327, -94.69338, None),
    ('bv-pg22', BV, 'Playground by field 22', PLAY, 'Playground', None, None, 38.88242, -94.69362, None), ('bv-pg18', BV, 'Playground by field 18', PLAY, 'Playground', None, None, 38.88185, -94.69389, None),
    ('bv-p5', BV, 'Parking for fields 5 to 12', PARK, 'Parking', None, None, 38.87968, -94.69247, None), ('bv-p2', BV, 'Parking for fields 2 to 4', PARK, 'Parking', None, None, 38.87950, -94.68882, None),
]
TYPE = {REST: 'Restrooms', PLAY: 'Playground', PARK: 'Parking', FOOD: 'Concessions', DOG: 'Off-leash dog area'}  # any other mark is a picnic shelter's

K = 111320 * math.cos(math.radians(38.88)); M = 111200
def thin(p, tol):
    """Douglas-Peucker, in metres."""
    if len(p) < 3: return p
    q = [((lo - p[0][1]) * K, (la - p[0][0]) * M) for la, lo in p]; bx, by = q[-1]; L = math.hypot(bx, by)
    d = [abs(x * by - y * bx) / L if L > 1e-6 else math.hypot(x, y) for x, y in q]; i = max(range(len(d)), key=d.__getitem__)
    return thin(p[:i + 1], tol)[:-1] + thin(p[i:], tol) if d[i] > tol else [p[0], p[-1]]
def ring(x):
    """The outer ring of a way or multipolygon, joined end to end and closed."""
    parts = [[(g['lat'], g['lon']) for g in x['geometry']]] if x['type'] == 'way' else [[(g['lat'], g['lon']) for g in m['geometry']] for m in x['members'] if m['role'] == 'outer']
    r = parts.pop(0)
    while parts:
        n = next((i for i, q in enumerate(parts) if r[-1] in (q[0], q[-1])), None)
        if n is None: break
        q = parts.pop(n); r += (q if q[0] == r[-1] else q[::-1])[1:]
    if r[0] != r[-1]: sys.exit(f"{x['type']} {x['id']} is not a closed ring")
    return r
def middle(r):
    a = cx = cy = 0; o = r[0]; q = [(p[1] - o[1], p[0] - o[0]) for p in r]
    for (x0, y0), (x1, y1) in zip(q, q[1:]): w = x0 * y1 - x1 * y0; a += w; cx += (x0 + x1) * w; cy += (y0 + y1) * w
    return o[0] + cy / (3 * a), o[1] + cx / (3 * a)
def ask(q):
    for n in range(4):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(API, urllib.parse.urlencode({'data': q}).encode(), {'User-Agent': 'open-data-client/1.0'}), timeout=60))
        except Exception as e: print('retry:', e, file=sys.stderr); time.sleep(8)
    sys.exit('OpenStreetMap did not answer')

ids = [i for f in FIELDS for i in f[4]] + list(THINGS) + [i for h in HOLES for w in h[3].values() for i in w]
kinds = {'w': 'way', 'r': 'rel', 'n': 'node'}
d = ask('[out:json][timeout:50];(' + ''.join(f"{v}(id:{','.join(i[1:] for i in ids if i[0] == k)});" for k, v in kinds.items()) + ');out geom;')
got = {x['type'][0] + str(x['id']): x for x in d['elements']}; missing = [i for i in ids if i not in got]
if missing: sys.exit(f'gone from OpenStreetMap: {missing}')
pt = lambda la, lo: {'lat': round(la, 6), 'lon': round(lo, 6)}
rows = []
for c, kind, area, colour, some in FIELDS:
    for i, n in some.items():
        x = got[i]; t = x['tags']; r = ring(x); mark = ('goal' if kind == SOC else 'ballfield') if n is None else f'F{n}' if c is BV else str(n)
        said, card = SAID.get(c['at'], (None, None)); want = said.format(n) if said else None
        if t.get('name') != want: sys.exit(f"{i} is {t.get('name')!r} in OpenStreetMap, not {want!r}")
        rows.append({'id': i, 'name': f"{kind}, {c['at'].split(',')[0]}" if n is None else card.format(kind.split()[0], n) if c is HP else card.format(n), 'unnumbered': n is None or None, 'mark': mark, 'type': kind, 'area': area, 'color': colour, **c, **pt(*middle(r)), 'halves': f'{n}N and {n}S' if c is OP else None,
                     'surface': {'artificial_turf': 'Artificial turf', 'grass': 'Grass'}.get(t.get('surface')), 'lit': t.get('lit') == 'yes' or None, 'path': [[round(a, 6), round(b, 6)] for a, b in thin(r[:len(r) // 2 + 1], 1)[:-1] + thin(r[len(r) // 2:], 1)]})
for c, area, colour, holes in HOLES:
    for n, ways in holes.items():
        if any(got[i]['tags'].get('name') != str(n) for i in ways): sys.exit(f'disc golf hole {n} has another name in OpenStreetMap')
        lines = [[(g['lat'], g['lon']) for g in got[i]['geometry']] for i in ways]; feet = [round(sum(math.hypot((b[0] - a[0]) * M, (b[1] - a[1]) * K) for a, b in zip(q, q[1:])) * 3.2808 / 10) * 10 for q in lines]
        rows.append({'id': ways[0], 'name': f"Disc golf hole {n}, {c['at']}", 'mark': str(n), 'type': 'Disc golf hole', 'area': area, 'color': colour, **c, **pt(*lines[0][-1]), 'feet': sorted(feet), 'paths': [[[round(a, 6), round(b, 6)] for a, b in thin(q, 1)] for q in lines]})
for i, (c, name, mark, has) in THINGS.items():
    x = got[i]; rows.append({'id': i, 'name': name, 'mark': mark, 'type': 'Equestrian area' if 'Equestrian' in name else TYPE.get(mark, 'Picnic shelter'), **c, **(pt(x['lat'], x['lon']) if i[0] == 'n' else pt(*middle(ring(x)))), 'has': has})
for i, c, name, mark, kind, area, colour, la, lo, has in SPOTS:
    rows.append({'id': i, 'name': name, 'mark': mark, 'type': kind, 'area': area, 'color': colour, **c, **pt(la, lo), 'has': has, 'approximate': True})
head = json.dumps({'asOf': str(date.today()), 'from': 'OpenStreetMap contributors (https://www.openstreetmap.org/copyright)', 'licence': 'ODbL-1.0'})
OUT.write_text(head[:-1] + ',"places":[\n' + ',\n'.join(json.dumps({a: b for a, b in r.items() if b is not None}, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]}\n', encoding='utf8')
print(len(rows), 'places', OUT.stat().st_size, 'bytes,', sum('path' in r for r in rows), 'outlined')
