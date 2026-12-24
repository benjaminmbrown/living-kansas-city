"""Bake cities/kansas-city/play/trails.json: mountain bike trails as lines, with their ratings and rules.

    python3 cities/kansas-city/bake/trails.py

The lines and names are OpenStreetMap's, asked for by way id from the Overpass API. The ratings, the one-way directions and who may
use each trail were read by hand from the trail builder's own map (Urban Trail Co, "Martin City Downhill Trail System") and its status page on
2026-12-24, after laying the OpenStreetMap lines over that map to match them; nothing was traced from it. A trail that map does not show
keeps OpenStreetMap's IMBA rating. Standard library only. To add a trail system, add its ways to TRAILS.
"""
import json, math, sys, time, urllib.parse, urllib.request
from datetime import date
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'play' / 'trails.json'
API = 'https://overpass-api.de/api/interpreter'
DH = 'https://rainoutline.com/search/extension/9132040204/32'  # Urban Trail Co's status line, Martin City Downhill
UTC = 'https://urbantrailco.com/status/'
ONE, BIKES, ALL = 'One way, downhill', 'Bicycles only', 'Bicycles and hikers'
# way id -> rating (None: from OpenStreetMap), direction, who may use it, trail system, status page; an optional name when two ways share one
TRAILS = {
    1442943341: ('Easy', None, ALL, 'Martin City Downhill', DH),
    1442943342: ('Difficult', ONE, BIKES, 'Martin City Downhill', DH),
    1442943344: ('Challenging', ONE, BIKES, 'Martin City Downhill', DH),
    1442943345: ('Challenging', None, BIKES, 'Martin City Downhill', DH),
    1442943346: ('Very difficult', None, BIKES, 'Martin City Downhill', DH),
    1442943343: (None, None, ALL, 'Martin City Downhill', DH),
    1442943335: ('Easy', None, ALL, 'Martin City Downhill', DH, 'River Trail, south to the downhill trails'),
    728931838: ('Easy', None, ALL, 'Blue River trails', UTC),
    728931839: ('Very difficult', None, ALL, 'Blue River trails', UTC),
    728933828: (None, None, ALL, 'Blue River trails', UTC, 'Wagon connector'),
}
PARKING = 3301790604
IMBA = {'0': 'Very easy', '1': 'Easy', '2': 'Challenging', '3': 'Difficult', '4': 'Very difficult'}

def metres(a, b): return math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))
def thin(p, tol=2.0):
    """Douglas-Peucker, in metres."""
    if len(p) < 3: return p
    k = 111320 * math.cos(math.radians(p[0][0])); q = [((lo - p[0][1]) * k, (la - p[0][0]) * 111200) for la, lo in p]; (bx, by) = q[-1]; L = math.hypot(bx, by)
    d = [abs(x * by - y * bx) / L if L > 1e-6 else math.hypot(x, y) for x, y in q]; i = max(range(len(d)), key=d.__getitem__)
    return thin(p[:i + 1], tol)[:-1] + thin(p[i:], tol) if d[i] > tol else [p[0], p[-1]]
def ask(q):
    for n in range(4):
        try: return json.load(urllib.request.urlopen(urllib.request.Request(API, urllib.parse.urlencode({'data': q}).encode(), {'User-Agent': 'open-data-client/1.0'}), timeout=40))
        except Exception as e: print('retry:', e, file=sys.stderr); time.sleep(5)
    sys.exit('OpenStreetMap did not answer')

d = ask(f"[out:json][timeout:30];(way(id:{','.join(map(str, TRAILS))});node({PARKING}););out tags geom;")
got = {x['id']: x for x in d['elements']}; missing = [w for w in [*TRAILS, PARKING] if w not in got]
if missing: sys.exit(f'gone from OpenStreetMap: {missing}')
rows = []
for w, (rating, way, who, system, url, *name) in TRAILS.items():
    x = got[w]; t = x['tags']; p = [[g['lat'], g['lon']] for g in x['geometry']]; rating = rating or IMBA[t['mtb:scale:imba']]
    if not name and not t.get('name'): sys.exit(f'way {w} has no name')
    rows.append({'id': f'w{w}', 'name': name[0] if name else t['name'], 'rating': rating, 'direction': way, 'who': who, 'system': system, 'metres': round(sum(metres(a, b) for a, b in zip(p, p[1:]))), 'url': url, 'path': [[round(a, 6), round(b, 6)] for a, b in thin(p)]})
k = got[PARKING]
rows.append({'id': f'n{PARKING}', 'name': 'Parking for the Martin City trails', 'parking': True, 'system': 'Brown Athletic Field', 'url': DH, 'lat': round(k['lat'], 6), 'lon': round(k['lon'], 6)})
head = json.dumps({'asOf': str(date.today()), 'from': 'OpenStreetMap contributors (https://www.openstreetmap.org/copyright)', 'licence': 'ODbL-1.0'})
OUT.write_text(head[:-1] + ',"trails":[\n' + ',\n'.join(json.dumps({a: b for a, b in r.items() if b is not None}, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]}\n', encoding='utf8')
print(len(rows), 'rows', OUT.stat().st_size, 'bytes'); [print(' ', r['name'], '|', r.get('rating'), '|', r.get('metres'), 'm,', len(r.get('path', [])), 'points') for r in rows]
