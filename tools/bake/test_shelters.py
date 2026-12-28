"""python tools/bake/test_shelters.py"""
import sys, tempfile, numpy as np, shapely
from shapely.affinity import rotate
from shelters import PAD, held, lie, lit, stands, posts, surveyed

for w, d, rows in ((20, 6, 2), (6, 20, 2), (12, 2, 1), (40, 24, 4)): # posts stand under the roof, in rows along its longer side, and are not far apart
    g = rotate(shapely.box(0, 0, w, d), 30); p = posts(g); assert shapely.contains_xy(g, p[:, 0], p[:, 1]).all(); assert len(p) % rows == 0 and len(p) >= 2 * rows, (w, d, len(p))
    near = np.sort(np.hypot(*(p[:, None] - p[None]).transpose(2, 0, 1)), 1)[:, 1]; assert near.max() < 12 and near.min() > 1
bent = shapely.Polygon([(0, 0), (30, 0), (30, 8), (8, 8), (8, 30), (0, 30)]); p = posts(bent); assert len(p) and shapely.contains_xy(bent, p[:, 0], p[:, 1]).all() # none in the yard of a bent one
ring = shapely.Point(0, 0).buffer(9).difference(shapely.Point(0, 0).buffer(7.9)).intersection(shapely.box(-9, 0, 9, 9)); p = posts(ring); assert len(p) > 1 and shapely.dwithin(ring, shapely.points(p), .5).all() # a narrow curved one does not float
with tempfile.TemporaryDirectory() as t: # the survey says how high; row 0 is north
    h = np.zeros((1030, 1030), 'u1'); h[1000 + PAD - 220:1000 + PAD - 200, 100 + PAD:130 + PAD] = 18; np.savez(f'{t}/2_3.npz', h=h)
    assert surveyed(t, shapely.box(2100, 3200, 2130, 3220)) == 4.5; assert surveyed(t, shapely.box(2100, 3300, 2130, 3320)) is None; assert surveyed(t, shapely.box(9100, 3300, 9130, 3320)) is None
land, mark = shapely.STRtree([shapely.box(0, 0, 60, 50)]), shapely.STRtree([shapely.Point(200, 200)]); far = lambda x, y, w=20: shapely.box(x, y, x + w, y + 8)
assert lit(far(10, 10), land, mark) and lit(far(210, 205), land, mark) and not lit(far(300, 300), land, mark) and not lit(far(10, 10, 5), land, mark) # not a small roof over a door
assert lie(lambda x, n: 300 + x * .1, np.array([[0, 0], [10, 0], [20, 5]])) == [3000, 0, 10, 20] # up the slope: the first, then each against it
shed = shapely.box(0, 0, 50, 12); q = stands(shed); assert len(q) == 28 and all(shed.contains(shapely.Point(x, n)) for x, n, _ in q)
for x, n, d in q: assert abs(n + np.cos(np.radians(d)) * (6 - 2.4) - 6) < .01 and abs(np.sin(np.radians(d))) < .01 # every seller looks to the way through the middle
assert held(shed, shapely.STRtree([shapely.box(-1, -1, 51, 13)])) and not held(shed, shapely.STRtree([shapely.box(-90, -90, 200, 100)])) # the quarter around it is no stall
print('ok')
