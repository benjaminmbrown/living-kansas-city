"""Names of residential areas and apartment complexes from an OpenStreetMap extract, for bake/names.ts.

    uv run --with shapely python cities/kansas-city/bake/names_osm.py <region.osm.pbf> <out.json>

Reads the extract the map bake already downloaded (needs Rust, see tools/bake/osm_cut.py). Writes [{k, r, n, lat, lon, a}]: the tag that matched, its
residential=* value, the name as mapped, the centroid, and the area in square metres (0 for a node). Each also has its OSM id,
its outer rings as [lon, lat] (none for a node), and its own website, wikidata and wikimedia_commons tags. Nothing is cleaned here.
"""
import json, math, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'tools' / 'bake'))
from osm_cut import areas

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
nodes, shapes = areas([sys.argv[1]], (B['south'], B['west'], B['north'], B['east']), ['place', 'landuse=residential', 'building=apartments', 'building=residential'])
for oid, tags, at in [(f'n{i}', t, (lon, lat)) for i, (lon, lat, t) in nodes.items()] + shapes:
    k = kind(tags)
    if not k or 'name' not in tags: continue
    if oid[0] == 'n': lat, lon, a, g = at[1], at[0], 0.0, []
    else:
        rings = [[(y, x) for x, y in q.exterior.coords] for q in getattr(at, 'geoms', [at])]
        lat, lon, a = max((centroid(r) for r in rings), key=lambda c: c[2])
        g = [[[round(x, 6), round(y, 6)] for y, x in r] for r in rings]
    if B['west'] <= lon <= B['east'] and B['south'] <= lat <= B['north']:
        rec = {'k': k, 'r': tags.get('residential'), 'n': tags['name'], 'lat': round(lat, 6), 'lon': round(lon, 6), 'a': round(a), 'id': oid, 'g': g}
        for key, of in (('web', ('website', 'contact:website')), ('wd', ('wikidata',)), ('wc', ('wikimedia_commons',))):
            v = next((tags[t] for t in of if t in tags), None)
            if v: rec[key] = v
        out.append(rec)
Path(sys.argv[2]).write_text(json.dumps(out, ensure_ascii=False))
print(f'{len(out)} named places, residential areas and buildings')
