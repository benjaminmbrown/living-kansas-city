# /// script
# requires-python = ">=3.10"
# dependencies = ["shapely>=2.1"]
# ///
"""Bake cities/kansas-city/static/tax/kansas.json: the Kansas side's tax districts, which the state calls tax units.

    uv run cities/kansas-city/bake/kansas_tax.py

Source: 2026 Tax Units, Kansas Department of Revenue and DASC, CC0 (https://hub.kansasgis.org). It holds a code, a county and the day the county
certified the boundary; no rates, no values and nothing about owners. A code belongs to one county only, so units are told apart by STTU_KDOR.
The city and the school district are worked out here: said when nearly all of the unit's ground on the map (MOST) lies in one, and left off when it is split.
Towns are the ones the map itself uses (../areas.geojson); a unit on ground annexed since then comes out split.
Neighbors are thinned together, so a border they share stays one line. Cut at the edge of the map. Prints what was left off.
"""
import collections, json, urllib.parse, urllib.request
from datetime import datetime, timezone
from pathlib import Path
import shapely
from shapely.geometry import box, shape
from golf import pack

CITY = Path(__file__).resolve().parent.parent; B = json.loads((CITY / 'city.json').read_text(encoding='utf8'))['bounds']; MAP = box(B['west'], B['south'], B['east'], B['north'])
U = 'https://services1.arcgis.com/q2CglofYX6ACNEeu/arcgis/rest/services/2026_Tax_Units/FeatureServer/0'; YEAR = 2026; MOST = 0.97
BY = 'Kansas Department of Revenue and DASC'

def get(url, **q):
    with urllib.request.urlopen(urllib.request.Request(url + '?' + urllib.parse.urlencode(q), headers={'User-Agent': 'map-bake'}), timeout=90) as r: d = json.loads(r.read())
    if 'error' in d: raise SystemExit(f'{url}: {d["error"]}')
    return d
def rings(r):
    """A baked file's packed lines, as an area: holes are the rings inside an odd number of others."""
    g = shapely.MultiPolygon()
    for q in r:
        y = x = 0; c = []
        for i in range(0, len(q), 2): y += q[i]; x += q[i + 1]; c.append((x / 1e5, y / 1e5))
        g = shapely.symmetric_difference(g, shapely.make_valid(shapely.Polygon(c)))
    return g
def lies(g, among, tree):
    """The one name nearly all of an area lies in; '' for ground in none; None when it is split."""
    part = collections.Counter()
    for i in tree.query(g, predicate='intersects'): part[among[i][0]] += g.intersection(among[i][1]).area / g.area
    name, share = part.most_common(1)[0] if part else ('', 0)
    return name if share >= MOST else '' if sum(part.values()) <= 1 - MOST else None

def main():
    towns = [(f['properties']['name'], shapely.make_valid(shape(f['geometry']))) for f in json.loads((CITY / 'areas.geojson').read_text(encoding='utf8'))['features'] if f['geometry']['type'].endswith('Polygon')]
    schools = [(d['name'], rings(d['rings'])) for d in json.loads((CITY / 'static/schools/districts.json').read_text(encoding='utf8'))['districts']]
    T, S = (shapely.STRtree([g for _, g in l]) for l in (towns, schools))
    day = datetime.fromtimestamp(get(U, f='json')['editingInfo']['dataLastEditDate'] / 1000, timezone.utc).date().isoformat(); where = dict(where='1=1', geometry=','.join(map(str, MAP.bounds)), geometryType='esriGeometryEnvelope', inSR=4326, spatialRel='esriSpatialRelIntersects')
    n = get(U + '/query', f='json', returnCountOnly='true', **where)['count']; F = get(U + '/query', f='geojson', outFields='STTU_KDOR,TAXUNIT,COUNTY,CERT_DATE', outSR=4326, **where)['features']
    if len(F) != n: raise SystemExit(f'{len(F)} pieces came, {n} expected')
    G = shapely.coverage_simplify([shapely.make_valid(shape(f['geometry'])) for f in F], 0.00005); unit = collections.defaultdict(list)
    for f, g in zip(F, G): unit[f['properties']['STTU_KDOR']].append((f['properties'], g))
    out, odd, off, covered = [], [], [], []
    for k, l in unit.items():
        p = l[0][0]; g = shapely.unary_union([q for _, q in l]).intersection(MAP); parts = [q for q in shapely.get_parts(g) if q.geom_type == 'Polygon' and q.area > 1e-9]                  # about ten square metres
        if not parts: off.append(k); continue
        covered += parts; code, county = p['TAXUNIT'].strip(), p['COUNTY'].strip(); certified = max(datetime.strptime(q['CERT_DATE'].strip(), '%m/%d/%Y') for q, _ in l); town, school = lies(g, towns, T), lies(g, schools, S)
        if town is None or not school: odd.append((k, town, school))
        rows = [['County', f'{county}, Kansas'], *([['City', town or 'Outside city limits']] if town is not None else []), *([['Schools', school]] if school else []), ['Boundary certified', f'{certified:%B} {certified.day}, {certified.year}'],
                ['Tax rate', 'Not in the state\'s map. The county clerk or treasurer has it'], ['From', f'{BY}, {YEAR} tax units. City and schools worked out from their own boundaries']]
        out.append({'id': k, 'name': f'Tax unit {code}', 'sub': ', '.join([*([town] if town else []), county]), 'rows': rows, 'rings': [pack([(y, x) for x, y in r.coords], 0) for q in parts for r in (q.exterior, *q.interiors)]})
    out.sort(key=lambda q: q['id']); to = CITY / 'static/tax/kansas.json'
    to.write_text('{"asOf":"%s","districts":[\n' % day + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in out) + '\n]}\n', encoding='utf8')
    u = shapely.unary_union(covered); print(len(F), 'pieces,', len(out), 'units', collections.Counter(r['rows'][0][1] for r in out), day, to.stat().st_size >> 10, 'KB,', sum(len(q) for r in out for q in r['rings']) // 2, 'points'); print('no ground on the map:', off); print('split or without schools:', len(odd), odd[:25])
    print('overlap', round(100 * (sum(q.area for q in covered) - u.area) / u.area, 3), '%')
if __name__ == '__main__': main()
