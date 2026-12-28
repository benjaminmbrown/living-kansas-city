"""CITY=<id> PYTHONPATH=tools/bake python tools/bake/test_aside.py"""
import unittest
import numpy as np
from aside import CLEAR, aside, ways


class Aside(unittest.TestCase):
    PATH = np.array([[-50, 0, 50, 0, 1.]]) # 2 m wide, from west to east

    def test_a_trunk_on_a_path_goes_to_the_nearer_edge_and_the_others_stay(self):
        """Someone who walks down the middle must not meet a trunk; a tree beside the path was right and must not wander."""
        was = np.array([[0, .4], [5, -.9], [10, 0], [20, 1.5], [0, 30.]]); now = aside(was, self.PATH)
        np.testing.assert_allclose(now[0], [0, 1 + CLEAR]); np.testing.assert_allclose(now[1], [5, -1 - CLEAR]); self.assertAlmostEqual(abs(now[2, 1]), 1 + CLEAR); np.testing.assert_array_equal(now[3:], was[3:])

    def test_where_paths_cross_it_does_not_go_from_one_onto_the_other(self):
        W = np.r_[self.PATH, [[0, -50, 0, 50, 1.]]]; now = aside(np.array([[.5, .3], [-.2, 4]]), W); self.assertTrue((np.abs(now) > 1.15).all(1)[0]); self.assertGreater(abs(now[1, 0]), 1.15)

    def test_a_tree_in_a_wide_road_with_no_edge_in_reach_stays(self):
        was = np.array([[0, 1.]]); np.testing.assert_array_equal(aside(was, np.array([[-50, 0, 50, 0, 14.]])), was)

    def test_ways_are_read_as_the_bake_lays_them_and_sidewalks_are_not(self):
        row = lambda mat, z, w: ([[x * 16, 0, (z + s * w / 2) * 16, 0] for x in (0, 10, 20) for s in (-1, 1)], [[mat, 0 if s < 0 else 255, w * 4, 0] for x in (0, 10, 20) for s in (-1, 1)])
        (p, a), (q, b) = row(28, 5, 2), row(27, 40, 9); W = ways(np.array(p + q, 'i2'), np.array(a + b, 'u1')); np.testing.assert_allclose(W, [[0, 5, 10, 5, 1], [10, 5, 20, 5, 1]])


if __name__ == '__main__': unittest.main()
