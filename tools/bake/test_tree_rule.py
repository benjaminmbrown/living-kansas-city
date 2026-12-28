"""The rule for a tree suits the survey: one with few echoes must not lose its trees, and a good one is read as ever."""
import os, sys
import numpy as np
os.environ.setdefault('CITY', 'kansas-city'); sys.path[:0] = [os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../cities/kansas-city/bake')]
from trees import _free, rule, tops

assert rule(.8) == (.42, False)
need, close = rule(.4); assert close and .15 < need < .25
H = np.zeros((60, 60)); y, x = np.ogrid[:60, :60]; H[(x - 30) ** 2 + (y - 30) ** 2 < 25] = 15; H[28:32, 28:32] = 17; no = np.zeros_like(H, bool); echo = np.full_like(H, .3)
assert not len(tops(H, echo, no)) and len(tops(H, echo * (.42 / need), no)) == 1  # the tree that the usual rule dropped
r = np.array([[500., 500, 30, 2], [600, 600, 30, 2], [502, 500, 8, 2]]); assert len(_free(r, 0, 0, [], np.array([[500., 500]]))) == 2  # a mast goes, the bush at its foot stays
print('tree rule: ok')
