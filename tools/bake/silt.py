"""The colour of each lake and river, for "silt" of city.json: a small picture laid over the map, that the water's shader reads.

    CITY=<id> python tools/bake/silt.py region.osm.pbf <tiles dir> OUT.png AERIAL [AERIAL ...]
    CITY=<id> python tools/bake/silt.py --missing region.osm.pbf AERIAL [AERIAL ...]     # one web map tile a line, as column and row, for each water without a picture

AERIAL are folders of pictures as greens.py reads them. A creek mapped as a line gets one from what shows of it between the trees. A lake gets the middle colour of its own pixels, away from its shore; a river the same for each stretch of some
kilometres, evened out with its neighbours, as one picture is darker than the next. Where the sun glares off the water, or there is no picture, it stays without: clear in OUT, and the map uses "lakeColor".
Each colour reaches a little beyond its shore, so that no edge shows. Nothing of the pictures but these colours is published.
"""
import json, math, os, sys
import numpy as np, shapely

ZOOM, CELL, SHORE, GLARE = 15, 4000., 12., 158 # the pictures' zoom; metres of river to a stretch; metres from the bank that count as bank; brighter than this is sun or ice
LEAST, WORTH, WIDE = 8000, 60000, 1024 # square metres of the smallest water with its own colour, and of the smallest worth fetching a picture for; pixels across OUT

def pieces(pbf):
    """(is it a river, shape) of each water, metres east and north. Settling ponds and basins too, as they look the strangest; rivers cut in stretches."""
    import geo
    from osm_cut import cut, outlines
    _, ways, rels = cut([pbf], (geo.S, geo.W, geo.N, geo.E), ['natural=water', 'r/natural=water']); (x0, x1), (y0, y1) = geo.fwd(np.array([geo.W, geo.E]), np.array([geo.S, geo.N])); land = shapely.box(x0, y0, x1, y1); out = []
    for _, t, s in outlines(ways, rels, ['natural=water']):
        if t.get('natural') != 'water': continue
        for g in shapely.get_parts(shapely.intersection(shapely.make_valid(geo.to_local(s)), land)):
            if g.geom_type != 'Polygon' or g.area < LEAST: continue
            if t.get('water') != 'river' and g.area < 5e6: out.append((False, g)); continue
            a, b, c, d = g.bounds; out += [(True, q) for u in np.arange(a // CELL * CELL, c, CELL) for v in np.arange(b // CELL * CELL, d, CELL) for q in shapely.get_parts(g.intersection(shapely.box(u, v, u + CELL, v + CELL))) if q.geom_type == 'Polygon' and q.area > LEAST]
    return out

def creeks(pbf):
    """The rivers and creeks that are mapped as lines and have a name: name to lines."""
    import geo
    from osm_cut import cut
    _, ways, _ = cut([pbf], (geo.S, geo.W, geo.N, geo.E), ['waterway=river']); out = {}
    for _, p, t in ways.values():
        if t.get('name') and not t.get('tunnel') and len(p) > 1: out.setdefault(t['name'], []).append(shapely.LineString(np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T))))
    return out

def open_water(rgb):
    """The middle colour of pixels on the line of a creek, without the leaves over it, the shade of the banks and concrete; None if too few are left."""
    c = np.asarray(rgb, float).reshape(-1, 3); k = c[(2 * c[:, 1] - c[:, 0] - c[:, 2] < 14) & (c.mean(1) > 45) & (c.mean(1) < 150)]; return np.median(k, 0) if len(k) >= 50 else None

def tile(x, n):
    """Column and row of the web map, with fractions, of points in metres."""
    import geo
    lo, la = geo.inv(np.asarray(x, float), np.asarray(n, float)); m = 2 ** ZOOM; return (np.asarray(lo) + 180) / 360 * m, (1 - np.arcsinh(np.tan(np.radians(la))) / math.pi) / 2 * m

def inner(g):
    q = g.buffer(-SHORE); return g if q.is_empty else q

def middle(rgb):
    """The middle colour of pixels, without those the sun glares from; None if it glares from most."""
    rgb = np.asarray(rgb, float).reshape(-1, 3); keep = rgb.mean(1) < GLARE
    return np.median(rgb[keep], 0) if len(rgb) >= 12 and keep.mean() > .5 else None

def paint(c, dark=.055):
    """What the shader takes for a colour seen from the air. It adds the light of the sky, which the picture already holds and which is blue, so bright water is held back, the more the brighter, and made a little greyer and warmer."""
    v = (np.asarray(c, float) / 255) ** 2.2; k = float(v @ (.3, .59, .11)); f = min(1., (k / dark) ** -.62); v = (v * .9 + k * .1) * f * (1 + (1 - f) * np.array([.1, 0., -.24])); return v ** (1 / 2.2) * 255

def even(at, colours, wide, reach=14000.):
    """Each stretch of a wide river as the middle of itself and the wide ones near it. A creek beside it has water of its own, and stays as it is."""
    at = np.asarray(at, float); C = np.asarray(colours, float); W = np.asarray(wide, bool); return [np.median(C[W & (np.hypot(*(at - p).T) < reach)], 0) if w else c for p, c, w in zip(at, C, W)]

def wide(g):
    return 2 * g.area / g.length > 90 # metres from bank to bank

def main():
    sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); from PIL import Image
    import geo
    A = [a for a in sys.argv[1:] if a != '--missing']; ask = '--missing' in sys.argv; W = pieces(A[0]); folders = A[1:] if ask else A[3:]
    have = {f[:-4]: f'{d}/{f}' for d in reversed(folders) for f in os.listdir(d) if f.endswith('.jpg')}; seen, book = {}, {}
    def pixels(g):
        q = g.buffer(-SHORE); got, any_ = [], False
        if q.is_empty: return None, False
        a, b, c, d = q.bounds; (i0, i1), (j1, j0) = tile([a, c], [b, d])
        for i in range(int(i0), int(i1) + 1):
            for j in range(int(j0), int(j1) + 1):
                f = have.get(f'{ZOOM}_{i}_{j}')
                if not f: continue
                if f not in book: # where its pixels are, and what they show
                    if len(book) > 400: book.clear()
                    k = np.arange(2, 256, 4); m = 2 ** ZOOM; lo = (i + (k + .5) / 256) / m * 360 - 180; la = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (j + (k + .5) / 256) / m)))); L, M = np.meshgrid(lo, la); x, n = geo.fwd(L.ravel(), M.ravel()); book[f] = (x, n, np.asarray(Image.open(f).convert('RGB'))[2::4, 2::4].reshape(-1, 3))
                x, n, p = book[f]; hit = shapely.contains_xy(q, x, n)
                if hit.any(): any_ = True; got.append(p[hit])
        return (np.concatenate(got) if got else None), any_
    found = [(r, g, *pixels(g)) for r, g in W]
    if ask:
        T = {tuple(int(v) for v in tile(*inner(g).representative_point().coords[0])) for r, g, p, any_ in found if not any_ and g.area > WORTH}
        for i, j in sorted(T): print(i, j)
        return
    rows = [(r, g, c) for r, g, p, _ in found if p is not None and (c := middle(p)) is not None]; rivers = [k for k, (r, *_) in enumerate(rows) if r]
    if rivers:
        for k, c in zip(rivers, even([rows[k][1].centroid.coords[0] for k in rivers], [rows[k][2] for k in rivers], [wide(rows[k][1]) for k in rivers])): rows[k] = (True, rows[k][1], c)
        at = np.array([rows[k][1].centroid.coords[0] for k in rivers]) # a stretch without a picture is as the nearest one, or the river would change its colour there
        W_ = np.array([wide(rows[k][1]) for k in rivers]) # and as wide as it, where there is one
        rows += [(True, g, rows[rivers[int(np.argmin(np.hypot(*(at - g.centroid.coords[0]).T) + 1e6 * (W_ != wide(g))))]][2]) for r, g, p, _ in found if r and (p is None or middle(p) is None)]
    from rasterio.features import rasterize
    from rasterio.transform import from_origin
    from scipy.ndimage import distance_transform_edt
    (x0, x1), (y0, y1) = geo.fwd(np.array([geo.W, geo.E]), np.array([geo.S, geo.N])); step = (x1 - x0) / WIDE; high = int(math.ceil((y1 - y0) / step)); T = from_origin(x0, y1, step, step)
    lines = {}
    for name, L in creeks(A[0]).items(): # one colour for all of it, as little of it shows between the trees
        P = np.array([q.interpolate(d).coords[0] for q in L for d in np.arange(10, q.length, 20)]).reshape(-1, 2)
        if not len(P): continue
        X, Y = tile(P[:, 0], P[:, 1]); at = {}
        for a, b in zip(X, Y):
            if f := have.get(f'{ZOOM}_{int(a)}_{int(b)}'): at.setdefault(f, []).append((int(b % 1 * 256), int(a % 1 * 256)))
        c = open_water(np.concatenate([np.asarray(Image.open(f).convert('RGB'))[tuple(np.array(v).T)] for f, v in at.items()])) if at else None
        if c is not None: lines[name] = len(rows); rows.append((False, shapely.union_all(L).buffer(10), c)); print('creek', name, np.round(c).astype(int).tolist())
    none = [g for r, g, p, _ in found if not (r and rivers) and (p is None or middle(p) is None)]; order = sorted(range(len(rows)), key=lambda k: -rows[k][1].area)
    ids = rasterize([(rows[k][1], k + 1) for k in lines.values()] + [(g, 60000) for g in none] + [(rows[k][1], k + 1) for k in order if k not in lines.values()], (high, WIDE), transform=T, fill=0, dtype='uint16', all_touched=True) # small ones last, as they are easily lost beside a large one
    far, near = distance_transform_edt(ids == 0, return_indices=True); near = ids[tuple(near)]; near[far > 3] = 0; K = np.zeros((60001, 4), np.uint8)
    for k, (_, _, c) in enumerate(rows): K[k + 1] = [*np.round(paint(c)), 255]
    os.makedirs(os.path.dirname(os.path.abspath(A[2])), exist_ok=True); im = Image.fromarray(K[near]); im.save(A[2], optimize=True)
    print(len(rows), 'waters and stretches with a colour,', len(rivers), 'of rivers;', len(none), 'without;', os.path.getsize(A[2]) // 1000, 'kB', im.size, 'box', [round(float(v), 1) for v in (x0, -y1, WIDE * step, high * step)])
    for k in [k for k in rivers if not wide(rows[k][1])]: print('narrow', [round(float(v)) for v in rows[k][1].centroid.coords[0]], np.round(rows[k][2]).astype(int).tolist())

if __name__ == '__main__': main()
