"""The real roof surface of a few landmarks, from USGS 3DEP lidar.

A flat lid is wrong for a concert hall made of shells, a station with a vaulted hall, or a stadium bowl. This lays the survey's
points on a 1.5 m grid inside the footprint and fits a mesh of triangles to it, adding a point wherever the mesh is furthest off
until it is within --tol metres or has --max points.

  uv run --no-project --with "laspy[lazrs]" --with pyproj --with shapely --with duckdb --with scipy --with numpy \
    python cities/kansas-city/bake/roofs/surfaces.py [--tol 0.6] [--max 4500]

Writes {GEO}/roofs/surfaces.json, {Overture id: {name, survey, pts: [[lon, lat, metres above ground]], tris: [..], rings: [[..]]}}:
rings are the outline, as indices into pts, for the walls. The bake uses it close up; from afar the building stays simple.
EPT_CACHE_DIR: where the point cache lives (see README.md).
"""
import argparse, concurrent.futures as cf, json, re, time
from pathlib import Path
import numpy as np, shapely
from scipy import ndimage as ndi
from scipy.interpolate import LinearNDInterpolator
from scipy.spatial import Delaunay, cKDTree

GEO = Path.home() / "living-kansas-city/.geo/kansas-city"
S = 1.5
# name, lon, lat (the footprint at that spot), smoothing in cells: 0 keeps every edge, more is for a building made of curves
WANTED = [("Kauffman Center for the Performing Arts", -94.5874, 39.0941, 1.6), ("Union Station", -94.5857, 39.0852, 0),
          ("Arrowhead Stadium", -94.4839, 39.0489, 0), ("Kauffman Stadium", -94.4808, 39.0513, 0)]

def mesh(foot, X, Y, Z, C, tol, most, smooth):
    b = foot.bounds; near = (X > b[0] - 20) & (X < b[2] + 20) & (Y > b[1] - 20) & (Y < b[3] + 20) & (C != 7) & (C != 18)
    x, y, z, c = X[near], Y[near], Z[near], C[near]; g = z[(c == 2) & ~shapely.contains_xy(foot.buffer(2), x, y)]
    if len(g) < 5: return "no ground"
    z = z - float(np.median(g)); nx, ny = int((b[2] - b[0]) // S) + 1, int((b[3] - b[1]) // S) + 1
    ins = shapely.contains_xy(foot, x, y); x, y, z = x[ins], y[ins], z[ins]
    if len(x) < nx * ny * .3: return "few points"
    k = ((y - b[1]) // S).astype(int) * nx + ((x - b[0]) // S).astype(int); o = np.lexsort((z, k)); k, z = k[o], z[o]
    u, s, n = np.unique(k, return_index=True, return_counts=True); H = np.full(nx * ny, np.nan); H[u] = z[s + np.minimum(n - 1, (n * .75).astype(int))]; H = H.reshape(ny, nx)
    H = H[tuple(ndi.distance_transform_edt(np.isnan(H), return_distances=False, return_indices=True))]; H = np.maximum(ndi.median_filter(H, 5), 1.0)
    if smooth: H = ndi.gaussian_filter(H, smooth)
    cx, cy = np.meshgrid(b[0] + (np.arange(nx) + .5) * S, b[1] + (np.arange(ny) + .5) * S); m = shapely.contains_xy(foot.buffer(-S * .7), cx, cy)
    G = np.column_stack([cx[m], cy[m]]); GH = H[m]; tree = cKDTree(G); P, rings, at = [], [], 0
    for r in [foot.exterior, *foot.interiors]:
        q = np.asarray(shapely.segmentize(r, 3.0).coords)[:-1, :2]; P.append(q); rings.append(list(range(at, at + len(q)))); at += len(q)
    P = np.concatenate(P); PH = GH[tree.query(P)[1]]; used = np.zeros(len(G), bool)
    while True:
        D = Delaunay(P); e = np.abs(LinearNDInterpolator(D, PH, fill_value=np.nan)(G) - GH); e[used | np.isnan(e)] = 0
        # the worst spot in every 6 m square, so one step mends the whole roof
        sq = ((G[:, 0] - b[0]) // 6).astype(int) * 10000 + ((G[:, 1] - b[1]) // 6).astype(int); o = np.lexsort((-e, sq)); f = o[np.unique(sq[o], return_index=True)[1]]
        f = f[e[f] > tol]; f = f[np.argsort(-e[f])][:max(0, most - len(P))]
        if not len(f): break
        used[f] = True; P = np.concatenate([P, G[f]]); PH = np.concatenate([PH, GH[f]])
    t = D.simplices; q = P[t].mean(1); t = t[shapely.contains_xy(foot, q[:, 0], q[:, 1])]; A = P[t]
    a = (A[:, 1, 0] - A[:, 0, 0]) * (A[:, 2, 1] - A[:, 0, 1]) - (A[:, 1, 1] - A[:, 0, 1]) * (A[:, 2, 0] - A[:, 0, 0]); t = np.where((a < 0)[:, None], t[:, ::-1], t)[np.abs(a) > .02]
    cover = float(np.abs(a).sum() / 2 / foot.area); return P, PH, t, rings, cover, float(np.sqrt(np.mean(e ** 2)))

def one(job):
    import ept_fetch
    from pyproj import Transformer
    i, name, g, surveys, tol, most, smooth = job; to, back = Transformer.from_crs(3857, 6344, always_xy=True), Transformer.from_crs(6344, 4326, always_xy=True); fwd = Transformer.from_crs(4326, 6344, always_xy=True)
    foot = shapely.transform(g, lambda c: np.column_stack(fwd.transform(c[:, 0], c[:, 1]))).simplify(.3); b = g.bounds; why = "no survey"
    if foot.geom_type != "Polygon": foot = max(foot.geoms, key=lambda q: q.area)
    for s in surveys:
        X, Y, Z, C, _ = ept_fetch.fetch(s, b[0] - 3e-4, b[1] - 3e-4, b[2] + 3e-4, b[3] + 3e-4, 8)
        if not len(X): continue
        # the grid runs along the building's own walls, or every straight wall would come out as a staircase
        X, Y = to.transform(X, Y); mid = foot.centroid; q = np.asarray(foot.minimum_rotated_rectangle.exterior.coords)[:3, :2]; d = max(q[1] - q[0], q[2] - q[1], key=lambda v: np.hypot(*v)); d = d / np.hypot(*d)
        turn = np.array([[d[0], d[1]], [-d[1], d[0]]]); o = np.array([mid.x, mid.y]); W = (np.column_stack([X, Y]) - o) @ turn.T
        r = mesh(shapely.transform(foot, lambda c: (c - o) @ turn.T), W[:, 0], W[:, 1], Z, C, tol, most, smooth)
        if isinstance(r, str): why = r; continue
        P, H, t, rings, cover, rms = r; P = P @ turn + o; lon, lat = back.transform(P[:, 0], P[:, 1])
        print(f"{name}: {len(P)} points, {len(t)} triangles, {H.min():.1f} to {H.max():.1f} m, covers {cover:.1%} of the footprint, rms {rms:.2f} m, {s}", flush=True)
        return i, {"name": name, "survey": s, "pts": [[round(a, 7), round(o, 7), round(float(h), 1)] for a, o, h in zip(lon, lat, H)], "tris": t.reshape(-1).tolist(), "rings": rings}
    print(f"{name}: SKIPPED, {why}", flush=True); return i, None

if __name__ == "__main__":
    ap = argparse.ArgumentParser(); ap.add_argument("--tol", type=float, default=.6); ap.add_argument("--max", type=int, default=4500); A = ap.parse_args(); import duckdb
    t0 = time.time(); res = [(f["properties"]["name"], shapely.geometry.shape(f["geometry"])) for f in json.load(open(GEO / "roofs/_resources.json"))]
    res.sort(key=lambda f: -int((re.findall(r"(?:19|20)\d\d", f[0]) or [0])[-1])); rows = [(i, shapely.from_wkb(bytes(w))) for i, w in duckdb.connect().execute(f"select id, wkb from '{GEO}/overture/building.parquet'").fetchall()]
    geo = np.array([g for _, g in rows], dtype=object); jobs = []
    for name, x, y, smooth in WANTED:
        near = [k for k in np.nonzero(shapely.dwithin(geo, shapely.Point(x, y), 5e-4))[0]]
        if not near: print(f"{name}: SKIPPED, no footprint there"); continue
        k = max(near, key=lambda k: geo[k].area); jobs.append((rows[k][0], name, geo[k], [n for n, g in res if g.contains(shapely.Point(x, y))], A.tol, A.max, smooth))
    with cf.ProcessPoolExecutor(5) as ex: out = {i: v for i, v in ex.map(one, jobs) if v}
    json.dump(out, open(GEO / "roofs/surfaces.json", "w"), separators=(",", ":")); print(f"{len(out)} of {len(WANTED)} landmarks, {time.time() - t0:.0f} s")
