"""CITY=<id> python tools/bake/test_masses.py"""
import numpy as np, shapely
from masses import THIN, height, one, stack, written

def survey(shape, w=60, d=40, ground=200., turn=.4):
    """Points every half metre over a building of `shape(u, v)` metres and the ground round it, turned as streets are."""
    u, v = (q.ravel() for q in np.meshgrid(np.arange(-10, w + 10, .5) + .25, np.arange(-10, d + 10, .5) + .25)); inside = (u > 0) & (u < w) & (v > 0) & (v < d); z = np.where(inside, shape(u, v), 0) + ground; c, s = np.cos(turn), np.sin(turn)
    return shapely.Polygon([(p * c - q * s, p * s + q * c) for p, q in ((0, 0), (w, 0), (w, d), (0, d))]), u * c - v * s, u * s + v * c, z, np.where(inside, 1, 2)

steps = lambda u, v: np.where((u > 20) & (u < 40) & (v > 12) & (v < 28), 90., np.where((u > 10) & (u < 50) & (v > 6) & (v < 34), 60., 20.))
f, x, n, z, c = survey(steps); r = one(f, x, n, z, c, [(50., None)]); assert not isinstance(r, str), r
parts, back, was, now = r; tops = [round(t) for _, _, t in parts]; assert tops == [20, 60, 90], tops; assert now < 1.5 < was # three storeys plans, where one block was
for (g, _, _), want in zip(parts, (2400, 40 * 28, 20 * 16)): assert abs(g.area - want) < .1 * want, (g.area, want)
assert all(low < below for (_, low, _), (_, _, below) in zip(parts[1:], parts)) # no gap between one and the next
for low, top, at, holes, roof in written(parts, back): # roofs face up, and lie where the building does
    p = np.array(at).reshape(-1, 2) / 10; assert f.buffer(.3).contains(shapely.Polygon(p * [1, -1])); a, b, d = p[np.array(roof).reshape(-1, 3)].transpose(1, 0, 2); assert ((b[:, 0] - a[:, 0]) * (d[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (d[:, 0] - a[:, 0]) < 0).all()
assert one(f, x, n, z, c, [(20., None), (60., shapely.Polygon(back(parts[1][0].exterior))), (90., shapely.Polygon(back(parts[2][0].exterior)))]) == 'as good already'
f, x, n, z, c = survey(lambda u, v: 0 * u + 6.); assert one(f, x, n, z, c, [(80., None)]) == 'not tall in the survey' # a tower built after the flight stays
f, x, n, z, c = survey(lambda u, v: 0 * u + 40.); assert one(f, x, n, z, c, [(120., None)]) == 'built since the survey'; assert one(f, x[:50], n[:50], z[:50], c[:50], [(40., None)]) == 'few points'
print('ok')
