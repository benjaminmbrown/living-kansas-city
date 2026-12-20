"""Merge several OpenStreetMap extracts into one .osm.pbf, dropping the objects they share at their borders.

Kansas City straddles Missouri and Kansas, and the bake reads one extract. Geofabrik's smallest extract that covers both
is the whole US Midwest (2.5 GB). The two state files are about 320 MB together.

  uv run --with 'osmium>=4' python cities/kansas-city/bake/merge_osm.py OUT.osm.pbf IN1.osm.pbf IN2.osm.pbf ...
"""
import sys, osmium

out, *ins = sys.argv[1:]
if not ins:
    sys.exit(__doc__)

reader = osmium.MergeInputReader()
for f in ins:
    reader.add_file(f)


class Write(osmium.SimpleHandler):
    def __init__(self, w):
        super().__init__(); self.w = w; self.n = [0, 0, 0]
    def node(self, o): self.w.add_node(o); self.n[0] += 1
    def way(self, o): self.w.add_way(o); self.n[1] += 1
    def relation(self, o): self.w.add_relation(o); self.n[2] += 1


w = osmium.SimpleWriter(out, overwrite=True)
h = Write(w)
reader.apply(h, simplify=True)  # simplify: one copy of each object, the newest version
w.close()
print(f'{out}: {h.n[0]:,} nodes, {h.n[1]:,} ways, {h.n[2]:,} relations from {len(ins)} files')
