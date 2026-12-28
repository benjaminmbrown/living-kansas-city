"""Roofs on posts: canopies of filling stations, carports, picnic shelters, market sheds. The bake draws every building with walls; the map opens these as their tiles load.

    CITY=<id> python tools/bake/shelters.py BUILDINGS.parquet HEIGHTS OUT.json [--more ids.json] [--fuel region.osm.pbf] [--land TILES]

BUILDINGS.parquet has Overture's id, class, height and wkb; what is mapped as a roof, a carport or a pavilion is open. HEIGHTS are the squares of a laser survey as tools/bake/trees.py keeps them, for how high each roof
is; without a survey of it a roof gets the height of its kind. ids.json is a list of ids of others that are open, where you know it. With --fuel the roofs at OpenStreetMap's filling stations have
their lamps on at night. A roof that OpenStreetMap has as a
marketplace of its own gets places for stalls, `stands`: [x, z in 1/10 m, the way one looks who comes to it, in degrees from north], for web/src/live/people.ts. OUT.json: {"asOf", "from", "lit" (the same for a lit one), "roofs": [[eaves in 1/10 m, outline, posts, 1 if lit, else 0, ground], ..]}, x, z, x, z, .. in 1/10 m.
With --land (a folder with the map's meta.json and height.bin.gz) `ground` is how high the land lies at the first post and, for each post, how much higher
than there, in 1/10 m; without it there is none, and a roof is taken to stand on level ground.
Where posts stand is a guess: in rows along the roof, the middle row left out under narrow ones.
"""
import datetime, json, os, sys
import numpy as np, shapely

OPEN = ('roof', 'carport', 'pavilion'); LEAST, MOST, HIGH = 9, 3000, 14 # square metres; metres: what is higher is part of something else
PAD = 15

def posts(g):
    """[(x, n)] of the posts under a roof: rows along its longer side, about 6 m from one to the next, a little in from the edge; at its own corners where a bent or narrow roof has room for less than two."""
    c = shapely.get_coordinates(g.minimum_rotated_rectangle)[:4]; e, f = c[1] - c[0], c[3] - c[0]
    if np.hypot(*e) < np.hypot(*f): c = np.roll(c, -1, 0); e, f = c[1] - c[0], c[3] - c[0]
    a, b = np.hypot(*e), np.hypot(*f); e, f = e / a, f / b; side = min(.9, b * .15); end = min(.9, a * .15); rows = [b / 2] if b < 2.4 else np.linspace(side, b - side, max(2, int(np.ceil((b - 2 * side) / 11)) + 1)); along = np.linspace(end, a - end, max(2, int(round((a - 2 * end) / 6.)) + 1))
    p = np.array([c[0] + e * s + f * t for t in rows for s in along]); q = g.buffer(-.15)
    p = p[shapely.contains_xy(q, p[:, 0], p[:, 1])]
    if len(p) > 1: return p
    for inset in (.4, .15, 0):
        q = g.buffer(-inset).simplify(.5)
        if q.area > 0: return np.concatenate([shapely.get_coordinates(k.exterior)[:-1] for k in shapely.get_parts(q)])

def surveyed(folder, g, kept={}):
    """The height of the eaves, or None where the survey saw no roof."""
    x, n = shapely.get_coordinates(g.centroid)[0]; k = (int(x // 1000), int(n // 1000))
    if k not in kept:
        if len(kept) > 8: kept.clear()
        f = f'{folder}/{k[0]}_{k[1]}.npz'; kept[k] = np.load(f)['h'] if os.path.exists(f) else None
    h = kept[k]
    if h is None: return None
    b = g.bounds; u0, u1 = int(b[0] - k[0] * 1000 + PAD), int(b[2] - k[0] * 1000 + PAD) + 1; v0, v1 = int(k[1] * 1000 + 1000 + PAD - b[3]), int(k[1] * 1000 + 1000 + PAD - b[1]) + 1; u0, v0 = max(0, u0), max(0, v0); w = h[v0:v1, u0:u1]
    if not w.size: return None
    cx, cy = np.meshgrid(np.arange(w.shape[1]) + u0 + .5 - PAD + k[0] * 1000, k[1] * 1000 + 1000 + PAD - (np.arange(w.shape[0]) + v0 + .5)); m = shapely.contains_xy(g.buffer(-.5), cx, cy)
    if m.sum() < 4: m = shapely.contains_xy(g, cx, cy)
    if m.sum() < 3: return None
    z = w[m] / 4.; return float(np.quantile(z, .3)) if np.median(z) > 1.9 else None

def lit(g, stations, spots):
    """Is it the canopy of a filling station? One that lies on its land, or close to where it is marked."""
    return g.area >= 60 and (len(stations.query(g, 'intersects')) > 0 or len(spots.query(g, 'dwithin', distance=25)) > 0)

def stands(g):
    """[(x, n, degrees)] of tables under a market's roof: a row along each side, with the way through between them; `degrees` is where the seller looks, across the table."""
    c = shapely.get_coordinates(g.minimum_rotated_rectangle)[:4]; e, f = c[1] - c[0], c[3] - c[0]
    if np.hypot(*e) < np.hypot(*f): c = np.roll(c, -1, 0); e, f = c[1] - c[0], c[3] - c[0]
    a, b = np.hypot(*e), np.hypot(*f); e, f = e / a, f / b
    return [(*p, float(np.degrees(np.arctan2(*(f * way))) % 360)) for t, way in ((2.4, 1), (b - 2.4, -1)) for s in np.arange(2.4, a - 2.3, 3.4) for p in [c[0] + e * s + f * t] if b >= 8 and g.contains(shapely.Point(p))]
def held(g, markets):
    """Is the roof itself a marketplace? Not one that only lies on the land of a larger market."""
    return any(m.area < 1.6 * g.area and m.intersection(g).area > .6 * g.area for m in markets.geometries[markets.query(g, 'intersects')])

def land(tiles):
    """The height of the ground at any place, from the map's own terrain."""
    import codec
    m = json.load(open(f'{tiles}/meta.json')); G = codec.heights(f'{tiles}/height.bin.gz', m['gh'], m['gw']) / 16
    def at(x, n):
        fx, fy = np.clip((np.asarray(x) - m['gx0']) / m['cell'], 0, m['gw'] - 1.001), np.clip((np.asarray(n) - m['gn0']) / m['cell'], 0, m['gh'] - 1.001); i, j = fx.astype(int), fy.astype(int); u, v = fx - i, fy - j
        return (G[j, i] * (1 - u) + G[j, i + 1] * u) * (1 - v) + (G[j + 1, i] * (1 - u) + G[j + 1, i + 1] * u) * v
    return at
def lie(at, P):
    h = np.round(at(P[:, 0], P[:, 1]) * 10).astype(int); return [int(h[0]), *(h - h[0]).tolist()]

def main():
    import duckdb, geo
    from geo import fwd
    a = sys.argv[1:]; more = set(json.load(open(a[a.index('--more') + 1]))) if '--more' in a else set(); src, heights, dest = a[:3]; stations, spots, markets, tables = shapely.STRtree([]), shapely.STRtree([]), shapely.STRtree([]), []
    if '--fuel' in a:
        from osm_cut import areas
        nodes, shapes = areas([a[a.index('--fuel') + 1]], (geo.S, geo.W, geo.N, geo.E), ['amenity=fuel', 'amenity=marketplace']); are = lambda k: shapely.STRtree([shapely.make_valid(geo.to_local(q[2])) for q in shapes if q[1].get('amenity') == k]); stations, markets = are('fuel'), are('marketplace'); spots = shapely.STRtree([shapely.Point(*map(float, fwd(lon, lat))) for lon, lat, t in nodes.values() if t.get('amenity') == 'fuel'])
    at = land(a[a.index('--land') + 1]) if '--land' in a else None; out, tally = [], {'surveyed': 0, 'mapped': 0, 'by kind': 0, 'too high, left': 0, 'too small or large, left': 0, 'odd outline, left': 0, 'at filling stations': 0}
    for i, cls, high, wkb in sorted(duckdb.connect().execute(f"select id, class, height, wkb from '{src}'").fetchall()):
        if cls not in OPEN and i not in more: continue
        g = shapely.transform(shapely.from_wkb(bytes(wkb)), lambda p: np.column_stack(fwd(*p.T)))
        if g.geom_type != 'Polygon' or not g.is_valid: tally['odd outline, left'] += 1; continue
        if not LEAST <= g.area <= MOST: tally['too small or large, left'] += 1; continue
        h, how = surveyed(heights, g), 'surveyed'
        if h is None: h, how = (float(high), 'mapped') if high and high < HIGH else (2.8 if cls == 'carport' or g.area < 60 else 4.4, 'by kind')
        if h > HIGH: tally['too high, left'] += 1; continue
        P = posts(g)
        tally[how] += 1; r = np.asarray(g.buffer(.3, join_style=2).simplify(.15).exterior.coords)[:-1]; out.append([round(max(h, 2.2) * 10), np.round(r * [10, -10]).astype(int).ravel().tolist(), np.round(P * [10, -10]).astype(int).ravel().tolist()] + [int(lit(g, stations, spots))] + ([lie(at, P)] if at else [])); tally['at filling stations'] += out[-1][3]
        if held(g, markets): tables += [[round(x * 10), round(-n * 10), round(d)] for x, n, d in stands(g)]
    os.makedirs(os.path.dirname(dest), exist_ok=True); json.dump({'asOf': datetime.date.today().isoformat(), 'from': 'An open roof, as mapped in OpenStreetMap; its posts are ours', 'lit': 'The canopy of a filling station, as mapped in OpenStreetMap; its posts, pumps and lamps are ours', 'roofs': out} | ({'stands': tables} if tables else {}), open(dest, 'w'), separators=(',', ':')); print(len(out), 'roofs,', os.path.getsize(dest) // 1024, 'KB;', len(tables), 'stalls;', tally)

if __name__ == '__main__': sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); main()
