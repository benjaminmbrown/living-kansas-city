"""Fountains, for "fountains" of city.json (web/src/live/fountains.ts).

    CITY=<id> python tools/bake/fountains.py area.osm.pbf TILES_DIR OUT.json

Where they are, their outlines and names are OpenStreetMap's (amenity=fountain). What the water does is not mapped, so the map draws a usual set of jets for the kind and the size.
Left out: taps for drinking, fountains inside a building of the tiles, and an outline that is also mapped as a pool of its own, as that is a still one.
Rows: number, kind, x, z, half the width (1/10 m), name, outline [x, z, ..] from the middle, jets that are mapped [x, z, ..] from the middle.
Kinds: 0 a basin with an outline, 1 jets in a pond, 2 a splash pad, 3 a small one that is only a point on the map. Needs cargo in PATH, as osm_cut.py does.
"""
import json, sys
from pathlib import Path
import numpy as np, shapely

import geo
from listings import outline
from osm_cut import areas, cut, day

BASIN, POND, SPLASH, SMALL = range(4); POINT = 1.7  # half the width of one without an outline, in metres

def kind_of(tags, wet, ringed):
    """What is drawn, or None for what is not a fountain to look at."""
    if tags.get('drinking_water') == 'yes' or tags.get('fountain') in ('drinking', 'bottle_refill') or tags.get('indoor') == 'yes' or tags.get('location') in ('indoor', 'underground'): return None
    if tags.get('fountain') == 'splash_pad' or tags.get('playground') == 'splash_pad': return SPLASH
    return POND if wet else BASIN if ringed else SMALL

def main(pbf, tiles, dest):
    box = (geo.S, geo.W, geo.N, geo.E); met = lambda g: shapely.transform(g, lambda c: np.column_stack(geo.fwd(c[:, 0], c[:, 1])))
    _, found = areas([pbf], box, ['amenity=fountain', '@']); _, water = areas([pbf], box, ['natural=water']); nodes, _, _ = cut([pbf], box, ['amenity=fountain'])
    own = {i for i, _, _ in found}; ponds = [met(g) for i, _, g in water if i not in own]; tree = shapely.STRtree(ponds); rows, left = [], dict(taps=0, indoors=0, still=0, inside=0)
    def pond(g): k = tree.query(g, 'intersects'); return max((ponds[i] for i in k), key=lambda p: p.intersection(g).area if g.area else 1, default=None)
    rings = [(i, t, met(g)) for i, t, g in found]; at = {i: [] for i, _, _ in rings}; spots = []
    for i, (lon, lat, t) in sorted(nodes.items()):
        p = shapely.Point(*map(float, geo.fwd(lon, lat))); home = next((k for k, _, g in rings if g.contains(p)), None)
        if home: at[home].append(p); left['inside'] += 1
        else: spots.append((i, t, p))
    def row(i, t, k, g, half, ring, jets): rows.append([int(str(i).lstrip('wr')), k, round(g.x * 10), round(-g.y * 10), round(half * 10), t.get('name', ''), ring, jets])
    for i, t, g in rings:
        g = max(shapely.get_parts(g), key=lambda q: q.area); w = pond(g); c = g.representative_point() if not g.contains(g.centroid) else g.centroid; k = kind_of(t, w is not None and w.area > g.area * 1.5, True)
        if k is None: left['taps'] += 1; continue
        if w is not None and w.intersection(g).area > .9 * max(w.area, g.area): left['still'] += 1; continue
        if outline(tiles, c.x, c.y) is not None: left['indoors'] += 1; continue
        q = shapely.get_coordinates(shapely.Polygon(g.exterior).simplify(.15).exterior)[:-1]; near = lambda c2: [v for x, y in c2 for v in (round((x - c.x) * 10), round((c.y - y) * 10))]
        row(i, t, k, c, float(np.sqrt(g.area / np.pi)), near(q) if k in (BASIN, SPLASH) else [], near([(p.x, p.y) for p in at[i]]))
    pts = shapely.STRtree([p for _, _, p in spots])
    for n, (i, t, p) in enumerate(spots):
        w = pond(p); k = kind_of(t, w is not None, False)
        if k is None: left['taps'] += 1; continue
        if outline(tiles, p.x, p.y) is not None: left['indoors'] += 1; continue
        beside = [p.distance(spots[j][2]) for j in pts.query(p, 'dwithin', 8) if j != n]; half = 3. if k == SPLASH else min(3.5, .45 * float(np.sqrt(w.area / np.pi))) if k == POND else POINT  # no wider than its pond has room for
        row(i, t, k, p, max(.5, min([half] + [d * .42 for d in beside])), [], [])
    Path(dest).parent.mkdir(parents=True, exist_ok=True); Path(dest).write_text(json.dumps({'asOf': day(max(int(t['@']) for _, t, _ in found)), 'rows': rows}, separators=(',', ':'), ensure_ascii=False) + '\n', encoding='utf8')
    print(len(rows), 'fountains by kind', {k: sum(r[1] == k for r in rows) for k in range(4)}, 'named', sum(bool(r[5]) for r in rows), 'left out', left, Path(dest).stat().st_size, 'bytes')

if __name__ == '__main__': main(*sys.argv[1:4])
