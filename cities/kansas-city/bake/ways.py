"""Pull the ways other bakes need out of OpenStreetMap extracts, into one JSON file: golf courses with everything on them, and unpaved paths.

    python cities/kansas-city/bake/ways.py out.json kansas.osm.pbf missouri.osm.pbf

The extracts are Geofabrik's (https://download.geofabrik.de). Needs osmium (pip install osmium). Takes a few minutes; trails.py and golf.py
read the result. Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import json, sys
import osmium

S, W, N, E = 38.725, -95.07, 39.3515, -94.2545  # the map
PATHS = {'path', 'track', 'footway', 'cycleway', 'bridleway'}

class Ways(osmium.SimpleHandler):
    def __init__(self): super().__init__(); self.out = {}
    def way(self, w):
        t = w.tags
        if not ('golf' in t or t.get('leisure') == 'golf_course' or any(k.startswith('mtb:') for k in (x.k for x in t)) or (t.get('highway') in PATHS and ('name' in t or 'golf_cart' in t or t.get('bicycle') in ('yes', 'designated', 'permissive')))): return
        p = [[round(n.lat, 6), round(n.lon, 6)] for n in w.nodes if n.location.valid()]
        if any(S < a < N and W < b < E for a, b in p): self.out[w.id] = {'id': w.id, 'tags': dict(t), 'p': p}

if __name__ == '__main__':
    h = Ways(); [h.apply_file(f, locations=True, idx='flex_mem') for f in sys.argv[2:]]
    json.dump(sorted(h.out.values(), key=lambda w: w['id']), open(sys.argv[1], 'w'), separators=(',', ':')); print(len(h.out), 'ways')
