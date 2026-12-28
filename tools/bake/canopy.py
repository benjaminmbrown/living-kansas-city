"""How much of the ground is under trees, as one small picture of the whole city, from the trees in the tiles.
Single trees are only loaded near by; the ground further off takes their color from this (city.json "canopy").

    python tools/bake/canopy.py TILES OUT.webp [metres a pixel, 24]

Prints the box for city.json: [west edge x, north edge z, width, height] in map metres. White is ground wholly under crowns.
"""
import glob, os, sys
import numpy as np
from PIL import Image

from relight import load

SC = 32767 / 16


def radius(t, c):
    """Of each crown in metres: as measured, but no narrower than web/src/engine/crowns.ts draws it, or what goes with its height."""
    c = np.where((c > 0) & (c < t[:, 3] * .2), c + (t[:, 3] * .2 - c) * .8, c)
    return np.where(c > 0, c * .1, np.minimum(t[:, 3] * .1 * .37, 6.4))


def add(area, px, x0, z0, x, z, r):
    """Each crown's area, shared out among the four pixels about its foot."""
    u, v = (x - x0) / px - .5, (z - z0) / px - .5; i, j = np.floor(u).astype(int), np.floor(v).astype(int); fu, fv = u - i, v - j; a = np.pi * r * r
    for di, dj, w in ((0, 0, (1 - fu) * (1 - fv)), (1, 0, fu * (1 - fv)), (0, 1, (1 - fu) * fv), (1, 1, fu * fv)):
        m, n = j + dj, i + di; ok = (m >= 0) & (n >= 0) & (m < area.shape[0]) & (n < area.shape[1]); np.add.at(area, (m[ok], n[ok]), (a * w)[ok])


def cover(area, px):
    """Crowns overlap: the share of a pixel that at least one of them covers."""
    return 1 - np.exp(-area / (px * px))


def small(pic):
    """Half the size, for small phones: each pixel the mean of four, so woods keep their share."""
    return pic.resize((pic.width // 2, pic.height // 2), Image.BOX)


def small_name(out):
    a, b = os.path.splitext(out); return f'{a}-small{b}'


def main(tiles, out, px=24.):
    files = glob.glob(f'{tiles}/t/*.bin.gz'); at = [tuple(map(int, os.path.basename(f).split('.')[0].split('_'))) for f in files]
    xs, ys = [a for a, _ in at], [b for _, b in at]; x0, z0, w, h = min(xs) * 1000, -(max(ys) + 1) * 1000, (max(xs) - min(xs) + 1) * 1000, (max(ys) - min(ys) + 1) * 1000
    W, H = int(np.ceil(w / px)), int(np.ceil(h / px)); area, trees, empty = np.zeros((H, W)), 0, 0
    for f, (tx, ty) in zip(files, at):
        _, s = load(f); t = s.get('t')
        if t is None or not len(t): empty += 1; continue
        t = np.asarray(t, float); trees += len(t); c = np.asarray(s['c'], float).ravel() if 'c' in s else np.zeros(len(t))
        add(area, px, x0, z0, tx * 1000 + 500 + t[:, 0] / 16, -(ty * 1000 + 500) + t[:, 2] / 16, radius(t, c))
    k = cover(area, px); pic = Image.fromarray(np.uint8(np.round(k * 255))); pic.convert('RGB').save(out, quality=62, method=6)
    small(pic).convert('RGB').save(small_name(out), quality=62, method=6)
    print(f'{trees} trees from {len(files)} tiles, {empty} of them without any; {W} x {H} pixels, {os.path.getsize(out) // 1024} KB, {k.mean():.0%} under trees; box', [x0, z0, W * px, H * px])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], *map(float, sys.argv[3:4]))
