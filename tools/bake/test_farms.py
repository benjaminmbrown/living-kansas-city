"""Checks of farms.py. Run: python tools/bake/test_farms.py"""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from shapely import STRtree
from shapely.geometry import box, Polygon
import farms
from farms import GRASS, MEADOW, PASTURE, heading, kind, mark, pick

CROPS, EVEN = ['corn', 'soybeans'], {'corn': 1, 'soybeans': 1}
class Fields(unittest.TestCase):
    def test_rows_follow_the_long_side(self):
        self.assertEqual(heading(box(0, 0, 800, 200)), 0); self.assertEqual(heading(box(0, 0, 200, 800)), 128)
        self.assertEqual(heading(Polygon([(0, 0), (600, 600), (500, 700), (-100, 100)])), 192) # runs north-east, which in the scene is a quarter turn back
    def test_what_the_map_says_wins_over_the_guess(self):
        self.assertEqual(kind('w1', {'landuse': 'farmland', 'crop': 'soy'}, 1e5, False, CROPS, {'corn': 1}), (2, True)); self.assertEqual(kind('w1', {'landuse': 'farmland'}, 1e5, False, CROPS, {'corn': 1}), (1, False))
        self.assertEqual(kind('w1', {'landuse': 'farmland', 'crop': 'hay'}, 1e5, False, CROPS, EVEN), (MEADOW, True))
    def test_a_meadow_is_a_pasture_only_by_a_farmyard_and_of_some_size(self):
        m = {'landuse': 'meadow'}; self.assertEqual(kind('w1', m, 5e4, True, CROPS, EVEN), (PASTURE, False)); self.assertEqual(kind('w1', m, 5e4, False, CROPS, EVEN)[0], MEADOW); self.assertEqual(kind('w1', m, 900, True, CROPS, EVEN)[0], MEADOW)
    def test_a_guess_is_the_same_each_time_and_keeps_to_the_shares(self):
        a = [pick(f'w{i}', {'corn': 3, 'soybeans': 1}) for i in range(4000)]; self.assertEqual(a, [pick(f'w{i}', {'corn': 3, 'soybeans': 1}) for i in range(4000)]); self.assertAlmostEqual(a.count('corn') / 4000, .75, delta=.03)
    def test_ground_goes_by_the_shape_it_was_cut_from_where_shapes_overlap(self):
        """A small field lies on a large meadow: a piece of the meadow under the field must stay meadow, or crops would show past the field's edge."""
        tree = STRtree([box(0, 0, 100, 100), box(40, 40, 60, 60)]); num, codes = np.array([7, 300]), np.array([[10, MEADOW], [20, 1]], 'u1')
        e = np.array([0, 100, 0, 40, 60, 40.]); n = np.array([0, 100, 100, 40, 60, 60.]); oa = np.array([[GRASS, 128, 0, 7]] * 3 + [[GRASS, 128, 0, 300 % 256]] * 3, 'u1'); e = np.r_[e, e[:3]]; n = np.r_[n, n[:3]]; oa = np.r_[oa, [[2, 128, 0, 7]] * 3].astype('u1')
        self.assertEqual(mark(oa, np.arange(9).reshape(3, 3), e, n, tree, num, codes).tolist(), [2, 0, 2]); self.assertEqual(oa[:, 1:3].tolist(), [[10, MEADOW]] * 3 + [[20, 1]] * 3 + [[128, 0]] * 3) # and a wood in the same spot is left alone
if __name__ == '__main__': unittest.main()
