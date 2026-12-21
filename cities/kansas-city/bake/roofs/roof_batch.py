"""Measured roofs for the whole map: pick the newest lidar survey covering each building, fetch only the tiles that are needed,
and run roof_forms.py on each, writing .geo/kansas-city/roofs/<tile>.geojson for the bake. Resumable.

  cd /tmp && uv run --no-project --with "laspy[lazrs]" --with pyproj --with shapely --with duckdb --with numpy \
    python ~/living-kansas-city/cities/kansas-city/bake/roofs/roof_batch.py [--plan] [--workers 4] [--limit N]

--plan prints what would be fetched (tiles, GB, buildings per survey) and stops. Progress: .geo/kansas-city/roofs/_progress.json,
{tile: {"status": "done|failed", "buildings": n, "seconds": s, "error": "..."}}; re-running skips done tiles. Downloaded tiles stay in
.geo/kansas-city/lidar/ (delete them by hand to free space; nothing here removes files).
"""
import argparse, concurrent.futures as cf, json, os, subprocess, sys, time, urllib.request
from pathlib import Path
import duckdb, numpy as np

HOME = Path.home() / "living-kansas-city"
GEO = HOME / ".geo/kansas-city"; LIDAR = GEO / "lidar"; OUT = GEO / "roofs"; PROG = OUT / "_progress.json"
CITY = json.load(open(HOME / "cities/kansas-city/city.json")); B = CITY["bounds"]
# newest first: a building takes the first survey here whose tile covers its centre
PRIORITY = ["MO_FEMANRCS_2020_D20", "MO_WestCentral_2018_D19", "KS_Statewide_2018_A18",
            "KS_AREA3_NORTHEASTA_2012", "KS_LEAVENWORTH_2010", "KS_MIAMICO_2009", "MO_CLAY_COUNTY_2008", "MO_PLATTE_COUNTY_2008",
            "KS_JOHNSONCO_2006", "KS_JACKSONCO_2006", "KS_WYANDOTTECO_2006"]
ap = argparse.ArgumentParser(); ap.add_argument("--plan", action="store_true"); ap.add_argument("--workers", type=int, default=4)
ap.add_argument("--limit", type=int, default=0); A = ap.parse_args()

def tiles():
    out, off = [], 0
    while True:
        u = (f"https://tnmaccess.nationalmap.gov/api/v1/products?datasets=Lidar%20Point%20Cloud%20(LPC)"
             f"&bbox={B['west']},{B['south']},{B['east']},{B['north']}&max=1000&offset={off}&outputFormat=JSON")
        d = json.load(urllib.request.urlopen(u, timeout=180)); items = d.get("items", []); off += len(items)
        for it in items:
            proj = next((p for p in PRIORITY if p in it["title"]), None); bb = it.get("boundingBox")
            if proj and bb: out.append({"name": it["downloadURL"].rsplit("/", 1)[1].removesuffix(".laz"), "proj": proj, "url": it["downloadURL"],
                                        "bytes": it.get("sizeInBytes") or 0, "bb": (bb["minX"], bb["minY"], bb["maxX"], bb["maxY"])})
        if not items or off >= d["total"]: return out

CACHE = OUT / "_tiles.json"
if CACHE.exists(): T = json.load(open(CACHE))
else:
    T = []
    for attempt in range(4):  # the National Map API sometimes answers with an empty list; never take that as "nothing to do"
        T = tiles()
        if T: break
        time.sleep(30 * (attempt + 1))
    if not T: raise SystemExit("the National Map API listed no lidar tiles for the bounds after 4 tries; try again later")
    OUT.mkdir(parents=True, exist_ok=True); json.dump(T, open(CACHE, "w"))
T.sort(key=lambda t: PRIORITY.index(t["proj"]))
db = duckdb.connect(); db.execute("INSTALL spatial; LOAD spatial;")
ids, lon, lat = zip(*db.execute(f"select id, ST_X(ST_Centroid(ST_GeomFromWKB(wkb))), ST_Y(ST_Centroid(ST_GeomFromWKB(wkb))) from read_parquet('{GEO}/overture/building.parquet')").fetchall())
lon, lat = np.array(lon), np.array(lat); taken = np.zeros(len(lon), dtype=bool); plan = []
for t in T:
    x0, y0, x1, y1 = t["bb"]; m = ~taken & (lon >= x0) & (lon < x1) & (lat >= y0) & (lat < y1)
    if m.any(): taken |= m; plan.append({**t, "ids": [ids[i] for i in np.where(m)[0]]})
by = {}
for t in plan: s = by.setdefault(t["proj"], [0, 0, 0]); s[0] += 1; s[1] += t["bytes"]; s[2] += len(t["ids"])
print(f"{len(T)} tiles listed, {len(plan)} needed; {taken.sum():,} of {len(lon):,} buildings covered", file=sys.stderr)
for p, (n, b, k) in by.items(): print(f"  {p:28s} {n:5d} tiles {b / 1e9:6.1f} GB {k:8,} buildings", file=sys.stderr)
if A.plan: sys.exit(0)

OUT.mkdir(parents=True, exist_ok=True); LIDAR.mkdir(parents=True, exist_ok=True)
prog = json.load(open(PROG)) if PROG.exists() else {}
todo = [t for t in plan if prog.get(t["name"], {}).get("status") != "done"]
if A.limit: todo = todo[:A.limit]
FORMS = HOME / "cities/kansas-city/bake/roofs/roof_forms.py"; FETCH = HOME / "cities/kansas-city/bake/roofs/ept_fetch.py"

def run(t):
    t0 = time.time(); laz = LIDAR / f"{t['name']}.laz"; idf = OUT / f"{t['name']}.ids.txt"
    try:
        if not laz.exists():
            # the AWS Entwine copy first (fast, many parallel requests); the rockyweb LAZ (about 120 KB/s per connection) if the
            # survey is not on AWS. The EPT name is the folder above LAZ/ in the tile's download URL.
            ept = t["url"].split("/LAZ/")[0].rsplit("/", 1)[1]; w, s_, e, n = t["bb"]
            r = subprocess.run([sys.executable, str(FETCH), ept, str(w), str(s_), str(e), str(n), f"{laz}.part"], capture_output=True, text=True, timeout=3600)
            if r.returncode:
                subprocess.run(["curl", "-fsSL", "--retry", "3", "-o", f"{laz}.part", t["url"]], check=True)
            os.replace(f"{laz}.part", laz)
        idf.write_text("\n".join(t["ids"]))
        r = subprocess.run([sys.executable, "-W", "ignore", str(FORMS), str(laz), str(OUT / f"{t['name']}.geojson"), "--ids", str(idf)],
                           capture_output=True, text=True, timeout=3600)
        if r.returncode: raise RuntimeError(r.stderr.strip().splitlines()[-1] if r.stderr.strip() else f"exit {r.returncode}")
        stats = json.loads(r.stdout[r.stdout.index("{"):])
        return t["name"], {"status": "done", "buildings": len(t["ids"]), "fitted": stats["fitted"], "seconds": round(time.time() - t0)}
    except Exception as e:
        return t["name"], {"status": "failed", "error": str(e)[:300], "seconds": round(time.time() - t0)}

done = failed = 0
with cf.ThreadPoolExecutor(A.workers) as ex:
    for name, res in ex.map(run, todo):
        prog[name] = res; json.dump(prog, open(PROG, "w"), indent=1)
        done += res["status"] == "done"; failed += res["status"] == "failed"
        print(f"[{done + failed}/{len(todo)}] {name}: {res}", file=sys.stderr, flush=True)
print(json.dumps({"tiles": len(todo), "done": done, "failed": failed,
                  "fitted_total": sum(v.get("fitted", 0) for v in prog.values() if v.get("status") == "done")}))
