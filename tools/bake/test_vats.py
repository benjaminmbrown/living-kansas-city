"""python tools/bake/test_vats.py: how vats.py reads the shape of a tank."""
import numpy as np, shapely, shapely.affinity
from shapely import Point
from vats import form, paint, round_, stack, swaps, CONCRETE, LIGHT, STEEL

c = round_(Point(100, 50).buffer(6)); assert c and abs(c[2] - 6) < .1
assert round_(shapely.box(0, 0, 9, 9)) is None and round_(shapely.affinity.scale(Point(0, 0).buffer(6), 1.4, 1)) is None # a square shed or an oval stays a building
v, u = np.mgrid[-9:10, -9:10] + .0; d = np.hypot(u, v)
cone = np.where(d < 6, 8 + 3 * (1 - d / 6), 0); s, top, eave = form(cone, d, 6); assert s == 'bin' and 10 < top < 11.3 and 7 < eave < 9.2, (s, top, eave)
s, top, eave = form(np.where(d < 6, 9., 0), d, 6); assert s == 'flat' and top == eave == 9
assert form(np.zeros_like(d) + .3, d, 6) is None # the outline is mapped and the survey saw bare ground: taken down, or not yet built
assert paint(True, 3, 18, None) == CONCRETE and paint(True, 5, 8, None) == STEEL and paint(False, 4, 6, None) == LIGHT
h = np.where(np.hypot(u - 2, v + 1) < 1.8, 40., 12.); e, s, top, r = stack(h, u, v); assert abs(e - 2) < .3 and abs(s + 1) < .3 and top == 40 and 1 < r < 2 # it stands two metres beside the point, over a roof
assert stack(np.full_like(d, 12.), u, v) is None and stack(np.where(d < .5, 40., 12.), u, v) is None and stack(np.where(u > 0, 30., 0.), u, v) is None # a bare roof, a bird, a wall
class Town: # a hall, and in it a box that is the chimney
    def on(self, g): return [(q, 0) for q in (shapely.box(-40, -40, 40, 40), shapely.box(-4, -4, 4, 4)) if q.intersects(g)]
assert 3.5 < swaps(Town(), 0, 0) < 5 and swaps(Town(), 20, 20) == 0 and swaps(Town(), 3, 0) == 0 # the hall stays
print('ok')
