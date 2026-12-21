"""Measured roofs for the whole map: pick the newest lidar survey covering each building, fetch only the tiles that are needed,
and run roof_forms.py on each, writing .geo/kansas-city/roofs/<tile>.geojson for the bake. Resumable.

  cd /tmp && uv run --no-project --with "laspy[lazrs]" --with pyproj --with shapely --with duckdb --with numpy \
    python ~/living-kansas-city/cities/kansas-city/bake/roofs/roof_batch.py [--plan] [--workers 4] [--limit N]

--plan prints what would be fetched (tiles, GB, buildings per survey) and stops. Progress: .geo/kansas-city/roofs/_progress.json,
{tile: {"status": "done|failed", "buildings": n, "seconds": s, "error": "..."}}; re-running skips done tiles. Downloaded tiles stay in
.geo/kansas-city/lidar/ (delete them by hand to free space; nothing here removes files).
"""
import argparse, concurrent.futures as cf, json, os, re, subprocess, sys, time, urllib.request
from pathlib import Path
import duckdb, numpy as np

HOME = Path.home() / "living-kansas-city"
GEO = HOME / ".geo/kansas-city"; LIDAR = Path(os.environ.get("KC_LIDAR_DIR", GEO / "lidar")); OUT = GEO / "roofs"; PROG = OUT / "_progress.json"
CITY = json.load(open(HOME / "cities/kansas-city/city.json")); B = CITY["bounds"]
# newest first: a building takes the first survey here whose tile covers its centre
PRIORITY = ["MO_FEMANRCS_2020_D20", "MO_WestCentral_2018_D19", "KS_Statewide_2018_A18",
            "KS_AREA3_NORTHEASTA_2012", "KS_LEAVENWORTH_2010", "KS_MIAMICO_2009", "MO_CLAY_COUNTY_2008", "MO_PLATTE_COUNTY_2008",
            "KS_JOHNSONCO_2006", "KS_JACKSONCO_2006", "KS_WYANDOTTECO_2006"]
ap = argparse.ArgumentParser(); ap.add_argument("--plan", action="store_true"); ap.add_argument("--workers", type=int, default=4)
ap.add_argument("--limit", type=int, default=0); A = ap.parse_args()

# Plan from the Entwine resource index (the AWS copy's own list of surveys and their outlines), not the National Map API: that API
# is often slow or down (504s, empty answers). Each building takes the newest survey whose outline contains it, and buildings are
# grouped into cells of about 1.5 km, each fetched from AWS on its own.
import shapely
from shapely.geometry import shape
INDEX = "https://raw.githubusercontent.com/hobuinc/usgs-lidar/master/boundaries/resources.geojson"
CACHE = OUT / "_resources.json"; OUT.mkdir(parents=True, exist_ok=True)
if not CACHE.exists():
    feats = json.load(urllib.request.urlopen(INDEX, timeout=300))["features"]
    box = shapely.box(B["west"], B["south"], B["east"], B["north"])
    keep = [f for f in feats if shape(f["geometry"]).intersects(box)]
    if not keep: raise SystemExit("the Entwine resource index lists no surveys over the bounds; refusing to plan an empty run")
    json.dump(keep, open(CACHE, "w"))
RES = json.load(open(CACHE))
def year(n): m = re.findall(r"(?:19|20)\d\d", n); return int(m[-1]) if m else 0
RES.sort(key=lambda f: (-year(f["properties"]["name"]), f["properties"]["name"]))
db = duckdb.connect(); db.execute("INSTALL spatial; LOAD spatial;")
ids, lon, lat = zip(*db.execute(f"select id, ST_X(ST_Centroid(ST_GeomFromWKB(wkb))), ST_Y(ST_Centroid(ST_GeomFromWKB(wkb))) from read_parquet('{GEO}/overture/building.parquet')").fetchall())
lon, lat = np.array(lon), np.array(lat); src = np.full(len(lon), -1)
for r, f in enumerate(RES):  # newest first: a building keeps the first survey that contains it
    g = shape(f["geometry"]); m = (src < 0) & shapely.contains_xy(g, lon, lat)
    src[m] = r
CW, CH = 0.0174, 0.0135  # about 1.5 km by 1.5 km at Kansas City's latitude
ci, cj = np.floor((lon - B["west"]) / CW).astype(int), np.floor((lat - B["south"]) / CH).astype(int)
groups = {}
for k in np.where(src >= 0)[0]: groups.setdefault((int(src[k]), int(ci[k]), int(cj[k])), []).append(k)
plan = []
for (r, a, b), ks in sorted(groups.items()):
    name = RES[r]["properties"]["name"]; w, s_ = B["west"] + a * CW, B["south"] + b * CH
    alts = [f["properties"]["name"] for f in RES if f["properties"]["name"] != name and shape(f["geometry"]).intersects(shapely.box(w, s_, w + CW, s_ + CH))]
    plan.append({"name": f"{name}__{a}_{b}", "proj": name, "ept": name, "alts": alts, "bb": (w - 0.0003, s_ - 0.0003, w + CW + 0.0003, s_ + CH + 0.0003),
                 "ids": [ids[k] for k in ks]})
by = {}
for t in plan: st = by.setdefault(t["proj"], [0, 0]); st[0] += 1; st[1] += len(t["ids"])
print(f"{len(RES)} surveys over the bounds, {len(plan)} cells; {(src >= 0).sum():,} of {len(lon):,} buildings covered", file=sys.stderr)
for pn, (n, k) in sorted(by.items(), key=lambda kv: -kv[1][1]): print(f"  {pn:34s} {n:5d} cells {k:8,} buildings", file=sys.stderr)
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
            w, s_, e, n = t["bb"]
            # a published outline can reach past a survey's data: on "no points", try the next survey that covers the cell
            for ept in [t["ept"], *t.get("alts", [])]:
                r = subprocess.run([sys.executable, str(FETCH), ept, str(w), str(s_), str(e), str(n), f"{laz}.part"], capture_output=True, text=True, timeout=3600)
                if r.returncode == 0: t["used"] = ept; break
            if r.returncode: raise RuntimeError("fetch: " + (r.stderr.strip().splitlines()[-1] if r.stderr.strip() else f"exit {r.returncode}") + f" (tried {1 + len(t.get('alts', []))} surveys)")
            os.replace(f"{laz}.part", laz)
        idf.write_text("\n".join(t["ids"]))
        r = subprocess.run([sys.executable, "-W", "ignore", str(FORMS), str(laz), str(OUT / f"{t['name']}.geojson"), "--ids", str(idf)],
                           capture_output=True, text=True, timeout=3600)
        if r.returncode: raise RuntimeError(r.stderr.strip().splitlines()[-1] if r.stderr.strip() else f"exit {r.returncode}")
        stats = json.loads(r.stdout[r.stdout.index("{"):])
        return t["name"], {"status": "done", "buildings": len(t["ids"]), "fitted": stats["fitted"], "survey": t.get("used", t.get("ept")), "seconds": round(time.time() - t0)}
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
