"""Pull the ways other bakes need out of OpenStreetMap extracts, into one JSON file: golf courses with everything on them, named paths and bridle trails.

    python cities/kansas-city/bake/ways.py out.json kansas.osm.pbf missouri.osm.pbf

The extracts are Geofabrik's (https://download.geofabrik.de). Needs osmium (pip install osmium). Takes a few minutes; trails.py and golf.py
read the result. Data (c) OpenStreetMap contributors, ODbL 1.0.
"""
import json, sys
import osmium

S, W, N, E = 38.725, -95.07, 39.3515, -94.2545  # the map
PATHS = {'path', 'track', 'footway', 'cycleway', 'bridleway'}

class Courses(osmium.SimpleHandler):
    """Golf courses drawn in several parts: relation -> tags and the ways of its outer edge."""
    def __init__(self): super().__init__(); self.out = {}
    def relation(self, r):
        if r.tags.get('leisure') == 'golf_course': self.out[r.id] = {'tags': dict(r.tags), 'outer': [m.ref for m in r.members if m.type == 'w' and m.role != 'inner']}

class Ways(osmium.SimpleHandler):
    def __init__(self, edges=()): super().__init__(); self.out = {}; self.edges = set(edges); self.lines = {}
    def way(self, w):
        t = w.tags
        if w.id in self.edges: self.lines[w.id] = [[round(n.lat, 6), round(n.lon, 6)] for n in w.nodes if n.location.valid()]
        if not ('golf' in t or t.get('highway') == 'bridleway' or t.get('leisure') == 'golf_course' or any(k.startswith('mtb:') for k in (x.k for x in t)) or (t.get('highway') in PATHS and ('name' in t or 'golf_cart' in t or t.get('bicycle') in ('yes', 'designated', 'permissive')))): return
        p = [[round(n.lat, 6), round(n.lon, 6)] for n in w.nodes if n.location.valid()]
        if any(S < a < N and W < b < E for a, b in p): self.out[w.id] = {'id': w.id, 'tags': dict(t), 'p': p}

if __name__ == '__main__':
    out = {}
    for f in sys.argv[2:]:
        c = Courses(); c.apply_file(f); h = Ways(e for r in c.out.values() for e in r['outer']); h.apply_file(f, locations=True, idx='flex_mem'); out.update(h.out)
        for i, r in c.out.items():
            p = [h.lines[e] for e in r['outer'] if h.lines.get(e)]
            if any(S < a < N and W < b < E for q in p for a, b in q): out[-i] = {'id': f'r{i}', 'tags': r['tags'], 'outer': p}
    json.dump([out[k] for k in sorted(out)], open(sys.argv[1], 'w'), separators=(',', ':')); print(len(out), 'ways')
