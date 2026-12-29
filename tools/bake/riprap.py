"""The stone on the water side of dams, for "riprap" of city.json (put into the ground as the paving of web/src/engine/listings.ts).

    CITY=<id> python tools/bake/riprap.py area.osm.pbf TILES AERIAL OUT.json

Dams and waters are OpenStreetMap's; whether one is faced with stone, and how far up it reaches, is measured in an aerial picture taken while the grass is green (AERIAL as for greens.py): from the shore outwards, as far as
the ground is bright and not green. Dams of earth and grass stay as they are, and so do the shores beside a dam. The file has `dams`, each with strips of paving as in listings.py. Needs cargo in PATH, as osm_cut.py does.
"""
import json, math, os, sys
import numpy as np, shapely
from shapely import LineString as Line
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

NEAR, REACH, STEP, RUN = 55, 44, 4, 40 # metres: how far a shore may be from its dam's line, how far up stone is looked for, between places looked at, the shortest strip
LEAST, LAKE = 5, 15000 # metres of stone that count; square metres of a water that is no farm pond
GREEN, DARK = .055, 80 # over the first it is grass (greens.py), under the second water or shade
STONE = 17, 30 # material and look, see ground.ts

def width(green, bright, step=2.):
    """How far stone reaches from the shore, metres, by what is seen every `step` metres outwards: it ends where two in a row are grass. 0 if what lies there is dark, as water is that has risen over the line on the map."""
    n = len(green)
    for k in range(n):
        if green[k] > GREEN and (k + 1 == n or green[k + 1] > GREEN): n = k; break
    return n * step if n and np.median(bright[:n]) > DARK else 0.

def strips(w):
    """From widths along a shore, the runs of stone as (first, past the last, smoothed widths)."""
    from scipy.ndimage import median_filter
    w = median_filter(np.asarray(w, float), 9, mode='nearest'); on = w >= LEAST; out = []; i = 0
    while i < len(on):
        j = i
        while j < len(on) and on[j]: j += 1
        if (j - i) * STEP >= RUN: out.append((i, j, np.convolve(np.pad(w[i:j], 2, 'edge'), np.ones(5) / 5, 'valid')))
        i = max(j, i + 1)
    return out

def seen(P, z, tiles):
    """Greenness and brightness of the picture at points (east, north)."""
    import geo
    from greens import green
    lon, lat = geo.inv(P[:, 0], P[:, 1]); m = 2 ** z * 256; x = (np.asarray(lon) + 180) / 360 * m; y = (1 - np.arcsinh(np.tan(np.radians(np.asarray(lat)))) / math.pi) / 2 * m; c = np.full((len(P), 3), np.nan)
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    for a, b in set(zip((i // 256).tolist(), (j // 256).tolist())):
        t = tiles(z, a, b)
        if t is not None: k = (i // 256 == a) & (j // 256 == b); c[k] = t[j[k] % 256, i[k] % 256]
    return green(c), c.mean(1)

def lakes(pbf):
    """The dams as (tags, line), the waters large enough, and the shores by a dam, which is where pictures are needed."""
    import geo
    from osm_cut import cut, outlines
    _, ways, rels = cut([pbf], (geo.S, geo.W, geo.N, geo.E), ['waterway=dam', 'natural=water', 'r/natural=water', '@'])
    dams = [(t, Line(np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T)))) for _, (_, p, t) in sorted(ways.items()) if t.get('waterway') == 'dam' and len(p) > 1]
    waters = [g for _, t, s in outlines(ways, rels, ['natural=water']) if t.get('natural') == 'water' and t.get('water') not in ('river', 'stream', 'wastewater', 'basin') for g in shapely.get_parts(geo.to_local(s)) if g.area > LAKE]; tree = shapely.STRtree(waters)
    return dams, waters, tree, shapely.union_all([waters[j].exterior.intersection(g.buffer(NEAR, cap_style='flat')).buffer(REACH + 5) for _, g in dams for j in tree.query(g, 'dwithin', distance=NEAR)])

def main():
    import codec, geo, greens
    from listings import grid
    from osm_cut import day
    pbf, tiles, aerial, out = sys.argv[1:]; greens.setup(aerial, ''); dams, waters, tree, _ = lakes(pbf)
    meta = json.load(open(f'{tiles}/meta.json')); H = codec.heights(f'{tiles}/height.bin.gz', meta['gh'], meta['gw']) / 16
    def ground(x, n):
        c, r = np.clip((np.asarray(x) - meta['gx0']) / meta['cell'], 0, meta['gw'] - 1.001), np.clip((np.asarray(n) - meta['gn0']) / meta['cell'], 0, meta['gh'] - 1.001); i, j = c.astype(int), r.astype(int); u, v = c - i, r - j
        return (H[j, i] * (1 - u) + H[j, i + 1] * u) * (1 - v) + (H[j + 1, i] * (1 - u) + H[j + 1, i + 1] * u) * v
    # a piece belongs to the tile of its first corner, so that is one well inside
    done, rows, newest, off = [], [], 0, 0
    for t, g in dams:
        found = []; paving = []; area = 0; near = [waters[j] for j in tree.query(g, 'dwithin', distance=NEAR)]
        for j in tree.query(g, 'dwithin', distance=NEAR):
            shore = waters[j].exterior; part = shapely.line_merge(shore.intersection(g.buffer(NEAR, cap_style='flat')))
            for l in shapely.get_parts(part):
                if l.geom_type != 'LineString' or l.length < RUN: continue
                s = np.arange(0, l.length, STEP); P = shapely.get_coordinates(shapely.line_interpolate_point(l, s)); A, B = (shapely.get_coordinates(shapely.line_interpolate_point(l, np.clip(s + d, 0, l.length))) for d in (-8, 8)); d = B - A; d /= np.maximum(np.hypot(*d.T), 1e-6)[:, None]; N = np.column_stack([d[:, 1], -d[:, 0]])
                mid = len(s) // 2
                if waters[j].contains(shapely.Point(P[mid] + N[mid] * 3)): N = -N
                k = np.arange(1, REACH, 2.); Q = (P[:, None] + N[:, None] * k[None, :, None]).reshape(-1, 2); G, L = seen(Q, greens.ZOOM, greens.picture)
                if np.isnan(L).any(): off += 1; continue
                G, L = G.reshape(len(s), -1), L.reshape(len(s), -1)
                for a, b, w in strips([width(x, y) for x, y in zip(G, L)]):
                    for c in range(a, b - 1): found.append(shapely.Polygon(np.vstack([P[c:c + 2] - N[c:c + 2] * 1.5, (P[c:c + 2] + N[c:c + 2] * w[c - a:c - a + 2, None])[::-1]])).convex_hull)
        if found: # where the shore bends the strips part like a fan: closed, and what several dams share is laid once
            whole = shapely.union_all(found).buffer(12, join_style='mitre').buffer(-12, join_style='mitre').difference(shapely.union_all([q.buffer(-1.5) for q in near])).difference(shapely.union_all(done)).simplify(.4)
            done.append(whole); x0, y0, x1, y1 = whole.bounds
            for x in np.arange(x0 // 50 * 50, x1, 50): # in pieces that end where a tile does, or the next one's grass lies over them
                for y in np.arange(y0 // 50 * 50, y1, 50):
                    piece = shapely.union_all([q for q in shapely.get_parts(whole.intersection(shapely.box(x, y, x + 50, y + 50))) if q.geom_type == 'Polygon'] or [shapely.Polygon()])
                    if piece.area < 1: continue
                    V, I = grid(piece, 10.); k = int(np.argmin(np.hypot(V[:, 0] - x - 25, V[:, 1] - y - 25))); V[[0, k]] = V[[k, 0]]; I = [k if q == 0 else 0 if q == k else q for q in I]; area += piece.area; paving.append({'mat': STONE[0], 'info': STONE[1], 'p': np.round(np.column_stack([V[:, 0], ground(V[:, 0], V[:, 1]), -V[:, 1]]), 1).ravel().tolist(), 'i': [int(q) for q in I]})
        if paving: rows.append({'paving': paving}); newest = max(newest, int(t.get('@', 0))); print(t.get('name', '-'), round(g.centroid.x), round(-g.centroid.y), len(paving), 'pieces', round(area), 'm2')
    json.dump({'asOf': day(newest), 'dams': rows}, open(out, 'w', newline='\n'), separators=(',', ':')); print(len(rows), 'of', len(dams), 'dams have stone;', off, 'shores without a picture;', os.path.getsize(out) // 1000, 'kB')

if __name__ == '__main__': main()
