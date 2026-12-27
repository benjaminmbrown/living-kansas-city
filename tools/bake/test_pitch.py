"""Run with: python tools/bake/test_pitch.py"""
import numpy as np, shapely
from pitch import cover, fit, hips, rise, tile

def turned(g, deg=20): return shapely.affinity.rotate(g, deg, origin=(0, 0))
import shapely.affinity
L = turned(shapely.union_all([shapely.box(-30, -8, 30, 8), shapely.box(14, -8, 30, 40)]))
T, rects = cover(L); assert len(rects) == 2, rects # a wing each
def survey(e, s, noise=.2):
    g = np.random.default_rng(1); return lambda x, y: e + s * rise(rects, *(T @ np.array([x, y]))) + g.normal(0, noise, len(x))
_, r, e, s, gabled = fit(L, survey(10, .45)); assert not gabled; assert abs(e - 10) < .2 and abs(s - .45) < .04 # the eaves and slope that are there
assert fit(L, survey(10, 0)) is None, 'a flat roof stays flat'
assert fit(L, lambda x, y: np.full(len(x), np.nan)) is None, 'no survey, no roof'
g = np.random.default_rng(2); assert fit(L, lambda x, y: g.uniform(3, 15, len(x))) is None, 'trees over a roof are not a roof'
B = turned(shapely.box(-20, -7, 20, 7), 35); TB, rb = cover(B); assert fit(B, lambda x, y: 6 + .5 * rise(rb, *(TB @ np.array([x, y])), True))[4], 'a barn has gables'
V, I = hips(TB, rb, 6, .5, True); assert np.ptp(V[V[:, 2] > 8][:, :2] @ TB.T, 0).max() > 39, 'and its ridge runs from end to end'
V, I = hips(T, rects, 10, .45); n = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); assert (n[:, 2] > 0).all(), 'every side faces up'
assert abs(V[:, 2].max() - (10 + .45 * 8)) < .3
# in a tile: walls down to the eaves, the roof on top, and the next building left alone
def block(poly, h, r):
    c = shapely.get_coordinates(poly)[:-1]; k = len(c); t = [q for q in shapely.get_parts(shapely.constrained_delaunay_triangles(poly))]; p = [[x * 16, 3000 + z * 16, -y * 16, z * 8] for z in (-4, h) for x, y in c]; i = [[j, (j + 1) % k, k + j] for j in range(k)] + [[(j + 1) % k, k + (j + 1) % k, k + j] for j in range(k)]
    for q in t: i.append([k + int(np.argmin(np.hypot(*(c - w).T))) for w in shapely.get_coordinates(q)[:3]])
    return np.round(p).astype('i2'), np.tile(np.array([4, r, h, 0], 'u1'), (2 * k, 1)), np.array(i), [round(v * 4) for v in poly.bounds] + [750, 750 + h * 4, 0]
far = shapely.box(100, 100, 140, 130); a, b = block(L, 13, 9), block(far, 13, 77); S = {'p': np.concatenate([a[0], b[0]]), 'a': np.concatenate([a[1], b[1]]), 'i': np.concatenate([a[2], b[2] + len(a[0])]).ravel().astype('u2'), 'info': np.array([a[3], b[3]], 'i2')}
was = S['p'].copy(); look = survey(10, .45); assert tile(S, lambda x, y: np.where(x > 90, 13., look(x, y))) == (2, 1)
assert S['p'][:len(a[0]), 3].max() / 8 - 10 < .2 and abs(int(S['p'][:len(a[0]), 1].max()) - 3000 - 2 * int(S['p'][:len(a[0]), 3].max())) < 2
k = slice(len(a[0]), len(was)); assert (S['p'][k] == was[k]).all() and S['info'][1, 5] == 802 and abs(S['info'][0, 5] / 4 - 750 / 4 - 13.6) < .4 and S['i'].max() == len(S['p']) - 1
S = {'p': a[0].copy(), 'a': a[1], 'i': a[2].ravel().astype('u2'), 'info': np.array([a[3]], 'i2')}; assert tile(S, survey(30, .45)) == (1, 0), 'a survey of something far taller is not of this building'
tank = shapely.Point(50, 50).buffer(15, quad_segs=6); T, r, e, s, _ = fit(tank, lambda x, y: 12 + .2 * (15 - np.hypot(x - 50, y - 50))); assert r == [] and abs(e - 12) < .1 and abs(s - .2) < .02, 'a tank is round'
from pitch import circle, cone; V, I = cone(tank, e, s); n = np.cross(V[I[:, 1]] - V[I[:, 0]], V[I[:, 2]] - V[I[:, 0]]); assert (n[:, 2] > 0).all() and abs(V[-1, 2] - 15) < .2 and circle(shapely.box(0, 0, 9, 9)) is None and circle(L) is None
print('pitch: ok')
