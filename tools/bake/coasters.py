"""The track of roller coasters in three dimensions: where it runs is OpenStreetMap's, how high it is comes from a laser survey's height map. Used by rides.py.

A height map only has the highest thing over each square metre. So where another leg, a tree or a roof is over the track, or the laser missed the thin rails, the height is not the track's. `fit` finds the line that
keeps closest to the survey while no steeper than a track can be; what sticks out of it, up or down, counts for little. Without a survey, or for a track younger than it, `guess` makes hills up, and the card must say so.
"""
import collections, json, math, os, sys
import numpy as np, shapely
from scipy.ndimage import gaussian_filter1d

import geo
STEP = 1. # metres between samples
class Survey:
    """Heights over the ground from <tx>_<ty>.npz files: `h` in 1/4 m, one byte for each metre, north first, with a margin."""
    def __init__(self, folder): self.dir, self.have = folder, {}
    def at(self, x, n):
        k = int(x // 1000), int(n // 1000)
        if k not in self.have: f = f'{self.dir}/{k[0]}_{k[1]}.npz'; self.have[k] = np.load(f)['h'][::-1] / 4 if os.path.exists(f) else None
        a = self.have[k]
        if a is None: return math.nan
        m = (a.shape[0] - 1000) // 2; return float(a[int(n - k[1] * 1000) + m, int(x - k[0] * 1000) + m])

def chains(ways):
    """Ways that meet at their ends, put together: lists of (way, turned round). A track with ends starts at one."""
    at = collections.defaultdict(list); left, out = set(ways), []
    for k, (ids, _, _) in ways.items(): at[ids[0]].append(k); at[ids[-1]].append(k)
    while left:
        k = min(left, key=lambda k: (min(len(at[ways[k][0][0]]), len(at[ways[k][0][-1]])) > 1, 'station' not in ways[k][2].get('roller_coaster:track', ''), k)); ids = ways[k][0]; back = len(at[ids[0]]) > 1 and len(at[ids[-1]]) == 1; end = ids[0] if back else ids[-1]; chain = [(k, back)]; left.discard(k)
        while True:
            q = next((q for q in at[end] if q in left), None)
            if q is None: break
            left.discard(q); ids = ways[q][0]; back = ids[0] != end; end = ids[0] if back else ids[-1]; chain.append((q, back))
        out.append(chain)
    return out

def mend(g, most=150.):
    """A track that nearly closes, closed by a smooth curve that leaves and arrives as the track runs. How high it is there the survey says, or if something else is over it, what is on both sides."""
    a, b = np.array(g[-1], float), np.array(g[0], float); gap = math.dist(a, b)
    if not 3 < gap < most: return list(g)
    way = lambda p, q: (np.array(q) - p) / math.dist(p, q); u, v = way(g[-3], g[-1]), way(g[0], g[2]); t = np.linspace(0, 1, max(4, int(gap / 2)))[1:, None]; h = .42 * gap
    return [*g, *((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * (a + u * h) + 3 * (1 - t) * t ** 2 * (b - v * h) + t ** 3 * b)]

def samples(line, step=STEP): n = max(2, int(round(line.length / step)) + 1); return np.array([line.interpolate(v).coords[0] for v in np.linspace(0, line.length, n)])

def crossed(P, others=None, near=4., apart=25):
    """Which points have another part of the track, or something of `others`, so near that the survey may show that instead."""
    d = np.hypot(*(P[:, None] - P[None]).transpose(2, 0, 1)); i = np.arange(len(P)); d[np.abs(i[:, None] - i[None]) * STEP < apart] = 99; out = d.min(1) < near
    return out if others is None else out | shapely.dwithin(shapely.points(P), others, near)

def fit(P, survey, roofed, others=None, top=64., steep=1.8):
    """Heights over the ground along the points P, and what share of the points the survey agrees with. `roofed` are the points under a roof, such as in a station."""
    d = np.gradient(P, axis=0); d /= np.maximum(np.hypot(*d.T), 1e-9)[:, None]; side = np.column_stack([-d[:, 1], d[:, 0]])
    seen = np.array([[survey.at(*(p + s * e)) for e in (-.8, 0, .8)] for p, s in zip(P, side)]); seen[seen < .5] = np.nan # a hole in the rails shows the ground
    unit = .5; H = np.arange(0, top + unit, unit); far = np.where(np.isnan(seen)[:, :, None], 9, np.abs(seen[:, :, None] - H)).min(1); cost = np.minimum(far, np.where(crossed(P, others), .5, 3.)[:, None]) # what is further off than this is something else
    cost[roofed] = np.minimum(np.abs(H - 1.8), 3) * .4 # by a platform
    reach = max(1, int(steep * STEP / unit)); best = cost[0]; came = []
    for c in cost[1:]:
        wide = np.pad(best, reach, constant_values=1e9); w = np.stack([wide[reach + s:reach + s + len(H)] + abs(s) * unit * .3 for s in range(-reach, reach + 1)]); k = w.argmin(0); came.append(k - reach); best = w[k, np.arange(len(H))] + c
    j = int(best.argmin()); out = [j]
    for k in came[::-1]: j = j + int(k[j]); out.append(j)
    y = H[np.array(out[::-1])]; close = np.nanmin(np.where(np.isnan(seen), 99, np.abs(seen - y[:, None])), axis=1) < 1.5; return gaussian_filter1d(y, 2.2, mode='nearest'), float(close.mean())

def guess(L, lift, high, low=2., wave=52.):
    """Made-up hills for a track of L metres: up the lift (from, to in metres), then ever lower hills."""
    s = np.arange(0, L + STEP / 2, STEP); a, b = lift; up = np.interp(s, [0, a, b, L], [low, low, high, low]); t = np.clip((s - b) / (L - b), 0, 1); hills = low + (high * (1 - .62 * t) - low) * (.5 + .5 * np.cos((s - b) / wave * math.tau)) ** 1.2 * np.clip((1 - t) / .1, 0, 1); return gaussian_filter1d(np.where(s <= b, up, hills), 3., mode='nearest')
