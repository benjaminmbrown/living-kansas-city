"""Tall buildings as a base with towers on it, from USGS 3DEP lidar.

roof_forms.py reports one ridge height per footprint. A hotel tower on a wide base would then be a block as wide as the base and as
high as the tower. This reads the points again for the tall ones only and splits each footprint by height: 2 m cells, the split
that separates low from high best, again inside the high part for a setback. Trees and wires over a low roof are told apart by how
the returns spread inside a cell: a roof is one level, a tree is many.

  uv run --no-project --with "laspy[lazrs]" --with pyproj --with shapely --with duckdb --with scipy --with numpy \
    python cities/kansas-city/bake/roofs/towers.py [--min 18] [--area 500] [--only NAME] [--workers 10]

Reads {GEO}/roofs/*.geojson (which buildings are tall) and writes {GEO}/roofs/towers.json, {Overture id: {name, survey, base_m,
parts: [{top_m, ring}]}}; heights are metres above ground, rings are lon/lat. The bake uses it in place of the single height.
EPT_CACHE_DIR: where the point cache lives (see README.md).
"""
import argparse, collections, concurrent.futures as cf, glob, json, sys, time
from pathlib import Path
import numpy as np, shapely
from scipy import ndimage as ndi

GEO = Path.home() / "living-kansas-city/.geo/kansas-city"
S = 2.0  # cell, metres

def grid(x, y, z, x0, y0, nx, ny):
    """per cell: a high quantile (a roof, not the mast on it) and the spread of its returns"""
    c = ((y - y0) // S).astype(int) * nx + ((x - x0) // S).astype(int); o = np.lexsort((z, c)); c, z = c[o], z[o]
    u, s, n = np.unique(c, return_index=True, return_counts=True); top = np.full(nx * ny, np.nan); spr = np.full(nx * ny, np.nan)
    q = lambda f: z[s + np.minimum(n - 1, (n * f).astype(int))]
    top[u] = q(.75); spr[u] = q(.9) - q(.25); return top.reshape(ny, nx), spr.reshape(ny, nx)

def cut(v):
    """the height that best separates low from high (Otsu)"""
    v = np.sort(v); n = len(v); k = np.arange(1, n); c = np.cumsum(v)[:-1]; m0, m1 = c / k, (v.sum() - c) / (n - k)
    i = int(np.argmax(k * (n - k) * (m1 - m0) ** 2)); return (v[i] + v[i + 1]) / 2

def split(top, spr, mask, depth=0, small=100.0):
    """the parts of `mask` that stand well above the rest of it: [(mask, top)], and the height of the rest"""
    v = top[mask]
    if len(v) < 12: return [], float(np.median(v)) if len(v) else 0.0
    # one level: the roof, unless most of it is far lower than its top (a pole or a tree over a low roof)
    flat = float(np.quantile(v, .75)); flat = flat if flat < 1.4 * np.median(v) else float(np.median(v))
    t = cut(v); hi = ndi.binary_opening(mask & (top > t)); parts = []; lab, k = ndi.label(hi, np.ones((3, 3)))
    # what is left must be a real lower roof, not only the ragged cells along the wall
    rest = mask & ~ndi.binary_dilation(hi); low = ndi.binary_opening(rest)
    if low.sum() * S * S < 40: return [], flat
    lo = float(np.median(top[low]))
    for j in range(1, k + 1):
        m = lab == j; h = float(np.quantile(top[m], .8)); inner = ndi.binary_erosion(m); e = spr[inner if inner.sum() > 6 else m]
        # nothing that grows here is 35 m high, so above that a small or stepped top is a building
        if h - lo < 7 or m.sum() * S * S < (40 if h > 35 else small) or (h <= 35 and np.nanmedian(e) > 2.5): continue
        m = ndi.binary_fill_holes(ndi.binary_dilation(m) & mask); sub, base = split(top, spr, m, depth + 1, small) if depth < 3 else ([], h)
        parts += [(m, base if sub else h)] + sub
    return parts, lo if parts else flat

def ring(m, x0, y0, foot):
    ys, xs = np.nonzero(m); g = shapely.union_all(shapely.box(x0 + xs * S, y0 + ys * S, x0 + xs * S + S, y0 + ys * S + S)).buffer(1.5, join_style=2).buffer(-1.5, join_style=2)
    if g.geom_type != "Polygon": g = max(g.geoms, key=lambda q: q.area)
    r = g.minimum_rotated_rectangle; g = r if g.area / r.area > .82 else shapely.Polygon(g.exterior).simplify(2.2)
    g = shapely.intersection(g, foot.simplify(.8).buffer(.5, join_style=2))
    if g.geom_type != "Polygon": g = max((q for q in getattr(g, "geoms", []) if q.geom_type == "Polygon"), key=lambda q: q.area, default=None)
    return g

def one(foot, X, Y, Z, C):
    b = foot.bounds; near = (X > b[0] - 15) & (X < b[2] + 15) & (Y > b[1] - 15) & (Y < b[3] + 15) & (C != 7) & (C != 18)
    x, y, z, c = X[near], Y[near], Z[near], C[near]; inside = shapely.contains_xy(foot, x, y)
    if inside.sum() < foot.area * .8: return "few points"
    g = z[(c == 2) & ~shapely.contains_xy(foot.buffer(2), x, y)]
    if len(g) < 5: return "no ground"
    x0, y0 = b[0], b[1]; nx, ny = int((b[2] - x0) // S) + 1, int((b[3] - y0) // S) + 1
    top, spr = grid(x[inside], y[inside], z[inside] - float(np.median(g)), x0, y0, nx, ny)
    cx, cy = np.meshgrid(x0 + (np.arange(nx) + .5) * S, y0 + (np.arange(ny) + .5) * S); mask = shapely.contains_xy(foot, cx, cy)
    hole = np.isnan(top)
    if hole[mask].mean() > .4: return "few points"
    top = top[tuple(ndi.distance_transform_edt(hole, return_distances=False, return_indices=True))]
    parts, base = split(top, spr, mask, small=max(100.0, .015 * foot.area)); out = []
    for m, h in parts:
        r = ring(m, x0, y0, foot)
        if r is not None and r.area >= 60: out.append((round(h, 1), r))
    return {"base_m": round(max(base, 2.6), 1), "parts": out, "spread": float(np.nanmedian(spr[mask]))}

def tall(f): return [p for p in (t["properties"] for t in json.load(open(f))["features"]) if p.get("part", 0) == 0 and (p.get("ridge_m") or 0) >= MIN]
def cell(job):
    import ept_fetch
    from pyproj import Transformer
    to, back = Transformer.from_crs(3857, 6344, always_xy=True), Transformer.from_crs(6344, 4326, always_xy=True); fwd = Transformer.from_crs(4326, 6344, always_xy=True)
    surveys, items = job; todo, res = dict((i[0], i) for i in items), {}
    for s in surveys:
        if not todo: break
        bb = shapely.total_bounds(np.array([i[2] for i in todo.values()]))
        try: X, Y, Z, C, _ = ept_fetch.fetch(s, bb[0] - 3e-4, bb[1] - 3e-4, bb[2] + 3e-4, bb[3] + 3e-4, 4)
        except Exception as e:
            for i in todo: res[i] = f"fetch: {str(e)[:80]}"
            continue
        if not len(X): continue
        X, Y = to.transform(X, Y)
        for i, (_, name, g) in list(todo.items()):
            r = one(shapely.transform(g, lambda c: np.column_stack(fwd.transform(c[:, 0], c[:, 1]))), X, Y, Z, C); res[i] = r
            if isinstance(r, dict):
                r["parts"] = [{"top_m": h, "ring": [[round(a, 7), round(b, 7)] for a, b in zip(*back.transform(*np.array(q.exterior.coords)[:, :2].T))]} for h, q in r["parts"]]
                r.update(name=name, survey=s); del todo[i]
    return res

ap = argparse.ArgumentParser(); ap.add_argument("--min", type=float, default=18); ap.add_argument("--area", type=float, default=500, help="smallest footprint, m2, for buildings under 25 m: below it they are nearly all houses under trees"); ap.add_argument("--only", default=""); ap.add_argument("--workers", type=int, default=10); ap.add_argument("--out", default=str(GEO / "roofs/towers.json")); A = ap.parse_args(); MIN = A.min
if __name__ == "__main__":
    import duckdb
    t0 = time.time()
    with cf.ProcessPoolExecutor(12) as ex: R = {p["id"]: p for l in ex.map(tall, sorted(glob.glob(str(GEO / "roofs/*.geojson"))), chunksize=16) for p in l}
    res = [(f["properties"]["name"], shapely.geometry.shape(f["geometry"])) for f in json.load(open(GEO / "roofs/_resources.json"))]
    import re; res.sort(key=lambda f: -int((re.findall(r"(?:19|20)\d\d", f[0]) or [0])[-1]))
    jobs = collections.defaultdict(list)
    for i, n, w in duckdb.connect().execute(f"select id, name, wkb from '{GEO}/overture/building.parquet'").fetchall():
        if i not in R or (A.only and A.only.lower() not in (n or "").lower()): continue
        g = shapely.from_wkb(bytes(w)); q = g.centroid
        if g.area * 9.6e9 >= (100 if R[i]["ridge_m"] >= 25 else A.area): jobs[(int(q.x // .006), int(q.y // .005))].append((i, n or "", g))
    J = []
    for items in jobs.values(): q = items[0][2].centroid; J.append(([n for n, g in res if g.contains(q)], items))
    N = sum(len(j[1]) for j in J); print(f"{N} buildings of {MIN:g} m and more in {len(J)} cells, {time.time() - t0:.0f} s", flush=True)
    # every finished building is a line in OUT.part, so a run that is stopped goes on from there
    part = Path(A.out + ".part"); out, why = {}, collections.Counter()
    if part.exists():
        for l in open(part):
            try: i, v = json.loads(l)
            except ValueError: continue  # a line cut short when the run was stopped
            out[i] = v
    J = [(n, [x for x in items if x[0] not in out]) for n, items in J]; J = [j for j in J if j[1]]
    J.sort(key=lambda j: -max(R[x[0]]["ridge_m"] for x in j[1])); print(f"{len(out)} already done, {len(J)} cells to go", flush=True)
    with cf.ProcessPoolExecutor(A.workers) as ex, open(part, "a") as log:
        for k, fu in enumerate(cf.as_completed([ex.submit(cell, j) for j in J])):
            for i, v in fu.result().items():
                out[i] = v
                if not str(v).startswith("fetch"): log.write(json.dumps([i, v]) + "\n")
            log.flush()
            if k % 50 == 49: print(f"{k + 1}/{len(J)} cells, {len(out)} buildings, {time.time() - t0:.0f} s", flush=True)
    for v in out.values():
        if not isinstance(v, dict): why[v.split(":")[0]] += 1
    want = {x[0] for j in jobs.values() for x in j}; out = {i: v for i, v in out.items() if isinstance(v, dict) and i in want}
    json.dump(out, open(A.out, "w"))
    print(f"{len(out)} split; with towers {sum(1 for v in out.values() if v['parts'])}; asked for {N}; skipped {dict(why)}; {time.time() - t0:.0f} s")
    if A.only or A.min >= 80:
        for i, v in out.items():
            if i in R: print(v["name"] or i, "ridge", R[i]["ridge_m"], "base", v["base_m"], "parts", [(p["top_m"], len(p["ring"]) - 1) for p in v["parts"]], v["survey"])
