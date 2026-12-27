"""Pull the ways other bakes need out of OpenStreetMap extracts, into one JSON file: golf courses with everything on them, named paths and bridle trails.

    python cities/kansas-city/bake/ways.py out.json kansas.osm.pbf missouri.osm.pbf

The extracts are Geofabrik's (https://download.geofabrik.de). Needs Rust, see tools/bake/osm_cut.py. trails.py and golf.py read the
result. Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import json, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../tools/bake'))
from osm_cut import cut

BOX = 38.725, -95.07, 39.3515, -94.2545  # the map
PATHS = {'path', 'track', 'footway', 'cycleway', 'bridleway'}

def wanted(t): return 'golf' in t or t.get('highway') == 'bridleway' or t.get('leisure') == 'golf_course' or any(k.startswith('mtb:') for k in t) or (t.get('highway') in PATHS and ('name' in t or 'golf_cart' in t or t.get('bicycle') in ('yes', 'designated', 'permissive')))

if __name__ == '__main__':
    _, ways, rels = cut(sys.argv[2:], BOX, ['golf', 'mtb:*', 'leisure=golf_course', *(f'highway={p}' for p in sorted(PATHS)), 'r/leisure=golf_course'])
    line = lambda i: [[round(la, 6), round(lo, 6)] for lo, la in ways[i][1]]
    out = {i: {'id': i, 'tags': w[2], 'p': line(i)} for i, w in ways.items() if wanted(w[2])}
    for i, (parts, t) in rels.items():  # courses drawn in several parts: the ways of the outer edge
        out[-i] = {'id': f'r{i}', 'tags': t, 'outer': [line(m) for m, role in parts if role != 'inner' and m in ways], 'inner': [line(m) for m, role in parts if role == 'inner' and m in ways]}
    json.dump([out[k] for k in sorted(out)], open(sys.argv[1], 'w'), separators=(',', ':')); print(len(out), 'ways')
