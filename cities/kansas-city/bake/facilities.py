"""Bake cities/kansas-city/facilities/facilities.json: power and water facilities, police stations, fire stations, city halls, and landfills and other places where waste goes.

    CITY=kansas-city .geo/venv-world/bin/python cities/kansas-city/bake/facilities.py --osm .geo/kansas-city/osm/region.osm.pbf

Only what anyone can see on OpenStreetMap: what a place is, its name, who runs it, and its outline. A substation within a factory, the small boxes on
streets and the switches where a line goes underground are left out, and so is a water tank that is among the map's water towers (static/tanks). Two
entries for one building are kept once. Needs shapely and Rust (tools/bake/osm_cut.py).
"""
import argparse, json, re, sys
from collections import Counter
from pathlib import Path

CITY = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(CITY.parent.parent / 'tools' / 'bake'), str(CITY / 'bake')]
BOX = {'industrial', 'transition', 'minor_distribution'}
FUEL = {'gas': 'Natural gas', 'oil': 'Oil', 'coal': 'Coal', 'solar': 'Sunlight', 'battery': 'Stored power', 'biogas': 'Biogas'}
KEYS = ['power=substation', 'power=plant', 'man_made=water_works', 'man_made=wastewater_plant', 'man_made=pumping_station', 'man_made=reservoir_covered', 'man_made=storage_tank', 'amenity=police', 'amenity=fire_station', 'amenity=townhall', 'landuse=landfill', 'amenity=waste_transfer_station', 'amenity=recycling', 'industrial=scrap_yard', 'landuse=industrial']
MORE = json.loads((CITY / 'bake' / 'waste.json').read_text(encoding='utf-8'))      # waste sites that the map lacks or says too little of, each looked up by hand


def volts(t):
    v = sorted({int(x) for x in re.findall(r'\d+', t.get('voltage', '')) if int(x) >= 1000}, reverse=True); return ' and '.join(f'{x / 1000:g} kV' for x in v[:3]) or None


def what(t):
    """(layer, type, [label, value] rows) of a place, or None for one to leave out."""
    n = t.get('name', ''); m = t.get('man_made')
    if t.get('power') == 'substation': return None if t.get('substation') in BOX else ('power', 'Electric substation', {'voltage': volts(t)})
    if t.get('power') == 'plant':
        src = t.get('plant:source', ''); kind = 'Solar farm' if src == 'solar' else 'Battery storage' if src == 'battery' else 'Power plant'; mw = re.match(r'([\d.]+) ?MW', t.get('plant:output:electricity', ''))
        return 'power', kind, {'runsOn': ' and '.join(FUEL.get(s, s) for s in src.split(';')) or None, 'output': f'{float(mw[1]):g} megawatts at most' if mw else None}
    if m == 'water_works' or (m == 'wastewater_plant' and re.search(r'\bwater treatment', n, re.I) and not re.search(r'waste', n, re.I)): return 'water', 'Water treatment plant', {}
    if m == 'wastewater_plant': return 'water', 'Wastewater treatment plant', {}
    if m == 'pumping_station':  # the same tag is used for oil and gas pipelines, so one with nothing about water says that it is not known
        said = ' '.join([t.get('substance', ''), n, t.get('operator', '')])
        if 'Veolia' in n or re.search(r'\b(oil|gas|petroleum|fuel)\b', said, re.I): return None
        if re.search('sew|waste|lift', said, re.I): return 'water', 'Wastewater pumping station', {}
        return 'water', 'Pumping station', {} if re.search(r'water|drainage|levee|creek|city of', said, re.I) else {'pumps': 'Not recorded on the map'}
    if m == 'reservoir_covered': return 'water', 'Covered water reservoir', {}
    if m == 'storage_tank': return ('water', 'Water tank', {}) if t.get('content') == 'water' or 'WaterOne' in n else None
    if t.get('landuse') == 'landfill': return None if t.get('informal') == 'yes' or t.get('note') else ('waste', 'Landfill', {})
    if t.get('amenity') == 'waste_transfer_station': return 'waste', 'Household hazardous waste drop-off' if 'hazard' in t.get('waste', '') else 'Transfer station', {}
    if t.get('amenity') == 'recycling': return ('waste', 'Recycling drop-off', {}) if t.get('recycling_type') == 'centre' or n and n not in ('Trash Compactor', 'Clothing Donation', 'Planet Aid') else None
    if t.get('industrial') == 'scrap_yard' or t.get('landuse') == 'industrial' and 'Metals Recycling' in n: return 'waste', 'Scrap yard', {}
    if t.get('amenity') == 'police': return 'police', 'Jail' if 'Jail' in n else 'Police facility' if re.search('academy|laboratory|operation', n, re.I) else 'Police station', {}
    if t.get('amenity') == 'fire_station': return 'fire', 'Fire station', {}
    if t.get('amenity') == 'townhall' and not re.search('chamber|library|community center', n, re.I): return 'cityhall', 'City hall', {}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); ap.add_argument('--osm', required=True); a = ap.parse_args()
    import shapely
    from golf import pack, thin
    from osm_cut import areas, day
    b = json.loads((CITY / 'city.json').read_text(encoding='utf-8'))['bounds']; box = tuple(b[k] for k in ('south', 'west', 'north', 'east')); K = 1 / 100_000
    nodes, drawn = areas([a.osm], box, KEYS, edited=True); towns = [((t.get('wikipedia', '').split(':')[-1] if t['name'] == 'Kansas City' else '') or t['name'], g) for _, t, g in areas([a.osm], box, ['admin_level=8'])[1] if t.get('name') and t.get('boundary') == 'administrative']
    towers = [shapely.Point(t['lon'], t['lat']) for t in json.loads((CITY / 'static' / 'tanks' / 'index.json').read_text(encoding='utf-8'))['tanks']]
    every = [(i, t, shapely.make_valid(g)) for i, t, g in drawn] + [(f'n{i}', v[2], shapely.Point(v[0], v[1])) for i, v in nodes.items()]; every.sort(key=lambda s: -s[2].area)
    out, kept, left, newest = [], [], Counter(), 0
    for i, t, g in every:
        w = what(t)
        if not w: left['not one of these'] += 1; continue
        layer, kind, rows = w; mid = g if g.geom_type == 'Point' else g.representative_point(); name = t.get('designation') if t.get('name') == 'Park Headquarters' else t.get('name')
        if kind == 'Water tank' and any(p.distance(mid) < 60 * K for p in towers): left['a water tower already'] += 1; continue
        twin = next((o for o in kept if o[0] == layer and ((o[1] == kind and o[2].distance(g) < (2 if layer == 'cityhall' and o[3] and name and o[3] != name else 45 if layer in ('police', 'fire', 'cityhall') else 15) * K) or (o[3] and o[3] == name and o[2].distance(g) < 400 * K) or (kind in ('Water tank', 'Pumping station') and o[2].distance(g) < 15 * K))), None)
        if twin: left['the same place again'] += 1; continue
        kept.append((layer, kind, g, name)); newest = max(newest, int(t.get('@', 0))); town = next((m for m, q in towns if q.contains(mid)), None); street = ' '.join(filter(None, (t.get('addr:housenumber'), t.get('addr:street')))) if t.get('addr:housenumber') else None
        web = t.get('website') or t.get('contact:website') or ''; poly = max(g.geoms, key=lambda q: q.area) if hasattr(g, 'geoms') else g
        out.append({'id': i, 'layer': layer, 'type': kind, 'name': name or f'{kind}{f", {town}" if town else ""}', **({} if name else {'unnamed': True}), 'lat': round(mid.y, 6), 'lon': round(mid.x, 6), 'at': ', '.join(filter(None, (street, town))) or None, 'operator': t.get('operator') if t.get('operator') != name else None, **rows, 'url': web if re.match(r'https?://\S+$', web) else None,
                    'path': [[round(y, 6), round(x, 6)] for y, x in thin([(y, x) for x, y in poly.exterior.coords], 1.0)] if layer in ('power', 'water', 'waste') and poly.geom_type == 'Polygon' else None})
    import geo
    for m in MORE:
        row = next((r for r in out if r['id'] == m['id']), None)
        if row is None:
            if 'ring' not in m and 'spot' not in m: print('not on the map any more', m['id']); continue
            p = shapely.Polygon(m['ring']).representative_point() if 'ring' in m else shapely.Point(m['spot']); ll = lambda x, z: [round(float(v), 6) for v in geo.inv(x, -z)][::-1]; row = {'id': m['id'], 'layer': 'waste', **dict(zip(('lat', 'lon'), ll(p.x, p.y))), **({'path': [ll(*q) for q in [*m['ring'], m['ring'][0]]]} if 'ring' in m else {})}; out.append(row)
        row.update({k: m[k] for k in ('type', 'name', 'at', 'operator', 'status', 'url', 'from', 'updated') if k in m}); 'name' in m and row.pop('unnamed', None)
    out.sort(key=lambda r: (r['layer'], r['name'], r['id'])); path = CITY / 'facilities' / 'facilities.json'; path.parent.mkdir(exist_ok=True)
    path.write_text('{"asOf": ' + json.dumps(day(newest)) + ', "from": "OpenStreetMap contributors (https://www.openstreetmap.org/copyright)", "licence": "ODbL-1.0", "places": [\n' + ',\n'.join(json.dumps({k: v for k, v in r.items() if v is not None}, ensure_ascii=False, separators=(',', ':')) for r in out) + '\n]}\n', encoding='utf-8', newline='\n')
    print(len(out), Counter((r['layer'], r['type']) for r in out), dict(left), path.stat().st_size // 1024, 'KB', day(newest)); print('no name', Counter(r['type'] for r in out if r.get('unnamed')))


if __name__ == '__main__': main()
