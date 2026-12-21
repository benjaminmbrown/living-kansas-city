"""Second pass after roof_batch.py: fit the buildings a cell's chosen survey left out.

A survey's published outline can cover ground its points do not (the 2020 Missouri survey's outline crosses the state line; its
points stop there), so a cell can fit only part of its buildings. For every finished cell with unfitted ids, this tries the other
surveys whose outline covers each missing building, newest first, and writes what they fit to <cell>__refill_<survey>.geojson
beside the cell's own file. The bake reads every file in the folder. Resumable: refilled cells are recorded in _refill.json.

  cd /tmp && uv run --no-project --with "laspy[lazrs]" --with pyproj --with shapely --with duckdb --with numpy \
    python ~/living-kansas-city/cities/kansas-city/bake/roofs/roof_refill.py [--min-missing 5] [--limit N] [--workers 4]
"""
import argparse, concurrent.futures as cf, json, os, re, subprocess, sys, time
from pathlib import Path
import duckdb, numpy as np, shapely
from shapely.geometry import shape

HOME = Path.home() / "living-kansas-city"; GEO = HOME / ".geo/kansas-city"; OUT = GEO / "roofs"; LIDAR = Path(os.environ.get("KC_LIDAR_DIR", GEO / "lidar"))
FORMS = HOME / "cities/kansas-city/bake/roofs/roof_forms.py"; FETCH = HOME / "cities/kansas-city/bake/roofs/ept_fetch.py"
ap = argparse.ArgumentParser(); ap.add_argument("--min-missing", type=int, default=5); ap.add_argument("--limit", type=int, default=0)
ap.add_argument("--workers", type=int, default=4); ap.add_argument("--cell", default=""); A = ap.parse_args()

RES = json.load(open(OUT / "_resources.json"))
def year(n): m = re.findall(r"(?:19|20)\d\d", n); return int(m[-1]) if m else 0
RES.sort(key=lambda f: (-year(f["properties"]["name"]), f["properties"]["name"])); GEOMS = [(f["properties"]["name"], shape(f["geometry"])) for f in RES]
prog = json.load(open(OUT / "_progress.json")); RP = OUT / "_refill.json"; done = json.load(open(RP)) if RP.exists() else {}
db = duckdb.connect(); db.execute("INSTALL spatial; LOAD spatial;")
cent = {i: (x, y) for i, x, y in db.execute(f"select id, ST_X(ST_Centroid(ST_GeomFromWKB(wkb))), ST_Y(ST_Centroid(ST_GeomFromWKB(wkb))) from read_parquet('{GEO}/overture/building.parquet')").fetchall()}

jobs = []
for cell, st in prog.items():
    if st.get("status") != "done" or cell in done or (A.cell and cell != A.cell): continue
    idf, gj = OUT / f"{cell}.ids.txt", OUT / f"{cell}.geojson"
    if not idf.exists() or not gj.exists(): continue
    want = set(idf.read_text().split()); got = {f["properties"]["id"] for f in json.load(open(gj))["features"]}
    miss = sorted(want - got)
    if len(miss) < A.min_missing: continue
    used = st.get("survey"); xs = np.array([cent[i][0] for i in miss]); ys = np.array([cent[i][1] for i in miss])
    jobs.append((cell, used, miss, xs, ys))
if A.limit: jobs = jobs[:A.limit]
print(f"{len(jobs)} cells to refill, {sum(len(j[2]) for j in jobs):,} buildings missing", file=sys.stderr)

def run(job):
    cell, used, miss, xs, ys = job; t0 = time.time(); left = np.ones(len(miss), dtype=bool); fitted = 0; tried = []
    for name, g in GEOMS:
        if name == used or not left.any(): continue
        inside = left & shapely.contains_xy(g, xs, ys)
        if not inside.any(): continue
        sub = [miss[k] for k in np.where(inside)[0]]; tried.append(name)
        w, s, e, n = xs[inside].min() - 0.0006, ys[inside].min() - 0.0006, xs[inside].max() + 0.0006, ys[inside].max() + 0.0006
        laz = LIDAR / f"{cell}__refill_{name}.laz"
        if not laz.exists():
            r = subprocess.run([sys.executable, str(FETCH), name, str(w), str(s), str(e), str(n), str(laz)], capture_output=True, text=True, timeout=3600)
            if r.returncode: continue  # no points here either: try the next survey
        idf = OUT / f"{cell}__refill_{name}.ids.txt"; idf.write_text("\n".join(sub))
        r = subprocess.run([sys.executable, "-W", "ignore", str(FORMS), str(laz), str(OUT / f"{cell}__refill_{name}.geojson"), "--ids", str(idf)], capture_output=True, text=True, timeout=3600)
        if r.returncode: continue
        got = {f["properties"]["id"] for f in json.load(open(OUT / f"{cell}__refill_{name}.geojson"))["features"]}
        fitted += len(got); left &= ~np.isin(np.array(miss), list(got))
    return cell, {"missing": len(miss), "refilled": fitted, "still_missing": int(left.sum()), "tried": tried, "seconds": round(time.time() - t0)}

with cf.ThreadPoolExecutor(A.workers) as ex:
    for cell, res in ex.map(run, jobs):
        done[cell] = res; json.dump(done, open(RP, "w"), indent=1); print(cell, res, file=sys.stderr, flush=True)
print(json.dumps({"cells": len(jobs), "missing": sum(v["missing"] for v in done.values()), "refilled": sum(v["refilled"] for v in done.values()),
                  "still_missing": sum(v["still_missing"] for v in done.values())}))
