"""Names of residential areas and apartment complexes from an OpenStreetMap extract, for bake/names.ts.

    python cities/kansas-city/bake/names_osm.py <region.osm.pbf> <out.json>

Reads the extract the map bake already downloaded (needs pyosmium). Writes [{k, r, n, lat, lon, a}]: the tag that matched, its
residential=* value, the name as mapped, the centroid, and the area in square metres (0 for a node). Nothing is cleaned here.
"""
import json, math, sys
from pathlib import Path
import osmium

B = json.loads((Path(__file__).parent.parent / 'city.json').read_text())['bounds']
PLACES = {'neighbourhood', 'suburb', 'quarter', 'village', 'hamlet', 'town', 'city'}


def kind(t):
    if t.get('place') in PLACES: return 'place=' + t['place']
    if t.get('landuse') == 'residential': return 'landuse=residential'
    if t.get('building') in ('apartments', 'residential'): return 'building=' + t['building']
    return None


def centroid(ring):
    """Area-weighted centroid of a ring and its area in square metres, on a plane at its own latitude."""
    lat0, lon0 = ring[0]; ky, kx = 111132.0, 111320.0 * math.cos(math.radians(lat0))
    p = [((lon - lon0) * kx, (lat - lat0) * ky) for lat, lon in ring]
    a = cx = cy = 0.0
    for (x0, y0), (x1, y1) in zip(p, p[1:] + p[:1]):
        c = x0 * y1 - x1 * y0; a += c; cx += (x0 + x1) * c; cy += (y0 + y1) * c
    if abs(a) < 1e-6: return lat0, lon0, 0.0
    return lat0 + cy / (3 * a) / ky, lon0 + cx / (3 * a) / kx, abs(a) / 2


out = []
fp = osmium.FileProcessor(sys.argv[1]).with_areas(osmium.filter.KeyFilter('landuse', 'place', 'building')).with_filter(osmium.filter.KeyFilter('name'))
for o in fp:
    if not (o.is_node() or o.is_area()): continue
    k = kind(o.tags)
    if not k: continue
    if o.is_node(): lat, lon, a = o.location.lat, o.location.lon, 0.0
    else: lat, lon, a = max((centroid([(n.lat, n.lon) for n in r]) for r in o.outer_rings()), key=lambda c: c[2])
    if B['west'] <= lon <= B['east'] and B['south'] <= lat <= B['north']:
        out.append({'k': k, 'r': o.tags.get('residential'), 'n': o.tags['name'], 'lat': round(lat, 6), 'lon': round(lon, 6), 'a': round(a)})
Path(sys.argv[2]).write_text(json.dumps(out, ensure_ascii=False))
print(f'{len(out)} named places, residential areas and buildings')
