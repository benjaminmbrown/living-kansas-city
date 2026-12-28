"""Stadiums as a laser survey saw them: tiers of seats, decks, ramps and walls.

A building's outline pulled up to one height is wrong for a stadium, and the lower seats are often dug into the earth, so that a survey
counts them as ground. This lays the survey's points on a 1 m grid inside the outline, splits it where the surface makes a step, straightens
the edge of each piece, smooths what is inside, and builds a deck and walls from each.

  python tools/bake/stands.py PLACES.json POINTS_DIR OUT.json

PLACES.json: {"asOf": day, "from": words for the card, "places": [{"name", "points": file in POINTS_DIR, "box": [lon, lat, lon, lat], "outline": [[lon, lat], ..],
"field": [lon, lat] of its middle, "seats": color, "racks": [{"line": [[lon, lat], ..], "top": metres over the field, "tall": metres of the
lamps, "posts": n}], "boards": [the same]}]}. What is level with the field's middle and joined to it stays the map's own ground.
POINTS_DIR: <points>.npz with X, Y (Web Mercator), Z (metres above the sea) and C (class), as ept_fetch.fetch of a city's own step gives them.
Writes for each place the ring that the map's own building leaves, and pieces: corners in 1/10 m from `at`, the height above the sea,
how far around the field, what it is (0 deck, 1 seats, 2 wall), and triangles. Needs CITY.
"""
import json, sys
from pathlib import Path
import numpy as np, shapely
from scipy import ndimage as nd, sparse
from scipy.sparse.csgraph import connected_components
from scipy.spatial import Delaunay
sys.path.insert(0, str(Path(__file__).parent))

STEP = 1.25   # metres between two cells that are not one surface; a row of seats rises about 0.4
LEAST = 45    # square metres of the smallest piece
R = 20037508.342789244

def raster(X, Y, Z, C, x0, z0, w, h, local):
    """The surface on a grid of 1 m, row 0 in the north: the upper quarter of the returns of a cell, holes from beside them."""
    x, n = local(X / R * 180, np.degrees(2 * np.arctan(np.exp(Y / R * np.pi)) - np.pi / 2)); x, z = x - x0, -n - z0
    ok = (C != 7) & (C != 18) & (x >= 0) & (x < w) & (z >= 0) & (z < h); i = z[ok].astype(int) * w + x[ok].astype(int); Z = Z[ok]
    o = np.lexsort((Z, i)); i, Z = i[o], Z[o]; u, s, n = np.unique(i, return_index=True, return_counts=True)
    G = np.full(w * h, np.nan); G[u] = Z[s + np.minimum(n - 1, (n * .75).astype(int))]; G = G.reshape(h, w)
    return nd.median_filter(G[tuple(nd.distance_transform_edt(np.isnan(G), return_distances=False, return_indices=True))], 3)

def pieces(G, mask, step=STEP, least=LEAST):
    """A number for each cell of `mask`: cells next to each other with less than a step between them are one piece, and crumbs go to the piece beside them."""
    n = G.size; at = np.arange(n).reshape(G.shape); a = (abs(np.diff(G, axis=1)) < step) & mask[:, 1:] & mask[:, :-1]; b = (abs(np.diff(G, axis=0)) < step) & mask[1:] & mask[:-1]
    i = np.r_[at[:, 1:][a], at[1:][b]]; j = np.r_[at[:, :-1][a], at[:-1][b]]
    _, l = connected_components(sparse.coo_matrix((np.ones(len(i)), (i, j)), (n, n)), False); l = l.reshape(G.shape); size = np.bincount(l[mask], minlength=l.max() + 1)
    big = mask & (size[l] >= least); out = np.where(big, l, -1)
    if big.any(): near = nd.distance_transform_edt(~big, return_distances=False, return_indices=True); out = np.where(mask, l[tuple(near)], -1)
    return out

def outline(m, x0, z0):
    """The edge of a piece without its stairs."""
    from rasterio.features import shapes
    g = shapely.union_all([shapely.geometry.shape(s) for s, v in shapes(m.astype('u1'), mask=m) if v]); g = g.buffer(2.5).buffer(-5).buffer(2.8).simplify(.35)
    return [shapely.affinity.translate(q, x0, z0) for q in getattr(g, 'geoms', [g]) if q.area > 25]

def smooth(G, m, s):
    w = nd.gaussian_filter(m.astype(float), s); return np.where(w > 1e-6, nd.gaussian_filter(np.where(m, G, 0), s) / np.maximum(w, 1e-6), G)

def without(G, x0, z0, lines):
    """The surface without masts, and without the frames of lamps and boards along `lines`, which a wall down to the ground would turn into towers: there the stands
    have the same section all along, so what rises over the usual height at its distance from the line is a frame."""
    low = nd.grey_opening(G, footprint=np.hypot(*np.mgrid[-2:3, -2:3]) <= 2.3); G = np.where(G - low > 4, low, G); h, w = G.shape; at = shapely.points(*np.meshgrid(x0 + np.arange(w) + .5, z0 + np.arange(h) + .5))
    for l in lines:
        q = np.asarray(l, float); ends = [q[0] + (q[0] - q[1]) / np.hypot(*(q[0] - q[1])) * 22, *q, q[-1] + (q[-1] - q[-2]) / np.hypot(*(q[-1] - q[-2])) * 22]; g = shapely.LineString(ends); own = shapely.LineString(q).buffer(9.5, cap_style='flat').union(shapely.LineString(q).buffer(5)); mine = shapely.contains(own, at); d = shapely.distance(g, at); near = shapely.contains(g.buffer(9.5, cap_style='flat'), at); left = shapely.contains(g.buffer(10, single_sided=True), at); k = np.round(np.where(left, d, -d)).astype(int)
        for v in range(-10, 11):
            m = near & (k == v)
            if m.sum() > 8: u = np.percentile(G[m], 45); G = np.where(m & mine & (G > u + 1.2), u, G)
    return G

def middle(G, x0, z0, at, level):
    """The field: what is level and joined to its middle."""
    l, _ = nd.label(nd.binary_opening(abs(G - level) < .9, iterations=2)); m = l == l[int(at[1] - z0), int(at[0] - x0)]; g = max(outline(nd.binary_fill_holes(m), x0, z0), key=lambda q: q.area); return shapely.Polygon(g.exterior).buffer(-4).buffer(8).buffer(-4)

def build(G, x0, z0, ring, field, mid):
    h, w = G.shape; cx, cz = np.meshgrid(x0 + np.arange(w) + .5, z0 + np.arange(h) + .5); mask = shapely.contains_xy(ring, cx, cz) & ~shapely.contains_xy(field, cx, cz); L = pieces(G, mask); out = []
    look = lambda A, x, z: nd.map_coordinates(A, [np.asarray(z) - z0 - .5, np.asarray(x) - x0 - .5], order=1, mode='nearest')
    # how far around the field: along its edge, so that aisles run away from it everywhere
    edge = shapely.convex_hull(field).buffer(-15).buffer(15).exterior; around = lambda x, z: shapely.line_locate_point(edge, shapely.points(x, z))
    for k in np.unique(L[L >= 0]):
        m = L == k; S = smooth(G, m, 2.2); gz, gx = np.gradient(S); inner = nd.binary_erosion(m, iterations=2); tilt = float(np.median(np.hypot(gx, gz)[inner])) if inner.any() else 0; out_x, out_z = cx - mid[0], cz - mid[1]; away = (gx * out_x + gz * out_z)[inner] / np.maximum(np.hypot(gx, gz) * np.hypot(out_x, out_z), 1e-6)[inner]
        seats = .15 < tilt < 1.1 and m.sum() > 350 and float(np.mean(away)) > .5 # they rise away from the field
        near = np.where(m, S, 0); idx = nd.distance_transform_edt(~m, return_distances=False, return_indices=True); near = S[tuple(idx)]
        for g in outline(m, x0, z0):
            rings = [np.asarray(shapely.segmentize(r, 3).coords)[:-1] for r in [g.exterior, *g.interiors]]; b = g.bounds; q = 3.0; u, v = np.meshgrid(np.arange(b[0] + 1, b[2], q), np.arange(b[1] + 1, b[3], q)); keep = shapely.contains_xy(g.buffer(-1.2), u, v)
            P = np.concatenate([*rings, np.column_stack([u[keep], v[keep]])]); t = Delaunay(P).simplices; c = P[t].mean(1); t = t[shapely.contains_xy(g, c[:, 0], c[:, 1])]; A = P[t]; turn = (A[:, 1, 0] - A[:, 0, 0]) * (A[:, 2, 1] - A[:, 0, 1]) - (A[:, 1, 1] - A[:, 0, 1]) * (A[:, 2, 0] - A[:, 0, 0]); t = np.where((turn > 0)[:, None], t[:, ::-1], t)[abs(turn) > .02]
            y = look(near, P[:, 0], P[:, 1]); out.append((np.column_stack([P[:, 0], y, P[:, 1], around(P[:, 0], P[:, 1])]), t, 1 if seats else 0))
            for r in rings: # a wall from the edge down to what lies beside it
                e = np.roll(r, -1, 0); d = e - r; l = np.hypot(*d.T); l[l == 0] = 1; side = np.column_stack([d[:, 1], -d[:, 0]]) / l[:, None]; p = (r + e) / 2; s = np.where(shapely.contains_xy(g, *(p + side * .6).T), -1, 1)[:, None]; low = np.minimum(look(G, *(p + side * s * 2.2).T), look(G, *(p + side * s * 3.5).T)) - 1
                a, z = look(near, *r.T), look(near, *e.T); far = np.concatenate([[0], np.cumsum(l)]); V, T = [], []
                for i in range(len(r)):
                    if min(a[i], z[i]) - low[i] < 1.3: continue
                    n = len(V); V += [(r[i][0], a[i], r[i][1], far[i]), (e[i][0], z[i], e[i][1], far[i + 1]), (e[i][0], low[i], e[i][1], far[i + 1]), (r[i][0], low[i], r[i][1], far[i])]; T += [(n, n + 1, n + 2), (n, n + 2, n + 3)] if s[i] > 0 else [(n, n + 2, n + 1), (n, n + 3, n + 2)]
                if V: out.append((np.array(V), np.array(T), 2))
    return out

def main(places, points, dest):
    from geo import fwd
    D = json.load(open(places, encoding='utf8')); done = []; line = lambda l: np.column_stack(fwd(*np.array(l, float).T)) * [1, -1]
    for o in D['places']:
        b = o['box']; (x0, z0), (x1, z1) = line([[b[0], b[3]], [b[2], b[1]]]).round(); ring = shapely.Polygon(line(o['outline'])); at = line([o['field']])[0].round().astype(int).tolist(); d = np.load(f"{points}/{o['points']}.npz")
        G = raster(d['X'], d['Y'], d['Z'], d['C'], x0, z0, int(x1 - x0), int(z1 - z0), fwd); r, c = int(at[1] - z0), int(at[0] - x0); level = float(np.median(G[r - 12:r + 13, c - 12:c + 13])); field = middle(G, x0, z0, at, level)
        G = without(G, x0, z0, [line(q['line']) for k in ('racks', 'boards') for q in o.get(k, [])]); parts = build(G, x0, z0, ring, field, at)
        row = {'name': o['name'], 'at': at, 'level': round(level, 1), 'seats': o['seats'], 'ring': np.round(np.asarray(ring.buffer(1).simplify(.5).exterior.coords)[:-1], 1).ravel().tolist(), 'parts': []}
        for kind in (0, 1, 2):
            P, T, n = [], [], 0
            for V, t, k in parts:
                if k == kind: P.append(V); T.append(t + n); n += len(V)
            if n: V = np.concatenate(P); row['parts'].append({'kind': kind, 'p': np.round((V - [at[0], level, at[1], 0]) * 10).astype(int).ravel().tolist(), 'i': np.concatenate(T).ravel().tolist()})
        for k in ('racks', 'boards'): row[k] = [{**r, 'line': np.round(line(r['line']) - at, 1).ravel().tolist()} for r in o.get(k, [])]
        done.append(row); print(o['name'], 'field at', round(level, 1), {('decks', 'seats', 'walls')[p['kind']]: len(p['i']) // 3 for p in row['parts']}, flush=True)
    Path(dest).parent.mkdir(parents=True, exist_ok=True); Path(dest).write_text(json.dumps({'asOf': D['asOf'], 'from': D['from'], 'places': done}, separators=(',', ':')) + '\n')

if __name__ == '__main__': main(*sys.argv[1:4])
