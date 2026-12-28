"""The light of the street lamps from afar, as one small picture of the whole city, from the lamps in the tiles.
Single lamps are only loaded near by; the ground further off glows with this at night (city.json "glow").

    python tools/bake/lampglow.py TILES OUT.webp [metres a pixel, 48]

Prints the box for city.json: [west edge x, north edge z, width, height] in map metres. Each lamp gives the light of its kind (shared/lamps.json); the picture
holds the square root of it, so that a village street and a highway junction both show.
"""
import glob, json, os, sys
import numpy as np
from PIL import Image

from canopy import add
from relight import load

FULL = 14.  # lamps of strength 1 on a pixel of 48 m that make it white
KINDS = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../shared/lamps.json')))['types']


def light(k):
    """Colour times strength of each lamp, by its kind; a kind that is not known is the plain one, as on the map."""
    t = np.array([[c * l['strength'] for c in l['color']] for l in KINDS]); return t[np.where((k >= 0) & (k < len(t)), k, 0)]


def main(tiles, out, px=48.):
    files = glob.glob(f'{tiles}/t/*.bin.gz'); at = [tuple(map(int, os.path.basename(f).split('.')[0].split('_'))) for f in files]
    xs, ys = [a for a, _ in at], [b for _, b in at]; x0, z0, w, h = min(xs) * 1000, -(max(ys) + 1) * 1000, (max(xs) - min(xs) + 1) * 1000, (max(ys) - min(ys) + 1) * 1000
    W, H = int(np.ceil(w / px)), int(np.ceil(h / px)); sums, n, none = [np.zeros((H, W)) for _ in range(3)], 0, 0
    for f, (tx, ty) in zip(files, at):
        _, s = load(f); l = s.get('l')
        if l is None or not len(l): none += 1; continue
        l = np.asarray(l).reshape(-1, 4); n += len(l); e = light(l[:, 3].astype(int)); x, z = tx * 1000 + 500 + l[:, 0] / 16, -(ty * 1000 + 500) + l[:, 2] / 16
        for i in range(3): add(sums[i], px, x0, z0, x, z, np.sqrt(e[:, i] / np.pi))
    v = np.stack(sums, -1) / (FULL * (px / 48) ** 2); v /= np.maximum(1, v.max(-1, keepdims=True)); Image.fromarray(np.uint8(np.round(np.sqrt(v) * 255))).save(out, quality=78, method=6)
    print(f'{n} lamps from {len(files)} tiles, {none} of them without any; {W} x {H} pixels, {os.path.getsize(out) // 1024} KB, {(v.max(-1) >= 1).mean():.2%} white; box', [x0, z0, W * px, H * px])


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], *map(float, sys.argv[3:4]))
