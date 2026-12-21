"""Fetch the 3DEP lidar points inside a lat/lon box from the USGS Entwine Point Tiles on AWS (s3://usgs-lidar-public, public, no
key) and write them as a LAZ in UTM zone 15N metres (EPSG:6344), the frame roof_forms.py fits in.

The AWS copy serves many parallel requests quickly; the rockyweb LAZ server caps each connection near 120 KB/s. EPT stores
Web Mercator (EPSG:3857), whose metres are stretched by ~1.29 at Kansas City's latitude, so points are reprojected before writing.

  uv run --no-project --with "laspy[lazrs]" --with pyproj --with numpy python ept_fetch.py EPT_NAME W S E N OUT.laz
  e.g. EPT_NAME = KS_Statewide_B16_2018, MO_FEMANRCS_1_2020 (the folder above LAZ/ in a 3DEP tile's download URL)
"""
import concurrent.futures as cf, io, json, os, sys, urllib.request
import numpy as np, laspy
from pyproj import Transformer, CRS

S3 = "https://usgs-lidar-public.s3.amazonaws.com"
from pathlib import Path
CACHE = Path(os.environ.get("EPT_CACHE_DIR", Path.home() / ".cache/ept"))
def cached(name, rel):
    """ept.json and hierarchy files, fetched once per survey and kept on disk: every cell walks the same index, and
    re-downloading it per cell made each fetch several times slower."""
    f = CACHE / name / rel
    if f.exists(): return f.read_bytes()
    b = get(f"{S3}/{name}/{rel}"); f.parent.mkdir(parents=True, exist_ok=True)
    tmp = f.with_suffix(f.suffix + f".{__import__('os').getpid()}.part"); tmp.write_bytes(b); tmp.replace(f)
    return b
def get(url, tries=4):
    for k in range(tries):
        try: return urllib.request.urlopen(url, timeout=120).read()
        except Exception:
            if k == tries - 1: raise

def nodes_in(name, box):
    """EPT keys (D-X-Y-Z) whose cube overlaps box (3857 x0, y0, x1, y1), walking the hierarchy files as needed."""
    ept = json.loads(cached(name, "ept.json")); b = ept["bounds"]; size0 = b[3] - b[0]
    keys, pending = [], ["0-0-0-0"]
    while pending:
        h = json.loads(cached(name, f"ept-hierarchy/{pending.pop()}.json"))
        for key, n in h.items():
            d, x, y, z = map(int, key.split("-")); s = size0 / 2 ** d
            nx0, ny0 = b[0] + x * s, b[1] + y * s
            if nx0 > box[2] or nx0 + s < box[0] or ny0 > box[3] or ny0 + s < box[1]: continue
            if n == -1: pending.append(key)      # this subtree's counts live in their own hierarchy file
            elif n > 0: keys.append(key)
    return ept, keys

def fetch(name, w, s, e, n, workers=32):
    to3857 = Transformer.from_crs(4326, 3857, always_xy=True)
    (x0, y0), (x1, y1) = to3857.transform(w, s), to3857.transform(e, n)
    ept, keys = nodes_in(name, (x0, y0, x1, y1))
    def one(key):
        las = laspy.read(io.BytesIO(cached(name, f"ept-data/{key}.laz")))  # kept on disk: coarse nodes are shared by many cells
        X, Y = np.asarray(las.x), np.asarray(las.y); m = (X >= x0) & (X <= x1) & (Y >= y0) & (Y <= y1)
        return X[m], Y[m], np.asarray(las.z)[m], np.asarray(las.classification)[m]
    parts = list(cf.ThreadPoolExecutor(workers).map(one, keys))
    X, Y, Z, C = (np.concatenate([p[i] for p in parts]) if parts else np.empty(0) for i in range(4))
    return X, Y, Z, C.astype(np.uint8), len(keys)

def write(X, Y, Z, C, out):
    to_utm = Transformer.from_crs(3857, 6344, always_xy=True); E, N = to_utm.transform(X, Y)
    hdr = laspy.LasHeader(point_format=6, version="1.4"); hdr.offsets = [float(np.min(E)), float(np.min(N)), 0.0]; hdr.scales = [0.01, 0.01, 0.01]
    hdr.add_crs(CRS.from_epsg(6344))
    las = laspy.LasData(hdr); las.x, las.y, las.z, las.classification = E, N, Z, C
    las.write(out)

if __name__ == "__main__":
    name, w, s, e, n, out = sys.argv[1], *map(float, sys.argv[2:6]), sys.argv[6]
    X, Y, Z, C, k = fetch(name, w, s, e, n)
    if len(X) == 0: raise SystemExit(f"no points for {name} in that box")
    write(X, Y, Z, C, out)
    print(json.dumps({"ept": name, "nodes": k, "points": int(len(X)), "out": out}))
