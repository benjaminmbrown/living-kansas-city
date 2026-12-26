"""CITY=<id> PYTHONPATH=tools/bake python tools/bake/test_cleared.py"""
import unittest
import numpy as np, shapely
from cleared import bare


class Cleared(unittest.TestCase):
    def test_only_green_ground_inside_the_ring_goes_bare(self):
        """A street through the site must stay a street, and the wood next door a wood."""
        east = np.array([1, 2, 1, 5, 6, 5, 50, 51, 50.]); north = np.array([1, 1, 2, 5, 5, 6, 5, 5, 6.]); street = 9
        oa = np.array([[2, 7, 7, 200]] * 3 + [[street, 1, 2, 3]] * 3 + [[2, 7, 7, 200]] * 3, dtype=np.uint8); was = oa.copy()
        self.assertEqual(bare(oa, np.arange(9).reshape(3, 3), east, north, shapely.box(0, 0, 10, 10)), 1)
        self.assertEqual(oa[:3].tolist(), [[15, 128, 0, 200]] * 3); np.testing.assert_array_equal(oa[3:], was[3:])


if __name__ == '__main__': unittest.main()
