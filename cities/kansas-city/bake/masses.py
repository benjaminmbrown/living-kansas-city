"""The tall buildings of the metro and the laser points on them, for tools/bake/masses.py.

    cd ~/living-kansas-city && CITY=kansas-city uv run --no-project --with "laspy[lazrs]" --with pyproj --with shapely --with duckdb --with numpy \\
      python cities/kansas-city/bake/masses.py OUT_DIR [--least 28]
    CITY=kansas-city python tools/bake/masses.py OUT_DIR/tall.json OUT_DIR/tall.npz cities/kansas-city/static/masses/index.json --list

Reads what roofs/towers.py made ({GEO}/roofs/towers.json: a base with towers on it, which is what the tiles have, and which survey saw it) and Overture's outlines.
Left out are buildings that the map draws itself: static/stands and static/monuments. The points come from the USGS (roofs/ept_fetch.py), through its cache in ~/.cache/ept.
"""
import argparse, concurrent.futures as cf, json, re, sys
from pathlib import Path
import duckdb, numpy as np, shapely
HERE = Path(__file__).resolve().parent; sys.path[:0] = [str(HERE / 'roofs'), str(HERE.parents[2] / 'tools/bake')]
import ept_fetch
from geo import fwd
GEO = Path.home() / 'living-kansas-city/.geo/kansas-city'; STATIC = HERE.parent / 'static'
# what well-known ones are faced with, where the map's guess was glass or the like
WALL = {'Power and Light': 'stone', 'Kansas City City Hall': 'stone', 'Jackson County Courthouse': 'stone', '909 Walnut': 'stone', 'Bryant Building': 'stone', 'Hotel Phillips': 'brick', 'Mark Twain Tower': 'brick',
        'Oak Tower': 'stone', 'Union Carbide': 'stone', 'Kansas City Club': 'brick'}

def own():
    """Outlines (x, z) of what is drawn by hand or from the survey already."""
    out = []
    def walk(v):
        if isinstance(v, dict):
            for k, q in v.items():
                if k in ('ring', 'covers', 'outline') and isinstance(q, list) and q:
                    p = np.array(q, float).reshape(-1, 2) if not isinstance(q[0], list) else None
                    if p is None and isinstance(q[0][0], (int, float)): p = np.array(q, float)
                    for r in ([p] if p is not None else [np.array(i, float).reshape(-1, 2) for i in q]):
                        if len(r) > 2: out.append(r)
                else: walk(q)
        elif isinstance(v, list):
            for q in v: walk(q)
    walk(json.load(open(STATIC / 'stands/index.json'))); walk(json.load(open(STATIC / 'monuments/index.json'))); G = []
    for r in out: # some are places on the globe, some metres from the middle of the map
        g = shapely.make_valid(shapely.Polygon(np.column_stack(fwd(*r.T)) if np.abs(r[:, 0] + 94.5).max() < 2 else r * [1, -1])); G.append(g)
    return shapely.union_all(G)

def main():
    a = argparse.ArgumentParser(); a.add_argument('out'); a.add_argument('--least', type=float, default=28); a = a.parse_args(); T = json.load(open(GEO / 'roofs/towers.json')); drawn = own(); B, jobs = [], {}
    for i, name, wkb in duckdb.connect().execute(f"select id, name, wkb from '{GEO}/overture/building.parquet'").fetchall():
        t = T.get(i)
        if not t or max([t['base_m']] + [q['top_m'] for q in t['parts']]) < a.least: continue
        g = shapely.from_wkb(bytes(wkb)); g = max(g.geoms, key=lambda q: q.area) if g.geom_type == 'MultiPolygon' else g
        if drawn.contains(shapely.Point(*fwd(g.centroid.x, g.centroid.y))): print('has its own model:', name or i); continue
        wall = next((w for k, w in WALL.items() if k in (name or '')), None); b = g.bounds
        B.append({'id': i, 'name': name or '', 'ring': [list(p[:2]) for p in g.exterior.coords], 'now': [[t['base_m'], None]] + [[q['top_m'], q['ring']] for q in t['parts']], **({'wall': wall} if wall else {}), 'from': f"From the {re.search(r'(20[0-9]{2})$', t['survey'])[1]} laser survey of the U.S. Geological Survey; windows and light are ours"}); jobs[i] = (t['survey'], b[0] - 2e-4, b[1] - 1.6e-4, b[2] + 2e-4, b[3] + 1.6e-4)
    def get(j):
        try: return ept_fetch.fetch(*j, 4)[:4]
        except Exception as e: return str(e)[:80]
    with cf.ThreadPoolExecutor(4) as ex: got = list(ex.map(get, jobs.values()))
    bad = [q for q in got if isinstance(q, str)]; P = np.unique(np.concatenate([np.column_stack(q) for q in got if not isinstance(q, str)]), axis=0); Path(a.out).mkdir(parents=True, exist_ok=True)
    json.dump(B, open(f'{a.out}/tall.json', 'w')); np.savez_compressed(f'{a.out}/tall.npz', X=P[:, 0], Y=P[:, 1], Z=P[:, 2], C=P[:, 3].astype('u1')); print(len(B), 'buildings,', len(P), 'points;', len(bad), 'could not be fetched', bad[:2])

if __name__ == '__main__': main()
