"""What the ground of a city's quarries looks like from the air, for "pits" of city.json (web/src/engine/canopy.ts).

    CITY=<id> python tools/bake/pits.py area.osm.pbf OUT_DIR AERIAL_DIR [AERIAL_DIR ...]

The map data has only the outline of a quarry; inside are bare rock, green banks, haul roads and ponds, and all of it moves on from year to year. An aerial picture shows them, in colour, a few metres a pixel.
AERIAL_DIR holds web map tiles of one zoom named zoom_x_y.jpg, from a source that may be used for this (in the United States, the public domain imagery of the USGS); with --list the tiles that are missing are printed, and nothing is made.
OUT_DIR gets pits.webp, the squares of 1000 metres that have a quarry packed side by side, each with PAD pixels of its surroundings, and index.json: which square is where. Needs cargo in PATH, as osm_cut.py does.
"""
import json, math, os, sys
import numpy as np, shapely
from PIL import Image

import geo

N, PAD, WIDE = 160, 8, 12 # pixels of a square, and round it, and squares in a row of the picture


def squares(shapes, near=30):
    """The squares that quarries are in, west to east and north to south."""
    out = set()
    for g in shapes:
        g = g.buffer(near); a, b, c, d = g.bounds
        out |= {(x, y) for x in range(math.floor(a / 1000), math.floor(c / 1000) + 1) for y in range(math.floor(b / 1000), math.floor(d / 1000) + 1) if g.intersects(shapely.box(x * 1000, y * 1000, x * 1000 + 1000, y * 1000 + 1000))}
    return sorted(out, key=lambda q: (-q[1], q[0]))


def spots(tx, ty, zoom, fine=3):
    """Where the pixels of a square are in web map tiles, north west first, `fine` spots a side in each pixel."""
    n = (N + 2 * PAD) * fine; s = 1000 / N / fine; e = tx * 1000 - PAD * 1000 / N + (np.arange(n) + .5) * s; m = (ty + 1) * 1000 + PAD * 1000 / N - (np.arange(n) + .5) * s
    lon, lat = geo.inv(*(np.asarray(q, float) for q in np.meshgrid(e, m))); r = np.radians(lat); k = 2 ** zoom
    return (lon + 180) / 360 * k, (1 - np.arcsinh(np.tan(r)) / math.pi) / 2 * k


def main():
    from osm_cut import areas
    a = [q for q in sys.argv[1:] if q != '--list']; pbf, out, *dirs = a; have = {}
    for d in dirs:
        for f in os.listdir(d):
            if f.endswith('.jpg') and f.count('_') == 2: have[tuple(map(int, f[:-4].split('_')))] = f'{d}/{f}'
    zoom = max(z for z, _, _ in have) if have else 15
    at = squares([shapely.make_valid(geo.to_local(g)) for _, _, g in areas([pbf], (geo.S, geo.W, geo.N, geo.E), ['landuse=quarry'])[1]]); assert 0 < len(at) < 255, len(at)
    rows, side = math.ceil(len(at) / WIDE), N + 2 * PAD; pic = np.zeros((rows * side, WIDE * side, 3), np.uint8) + 160; missing, cache = set(), {}
    for i, (tx, ty) in enumerate(at):
        u, v = spots(tx, ty, zoom); X, Y = np.floor(u).astype(int), np.floor(v).astype(int); big = np.full((*u.shape, 3), 160, float)
        for x, y in {(int(x), int(y)) for x, y in zip(X.ravel(), Y.ravel())}:
            if (zoom, x, y) not in have: missing.add((x, y)); continue
            if (x, y) not in cache: cache[x, y] = np.asarray(Image.open(have[zoom, x, y]).convert('RGB'), float)
            t = cache[x, y]; m = (X == x) & (Y == y); big[m] = t[np.minimum(((v[m] - y) * len(t)).astype(int), len(t) - 1), np.minimum(((u[m] - x) * len(t)).astype(int), len(t) - 1)]
        f = len(u) // side; r, c = divmod(i, WIDE); pic[r * side:(r + 1) * side, c * side:(c + 1) * side] = np.round(big.reshape(side, f, side, f, 3).mean((1, 3)))
    if '--list' in sys.argv: print(json.dumps([[zoom, *q] for q in sorted(missing)])); return
    os.makedirs(out, exist_ok=True); Image.fromarray(pic).save(f'{out}/pits.webp', quality=70, method=6, use_sharp_yuv=True)
    json.dump({'picture': 'pits.webp', 'n': N, 'pad': PAD, 'wide': WIDE, 'at': at}, open(f'{out}/index.json', 'w', newline='\n'), separators=(',', ':'))
    print(len(at), 'squares,', pic.shape[1], 'x', pic.shape[0], 'pixels,', os.path.getsize(f'{out}/pits.webp') // 1024, 'KB,', len(missing), 'aerial tiles missing')


if __name__ == '__main__': main()
