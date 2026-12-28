"""CITY=<id> python tools/bake/test_pits.py"""
import numpy as np
from shapely import box

import geo
from pits import N, PAD, spots, squares

# a quarry over the edge of a square is in both, one that ends well before it is not, and the north comes first
assert squares([box(900, 100, 1100, 200)]) == [(0, 0), (1, 0)] and squares([box(100, 100, 900, 200)]) == [(0, 0)] and squares([box(100, 900, 200, 1500)]) == [(0, 1), (0, 0)]
# the pixels of a square are where the map has them: its middle, and west to east, north to south
u, v = spots(3, -2, 15, 1); assert u.shape == (N + 2 * PAD,) * 2 and (np.diff(u, axis=1) > 0).all() and (np.diff(v, axis=0) > 0).all()
lon, lat = geo.inv(3500., -1500.); x = (lon + 180) / 360 * 2 ** 15; assert abs(u.mean() - x) < 1e-3
print('ok')
