"""Tall buildings as stacks of storeys that step back, from the points of a laser survey.

    CITY=<id> python tools/bake/masses.py BUILDINGS.json POINTS.npz [POINTS.npz ..] OUT.json [--list]

A bake draws a tall building as a block, or as a base with a tower on it. Many have more: shoulders, a crown, a lantern, a well for light. The map can put a better
shape in place of what its tiles have as they load (web/src/engine/listings.ts, "mass"), so this needs no new bake.
BUILDINGS.json is a list of {"id", "name", "ring": [[lon, lat], ..], "now": [[top in metres over the ground, [[lon, lat], ..] or null for all of it], ..], and if known "wall", a style
of listings.py, "shade", and "from", what a card says of where its shape is from}: the outline and what the tiles have there. POINTS.npz has X, Y (Web Mercator), Z (metres above the sea) and C (class).
The surface is laid on cells of 1 m along the building's own axes and cut wherever it makes a step; what lies on one level is one storey plan, and each plan is
straightened and pulled up from the one below. A building is left as it is where the survey does not know it (built since, or too few points) and where the new shape does not fit
the survey clearly better than the old one: how far each is off, on average over the plan, is printed with --list.
"""
import collections, datetime, json, sys
from pathlib import Path
import numpy as np, shapely
from scipy import ndimage as nd
import mapbox_earcut as earcut
sys.path.insert(0, str(Path(__file__).parent))
from stands import pieces

R = 20037508.342789244
STEP, SAME = 1.8, 2.4   # metres between two cells that are not one level; levels closer than this are drawn as one
LEAST, CROWN = 24, 12   # square metres of the smallest plan, and of the one on top
THIN = .05              # of a plan: a rim narrower than this is left out
GAIN = 1.2              # metres that the new shape must be nearer to the survey, on average over the plan
WORST = .65             # of the old one's distance: a shape that is still further off than that is no better, only different
TALL = 28

def surface(u, v, z, w, h):
    """The upper quarter of the returns in each cell, holes from beside them, without masts and railings; and the share of cells that had any."""
    ok = (u >= 0) & (u < w) & (v >= 0) & (v < h); c = v[ok].astype(int) * w + u[ok].astype(int); z = z[ok]; o = np.lexsort((z, c)); c, z = c[o], z[o]
    k, s, n = np.unique(c, return_index=True, return_counts=True); G = np.full(w * h, np.nan); G[k] = z[s + np.minimum(n - 1, (n * .75).astype(int))]; G = G.reshape(h, w); had = ~np.isnan(G)
    if not had.any(): return G, had
    return nd.grey_opening(nd.median_filter(G[tuple(nd.distance_transform_edt(~had, return_distances=False, return_indices=True))], 3), size=(3, 3)), had

def levels(H, mask):
    """[(cells, top)] from the ground up: cells of all that is at least as high, and that height."""
    L = pieces(H, mask, STEP, LEAST); ids = np.unique(L[L >= 0])
    if not len(ids): return []
    tops = np.array([np.median(H[L == k]) for k in ids]); size = np.array([(L == k).sum() for k in ids]); order = np.argsort(tops); groups = []
    for j in order: # levels that differ by less than anyone would see are one
        if groups and tops[j] - np.average([tops[q] for q in groups[-1]], weights=[size[q] for q in groups[-1]]) < SAME: groups[-1].append(j)
        else: groups.append([j])
    level = np.full(H.shape, -1.); high = [float(np.average(tops[g], weights=size[g])) for g in groups]
    for g, t in zip(groups, high): level[np.isin(L, ids[g])] = t
    return [((level >= t - .01) & mask, t) for t in high]

def plan(m, foot, least):
    """The edge of some cells without its stairs, and up to the building's own edge where it all but gets there."""
    r, c = np.nonzero(m); g = shapely.union_all(shapely.box(c, r, c + 1, r + 1)); g = g.buffer(1.1, join_style=2).buffer(-2.2, join_style=2).buffer(1.1, join_style=2); rim = foot.difference(foot.buffer(-1.8, join_style=2))
    g = g.union(rim.intersection(g.buffer(1.8, join_style=2))).intersection(foot).buffer(.4, join_style=2).buffer(-.8, join_style=2).buffer(.4, join_style=2).intersection(foot).simplify(.9)
    out = []
    for q in shapely.get_parts(g):
        if q.geom_type != 'Polygon' or q.area < least: continue
        q = shapely.Polygon(q.exterior, [i for i in q.interiors if shapely.Polygon(i).area > 20]); b = q.minimum_rotated_rectangle; out.append(b.intersection(foot) if q.area > .93 * b.area and b.intersection(foot).geom_type == 'Polygon' else q)
    return out

def stack(H, mask, foot):
    """[(outline, foot, top)]: the building as plans one on the other. The lowest is its whole outline."""
    L = levels(H, mask); plans = [([foot] if k == 0 else plan(m, foot, CROWN if k == len(L) - 1 else LEAST), t) for k, (m, t) in enumerate(L)]; plans = [q for q in plans if q[0]]
    area = [sum(g.area for g in P) for P, _ in plans]; keep = [k for k in range(len(plans)) if k + 1 == len(plans) or area[k] - area[k + 1] > max(LEAST, THIN * area[k])] # a level that shows as a thin rim only is a ragged edge
    out, last = [], 0.
    for k in keep:
        if plans[k][1] < 2: continue # open ground inside the outline, as around a tank
        for q in plans[0][0] if not out else plans[k][0]: out.append((q, max(0., last - .5), plans[k][1]))
        last = plans[k][1]
    return out

def height(parts, u, v):
    y = np.zeros(len(u))
    for g, _, t in parts: y = np.where(shapely.contains_xy(g, u, v), np.maximum(y, t), y)
    return y

def written(parts, back):
    """Each plan as [feet, top, its corners x, z, .. in 1/10 m with holes after the outline, where the holes begin, triangles of its roof]; the map raises the walls itself."""
    out = []
    for g, low, top in parts:
        g = shapely.orient_polygons(shapely.Polygon(back(g.exterior), [back(i) for i in g.interiors])); rings = [np.asarray(r.coords)[:-1] for r in (g.exterior, *g.interiors)]; v = np.concatenate(rings)
        t = earcut.triangulate_float64(v, np.cumsum([len(r) for r in rings]).astype('u4')).reshape(-1, 3); e = v[t]; turn = (e[:, 1, 0] - e[:, 0, 0]) * (e[:, 2, 1] - e[:, 0, 1]) - (e[:, 1, 1] - e[:, 0, 1]) * (e[:, 2, 0] - e[:, 0, 0]); t = np.where((turn < 0)[:, None], t[:, ::-1], t)
        out.append([round(low, 1), round(top, 1), np.round(v * [10, -10]).astype(int).ravel().tolist(), np.cumsum([len(r) for r in rings])[:-1].tolist(), t.ravel().tolist()])
    return out

def one(foot, x, n, z, c, now):
    """(parts in the building's own frame, how to get back from it, how far the old and the new shape are off) or a word on why not."""
    if len(x) < 200: return 'few points'
    ground = z[(c == 2) & ~shapely.contains_xy(foot.buffer(2), x, n)]
    if len(ground) < 5: return 'no ground'
    e = shapely.get_coordinates(foot.minimum_rotated_rectangle); d = e[1] - e[0]; d = d / np.hypot(*d); T = np.array([[d[0], d[1]], [-d[1], d[0]]]); q = shapely.transform(foot, lambda p: p @ T.T); o = np.array(q.bounds[:2]) - 2
    into = lambda p: np.asarray(p) @ T.T - o; back = lambda r: (np.asarray(r.coords)[:, :2] + o) @ T; F = shapely.transform(foot, into); w, h = int(F.bounds[2]) + 3, int(F.bounds[3]) + 3; u, v = into(np.column_stack([x, n])).T
    inside = shapely.contains_xy(F, u, v); H, had = surface(u[inside], v[inside], z[inside] - float(np.median(ground)), w, h); cu, cv = np.meshgrid(np.arange(w) + .5, np.arange(h) + .5); mask = shapely.contains_xy(F, cu, cv)
    if had[mask].mean() < .6: return 'few points'
    old = [(F if g is None else shapely.transform(g, into), 0., t) for t, g in now]; seen = H[mask]; was = height(old, cu[mask], cv[mask])
    if np.quantile(seen, .98) < TALL: return 'not tall in the survey'
    if np.quantile(seen, .98) < .7 * was.max(): return 'built since the survey'
    parts = stack(H, mask, F); a, b = float(np.abs(was - seen).mean()), float(np.abs(height(parts, cu[mask], cv[mask]) - seen).mean())
    return 'as good already' if a - b < GAIN else 'no better fit' if b > WORST * a else (parts, back, a, b)

def main():
    from geo import fwd
    from listings import STYLE
    a = [x for x in sys.argv[1:] if x != '--list']; src, *pts, dest = a; B = json.load(open(src, encoding='utf8')); D = [np.load(p) for p in pts]; X, Y, Z, C = (np.concatenate([d[k] for d in D]) for k in 'XYZC')
    x, n = fwd(X / R * 180, np.degrees(2 * np.arctan(np.exp(Y / R * np.pi)) - np.pi / 2)); ok = (C != 7) & (C != 18); x, n, Z, C = x[ok], n[ok], Z[ok], C[ok]; o = np.argsort(x); x, n, Z, C = x[o], n[o], Z[o], C[o]; poly = lambda r: shapely.Polygon(np.column_stack(fwd(*np.array(r).T))); out, why = [], collections.Counter()
    for b in B:
        f = shapely.make_valid(poly(b['ring'])); b0 = f.bounds
        if f.geom_type != 'Polygon': why['odd outline'] += 1; continue
        i, j = np.searchsorted(x, [b0[0] - 15, b0[2] + 15]); k = (n[i:j] > b0[1] - 15) & (n[i:j] < b0[3] + 15); r = one(f, x[i:j][k], n[i:j][k], Z[i:j][k], C[i:j][k], [(t, None if g is None else poly(g)) for t, g in b['now']])
        if isinstance(r, str): why[r] += 1; '--list' in sys.argv and print(' ', b['name'] or b['id'][:8], '|', r); continue
        parts, back, was, now = r; why['new shape'] += 1
        if '--list' in sys.argv: print(' ', b['name'] or b['id'][:8], f'| off by {was:.1f} m, now {now:.1f} | plans', [(round(t, 1), round(g.area)) for g, _, t in parts])
        ring = np.asarray(f.buffer(.35, join_style=2).simplify(.2).exterior.coords)[:-1] * [1, -1]
        out.append({'ring': np.round(ring, 1).ravel().tolist(), 'mass': written(parts, back), **({'style': STYLE[b['wall']]} if b.get('wall') else {}), **({'shade': b['shade']} if 'shade' in b else {}), **({'from': b['from']} if 'from' in b else {})})
    Path(dest).parent.mkdir(parents=True, exist_ok=True); Path(dest).write_text(json.dumps({'asOf': datetime.date.today().isoformat(), 'from': 'From a laser survey', 'looks': out}, separators=(',', ':')) + '\n'); print(len(out), 'buildings,', Path(dest).stat().st_size // 1024, 'KB;', dict(why))

if __name__ == '__main__': main()
