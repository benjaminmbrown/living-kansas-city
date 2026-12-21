"""Roof form for every building footprint, from USGS 3DEP lidar. Prototype (2026-12-20).

For each footprint, the lidar returns inside it are fitted with four roof models in the footprint's own frame (u along the long
side of its minimum rotated rectangle, v across it):

  flat   z = c
  shed   z = c + a u + b v
  gable  z = h - k1 (vr - v) for v < vr, h - k2 (v - vr) for v >= vr   (ridge along u; also tried with u and v swapped)
  hip    z = h - k max(|v - vc|, |u - uc| - (L - W) / 2)              (equal pitch all round, a pyramid when L == W)

and the model with the lowest BIC (fit error plus a penalty per parameter) wins. Ground is the median of ground-class returns in a
ring 2-12 m outside the footprint. Output per footprint: shape, pitch (degrees), ridge azimuth, eave and ridge height above ground,
RMSE, point count, and the Overture roof_shape when there is one, so the result can be scored.

  uv run --no-project --with "laspy[lazrs]" --with pyproj --with shapely --with duckdb --with numpy \
    python cities/kansas-city/bake/roofs/roof_forms.py TILE.laz OUT.geojson [--buildings building.parquet]

Run from a Linux folder (not from inside a Windows project), see README.md.
"""
import argparse, json, math, sys, time
import numpy as np, laspy, duckdb, shapely
from shapely import wkb as swkb
from shapely.geometry import mapping
from shapely.ops import transform as stransform
from pyproj import Transformer

ap = argparse.ArgumentParser()
ap.add_argument("laz"); ap.add_argument("out")
ap.add_argument("--buildings", default="/home/benja/living-kansas-city/.geo/kansas-city/overture/building.parquet")
ap.add_argument("--limit", type=int, default=0)
ap.add_argument("--ids", default="", help="file of Overture ids (one per line): fit only these buildings")
ap.add_argument("--method", choices=["fit", "planes"], default="fit", help="fit: four roof templates; planes: find the faces and classify by their directions")
ap.add_argument("--dump", default="", help="npz path: save points of misclassified tagged buildings for a look")
ap.add_argument("--sample", default="", help="npz path: save points of a stratified random sample (labels kept apart) for hand-labelling")
ap.add_argument("--sample-n", type=int, default=80)
A = ap.parse_args()
t0 = time.time()

las = laspy.read(A.laz)
crs = las.header.parse_crs()
X, Y, Z = np.asarray(las.x), np.asarray(las.y), np.asarray(las.z)
C = np.asarray(las.classification)
to_tile = Transformer.from_crs(4326, crs, always_xy=True)
to_ll = Transformer.from_crs(crs, 4326, always_xy=True)
x0, y0, x1, y1 = las.header.mins[0], las.header.mins[1], las.header.maxs[0], las.header.maxs[1]
lon0, lat0 = to_ll.transform(x0, y0); lon1, lat1 = to_ll.transform(x1, y1)
print(f"tile {A.laz}: {len(X):,} points, crs {crs.to_epsg()}, {lat0:.4f}..{lat1:.4f} N {lon0:.4f}..{lon1:.4f} E", file=sys.stderr)

# a coarse grid index over the points, so each footprint looks only at its neighbourhood
CELL = 20.0
gx = ((X - x0) // CELL).astype(np.int32); gy = ((Y - y0) // CELL).astype(np.int32)
order = np.lexsort((gx, gy)); key = gy[order].astype(np.int64) * 100000 + gx[order]
uniq, start = np.unique(key, return_index=True); end = np.append(start[1:], len(key))
cells = {k: (s, e) for k, s, e in zip(uniq.tolist(), start.tolist(), end.tolist())}
def near(minx, miny, maxx, maxy):
    out = []
    for cy in range(int((miny - y0) // CELL), int((maxy - y0) // CELL) + 1):
        for cx in range(int((minx - x0) // CELL), int((maxx - x0) // CELL) + 1):
            se = cells.get(cy * 100000 + cx)
            if se: out.append(order[se[0]:se[1]])
    return np.concatenate(out) if out else np.empty(0, dtype=np.int64)

db = duckdb.connect(); db.execute("INSTALL spatial; LOAD spatial;")
rows = db.execute(f"""select id, roof_shape, height, num_floors, wkb from read_parquet('{A.buildings}')
  where ST_Intersects(ST_GeomFromWKB(wkb), ST_MakeEnvelope({min(lon0, lon1)}, {min(lat0, lat1)}, {max(lon0, lon1)}, {max(lat0, lat1)}))""").fetchall()
if A.ids:
    want = set(open(A.ids).read().split()); rows = [r for r in rows if r[0] in want]
print(f"{len(rows):,} footprints in the tile", file=sys.stderr)

def lsq(M, z):
    p, *_ = np.linalg.lstsq(M, z, rcond=None); r = z - M @ p
    # trim the worst 10% (chimneys, trees over the roof, wall hits) and refit once
    keep = np.abs(r) <= np.quantile(np.abs(r), 0.9)
    p, *_ = np.linalg.lstsq(M[keep], z[keep], rcond=None); r = z[keep] - M[keep] @ p
    return p, float(np.sqrt(np.mean(r ** 2))), int(keep.sum())

def bic(rmse, n, k): return n * math.log(max(rmse, 0.02) ** 2) + k * math.log(n)

def fit(u, v, z, L, W):
    one = np.ones_like(z); res = {}
    p, e, n = lsq(np.c_[one], z); res["flat"] = (bic(e, n, 1), e, {"h": p[0]})
    p, e, n = lsq(np.c_[one, u, v], z); res["shed"] = (bic(e, n, 3), e, {"h": p[0], "slope": math.hypot(p[1], p[2])})
    for axis, (a, b, span) in {"u": (u, v, W), "v": (v, u, L)}.items():  # ridge along u (normal), or along v (cross gable)
        best = None
        for vr in np.linspace(-0.25 * span, 0.25 * span, 11):
            M = np.c_[one, -np.minimum(b - vr, 0) * -1, -np.maximum(b - vr, 0)]  # z = h + k1*(b-vr)<0 side, - k2*(b-vr)>0 side
            p, e, n = lsq(M, z)
            if best is None or e < best[1]: best = (p, e, n, vr)
        p, e, n, vr = best
        k1, k2 = -p[1], p[2]  # both positive for a real gable (falls away from the ridge on both sides)
        if p[1] > 0 and p[2] > 0:
            res["gable" if axis == "u" else "gable-cross"] = (bic(e, n, 4), e, {"h": p[0], "slope": (p[1] + p[2]) / 2, "ridge": axis})
    # hip: the sides fall at k_s from a ridge of half-length r, the ends at k_e. Real hips have ends steeper or shorter than the
    # sides and ridges of any length, so r is searched and the two pitches are fitted apart. z = h - max(k_s |v|, k_e (|u| - r)),
    # linearised by fitting each point to the face it falls on for a given r and pitch ratio.
    best = None
    for r in np.linspace(0, max(0.0, L / 2 - 1.0), 9):
        for ratio in (0.7, 1.0, 1.4):
            side = np.abs(v) * ratio >= (np.abs(u) - r)  # which face each point is on, for this ridge length and pitch ratio
            M = np.c_[one, -np.where(side, np.abs(v), 0.0), -np.where(side, 0.0, np.maximum(np.abs(u) - r, 0.0))]
            p, e, n = lsq(M, z)
            if p[1] > 0 and p[2] > 0 and (best is None or e < best[1]): best = (p, e, n, r)
    if best:
        p, e, n, r = best
        # a hip needs real end faces: ends at least 1.5 m long, else it is a gable with noise at the gable ends
        if L / 2 - r >= 1.5: res["hip"] = (bic(e, n, 4), e, {"h": p[0], "slope": (p[1] + p[2]) / 2, "ridge_half": float(r)})
    return res

def find_planes(u, v, z, tol=0.15, min_frac=0.08, max_planes=6, iters=150, rng=np.random.default_rng(1)):
    """Sequential RANSAC: repeatedly take the plane the most points lie within `tol` of, set those points aside, until what is left
    is under `min_frac` of the roof. Each plane is refitted by least squares on its inliers. Returns [(a, b, c, n)] for z = a u + b v + c."""
    P = np.c_[u, v, z]; left = np.ones(len(P), dtype=bool); out = []; n0 = len(P)
    while left.sum() >= max(12, min_frac * n0) and len(out) < max_planes:
        Q = P[left]; best, bestn = None, 0
        for _ in range(iters):
            s3 = Q[rng.choice(len(Q), 3, replace=False)]
            M = np.c_[s3[:, 0], s3[:, 1], np.ones(3)]
            try: abc = np.linalg.solve(M, s3[:, 2])
            except np.linalg.LinAlgError: continue
            if math.hypot(abc[0], abc[1]) > 2.0: continue  # steeper than ~63 degrees: walls or trees, not roof
            n = int((np.abs(Q[:, 2] - (Q[:, 0] * abc[0] + Q[:, 1] * abc[1] + abc[2])) < tol).sum())
            if n > bestn: best, bestn = abc, n
        if best is None or bestn < max(12, min_frac * n0): break
        ids = np.where(left)[0]; inl = ids[np.abs(Q[:, 2] - (Q[:, 0] * best[0] + Q[:, 1] * best[1] + best[2])) < tol]
        abc, *_ = np.linalg.lstsq(np.c_[P[inl, 0], P[inl, 1], np.ones(len(inl))], P[inl, 2], rcond=None)
        out.append((abc[0], abc[1], abc[2], len(inl))); left[inl] = False
    return out

def classify_planes(planes, n_total):
    """Roof form from the faces: their pitch and which way each slopes down (aspect), weighted by size."""
    if not planes: return None, 0.0, None
    flat_n = sum(n for a, b, c, n in planes if math.hypot(a, b) < math.tan(math.radians(5)))
    pitched = [(a, b, n) for a, b, c, n in planes if math.hypot(a, b) >= math.tan(math.radians(5))]
    if not pitched or flat_n > 0.6 * n_total: return "flat", 0.0, None
    tot = sum(n for _, _, n in pitched)
    # downhill direction in the footprint frame (u along the long side); four sectors: +u, -u, +v, -v
    sect = {}
    for a, b, n in pitched:
        ang = math.degrees(math.atan2(-b, -a)) % 360
        k = int(((ang + 45) % 360) // 90)
        sect[k] = sect.get(k, 0) + n
    big = {k for k, n in sect.items() if n >= 0.12 * tot}
    pitch = math.degrees(math.atan(sum(math.hypot(a, b) * n for a, b, n in pitched) / tot))
    if len(big) == 1: return "shed", pitch, None
    if len(big) == 2 and (min(big) + 2) % 4 == max(big) % 4 or big in ({0, 2}, {1, 3}):
        return "gabled", pitch, ("v" if big == {0, 2} else "u")  # faces fall toward +/-u: ridge runs along v, and the other way
    if len(big) >= 3: return "hipped", pitch, None
    return "complex", pitch, None  # two adjacent faces only (a corner of a bigger roof, or noise)

dumped = {}
all_uvz = {}
feats, stats = [], {"fitted": 0, "few_points": 0, "too_small": 0, "no_lidar": 0, "no_ground": 0, "scored": 0, "agree": 0}
conf = {}
for i, (bid, rshape, oheight, floors, g) in enumerate(rows):
    if A.limit and i >= A.limit: break
    poly = stransform(lambda x, y, z=None: to_tile.transform(x, y), swkb.loads(bytes(g)))
    if poly.is_empty or poly.area < 30: stats["too_small"] += 1; continue
    idx = near(*poly.buffer(12).bounds)
    if len(idx) == 0: stats["no_lidar"] += 1; continue
    px, py, pz, pc = X[idx], Y[idx], Z[idx], C[idx]
    inside = shapely.contains_xy(poly.buffer(-0.6), px, py)
    ring = shapely.contains_xy(poly.buffer(12), px, py) & ~shapely.contains_xy(poly.buffer(2), px, py) & (pc == 2)
    if ring.sum() < 5: stats["no_ground"] += 1; continue
    ground = float(np.median(pz[ring]))
    roof = inside & (pz > ground + 2.0) & ((pc == 6) | (pc == 1))
    if roof.sum() < 25: stats["few_points"] += 1; continue
    rect = poly.minimum_rotated_rectangle; cs = np.asarray(rect.exterior.coords)[:4]
    e1, e2 = cs[1] - cs[0], cs[2] - cs[1]
    if np.linalg.norm(e1) < np.linalg.norm(e2): e1, e2 = e2, e1
    L, W = float(np.linalg.norm(e1)), float(np.linalg.norm(e2)); ux = e1 / L; vx = np.array([-ux[1], ux[0]])
    cx, cy = rect.centroid.x, rect.centroid.y
    rx, ry, rz = px[roof] - cx, py[roof] - cy, pz[roof] - ground
    u, v = rx * ux[0] + ry * ux[1], rx * vx[0] + ry * vx[1]
    res = fit(u, v, rz, L, W)
    shape, (b, rmse, par) = min(res.items(), key=lambda kv: kv[1][0])
    slope = par.get("slope", 0.0)
    nplanes = None
    if A.method == "planes":
        pl = find_planes(u, v, rz); nplanes = len(pl)
        ps, pdeg, pr = classify_planes(pl, len(rz))
        if ps and ps != "complex":
            shape = {"gabled": "gable" if pr == "u" else "gable-cross", "hipped": "hip"}.get(ps, ps)
            slope = math.tan(math.radians(pdeg))
    if shape in ("shed", "gable", "gable-cross", "hip") and slope < math.tan(math.radians(5)): shape = "flat"  # nearly flat: call it flat
    ridge_az = math.degrees(math.atan2(ux[0], ux[1])) % 180 if shape in ("gable", "hip") else (math.degrees(math.atan2(vx[0], vx[1])) % 180 if shape == "gable-cross" else None)
    top = float(np.quantile(rz, 0.98)); eave = float(np.quantile(rz, 0.05)) if shape != "flat" else top
    out_shape = {"gable-cross": "gabled", "gable": "gabled", "hip": "hipped"}.get(shape, shape)
    stats["fitted"] += 1
    if rshape in ("gabled", "hipped", "flat"):
        stats["scored"] += 1; stats["agree"] += int(out_shape == rshape); conf[(rshape, out_shape)] = conf.get((rshape, out_shape), 0) + 1
        if A.dump and out_shape != rshape and len(dumped) < 24: dumped[f"{rshape}->{out_shape}|{bid}"] = np.c_[u, v, rz]
    if A.sample: all_uvz[bid] = (np.c_[u, v, rz].astype(np.float32), rshape or "untagged", out_shape, L, W)
    ll = stransform(lambda x, y, z=None: to_ll.transform(x, y), poly)
    feats.append({"type": "Feature", "geometry": mapping(ll), "properties": {
        "id": bid, "roof": out_shape, "pitch_deg": round(math.degrees(math.atan(slope)), 1) if out_shape != "flat" else 0,
        "ridge_az": None if ridge_az is None else round(ridge_az), "ridge_axis": "short" if shape == "gable-cross" else "long", "ridge_m": round(top, 1), "eave_m": round(eave, 1),
        "rmse_m": round(rmse, 2), "points": int(roof.sum()), "planes": nplanes, "footprint_m2": round(poly.area), "overture_roof": rshape,
        "overture_height": oheight}})

if A.dump: np.savez(A.dump, **dumped)
if A.sample:
    rng = np.random.default_rng(7); cellsd = {}
    for bid, (_, t, pr, _, _) in all_uvz.items(): cellsd.setdefault((t, pr), []).append(bid)
    per = max(1, A.sample_n // max(1, len(cellsd))); pick = []
    for k, ids in sorted(cellsd.items()): pick += list(rng.choice(ids, size=min(per, len(ids)), replace=False))
    rest = [b for b in all_uvz if b not in set(pick)]; rng.shuffle(rest); pick += rest[:max(0, A.sample_n - len(pick))]
    rng.shuffle(pick)
    np.savez(A.sample, **{f"{i:03d}": all_uvz[b][0] for i, b in enumerate(pick)})
    json.dump({f"{i:03d}": {"id": b, "tag": all_uvz[b][1], "pred": all_uvz[b][2], "L": round(all_uvz[b][3], 1), "W": round(all_uvz[b][4], 1)} for i, b in enumerate(pick)}, open(A.sample + ".key.json", "w"))
json.dump({"type": "FeatureCollection", "features": feats}, open(A.out, "w"))
dt = time.time() - t0
print(json.dumps({**stats, "seconds": round(dt, 1), "per_building_ms": round(1000 * dt / max(1, stats["fitted"]), 1),
                  "accuracy_on_tagged": round(stats["agree"] / stats["scored"], 3) if stats["scored"] else None,
                  "confusion(truth->predicted)": {f"{a}->{b}": n for (a, b), n in sorted(conf.items())},
                  "shapes": {s: sum(1 for f in feats if f['properties']['roof'] == s) for s in ("flat", "shed", "gabled", "hipped")}}, indent=1))
