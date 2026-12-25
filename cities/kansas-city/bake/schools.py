# /// script
# requires-python = ">=3.10"
# dependencies = ["shapely>=2.1"]
# ///
"""Bake cities/kansas-city/static/schools/districts.json: the public school districts on both sides of the state line.

    uv run cities/kansas-city/bake/schools.py

Kansas: Unified School Districts, Kansas Legislative Research Department and DASC, CC0 (https://hub.kansasgis.org).
Missouri: Census TIGER unified and elementary school districts as published by MSDIS: "free to use in a product or publication, however
acknowledgement must be given to the U.S. Census Bureau as the source". Each district keeps its own source and date.
Neighbors are thinned together, so a border they share stays one line. Cut at the edge of the map. Prints how much of the map no district covers.
"""
import json, re, urllib.parse, urllib.request
from datetime import datetime, timezone
from pathlib import Path
import shapely
from shapely.geometry import box, shape
from golf import pack

CITY = Path(__file__).resolve().parent.parent; B = json.loads((CITY / 'city.json').read_text(encoding='utf8'))['bounds']; MAP = box(B['west'], B['south'], B['east'], B['north'])
K = 'https://services1.arcgis.com/q2CglofYX6ACNEeu/arcgis/rest/services/Kansas_Unified_School_Districts/FeatureServer/0'
M = 'https://services2.arcgis.com/kNS2ppBA4rwAQQZy/arcgis/rest/services/MO_TIGER_%s_School_Districts/FeatureServer/0'
KANSAS = {'from': 'Kansas Legislative Research Department and DASC', 'url': 'https://hub.kansasgis.org'}; CENSUS = {'from': 'U.S. Census Bureau', 'url': 'https://www.census.gov/programs-surveys/geography.html'}

def get(url, **q):
    with urllib.request.urlopen(urllib.request.Request(url + '?' + urllib.parse.urlencode(q), headers={'User-Agent': 'map-bake'}), timeout=60) as r: d = json.loads(r.read())
    if 'error' in d: raise SystemExit(f'{url}: {d["error"]}')
    return d
def short(n): return re.sub(r"\s+(Public Schools|\d+|[RC]-[IVX\d]+)$", '', re.sub(r'\s*(Unified )?School District( \d+)?$', '', n)).strip()

def main():
    out, covered = [], []
    for url, state, fields, credit in ((K, 'Kansas', 'GEOID,NAME,USD', KANSAS), (M % 'Unified', 'Missouri', 'GEOID,NAME', CENSUS), (M % 'Elementary', 'Missouri', 'GEOID,NAME', CENSUS)):
        day = datetime.fromtimestamp(get(url, f='json')['editingInfo']['dataLastEditDate'] / 1000, timezone.utc).date().isoformat()
        d = get(url + '/query', where='1=1', outFields=fields, f='geojson', outSR=4326, geometry=','.join(map(str, MAP.bounds)), geometryType='esriGeometryEnvelope', inSR=4326, spatialRel='esriSpatialRelIntersects')
        if d.get('exceededTransferLimit') or d.get('properties', {}).get('exceededTransferLimit'): raise SystemExit('the answer was cut short')
        F = d['features']; G = [shapely.make_valid(shape(f['geometry'])) for f in F]; print(state, len(F), day); G = shapely.coverage_simplify(G, 0.00006) if G else []
        for f, g in zip(F, G):
            p = f['properties']; g = g.intersection(MAP); parts = [q for q in getattr(g, 'geoms', [g]) if q.geom_type == 'Polygon' and q.area > 1e-7]
            if not parts: continue
            covered += parts; name = short(p['NAME']); name = f'{name}, {"KS" if state == "Kansas" else "MO"}' if name == 'Kansas City' else name
            rows = [['Full name', p['NAME']], ['State', state], *([['District', f'USD {p["USD"]}']] if p.get('USD') else [])]
            out.append({'id': f'sd-{p["GEOID"]}', 'name': name, 'sub': 'school district', 'rows': rows, 'asOf': day, 'credit': credit, 'rings': [pack([(y, x) for x, y in r.coords], 0) for q in parts for r in (q.exterior, *q.interiors)]})
    out.sort(key=lambda q: q['name']); u = shapely.unary_union(covered); gap = MAP.difference(u)
    print(len(out), [q['name'] for q in out]); print('of the map: no district', round(100 * gap.area / MAP.area, 2), '%, in two', round(100 * (sum(q.area for q in covered) - u.area) / MAP.area, 2), '%'); print('largest gaps', [(round(q.area * 111 * 86.5, 2), [round(v, 3) for v in q.representative_point().coords[0]]) for q in sorted(getattr(gap, 'geoms', [gap]), key=lambda q: -q.area)[:5]], 'km2')
    to = CITY / 'static/schools/districts.json'; to.parent.mkdir(exist_ok=True); to.write_text(json.dumps({'asOf': max(q['asOf'] for q in out), 'districts': out}, separators=(',', ':'), ensure_ascii=False), encoding='utf8'); print(to.stat().st_size // 1024, 'KB')
if __name__ == '__main__': main()
