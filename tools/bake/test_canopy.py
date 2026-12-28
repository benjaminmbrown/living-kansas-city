"""python tools/bake/test_canopy.py"""
import numpy as np
from canopy import add, cover, radius

a = np.zeros((10, 10)); add(a, 24., 0., 0., np.array([36.]), np.array([60.]), np.array([5.]))
assert abs(a[2, 1] - np.pi * 25) < 1e-9 and abs(a.sum() - a[2, 1]) < 1e-9, 'a tree at the middle of a pixel belongs to it alone: x to the right, z down'
b = np.zeros((10, 10)); add(b, 24., 0., 0., np.array([-500.]), np.array([60.]), np.array([5.])); assert b.sum() == 0, 'a tree off the picture must not wrap round to the other side'
one, many = cover(np.array([200.]), 24.)[0], cover(np.array([5760.]), 24.)[0]; assert .25 < one < .35 and .99 < many <= 1, 'dense crowns overlap and never cover more than all'
r = radius(np.array([[0, 0, 0, 100], [0, 0, 0, 400]], float), np.array([22., 0.])); assert r[0] == 2.2 and r[1] == 6.4, 'the measured crown counts first; tall trees without one are not wider than the map draws them'
print('canopy: ok')
