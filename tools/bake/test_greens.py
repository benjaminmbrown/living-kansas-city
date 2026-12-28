"""CITY=<id> PYTHONPATH=tools/bake python tools/bake/test_greens.py"""
import unittest
import numpy as np, shapely
from greens import LAND, cut, green, lawn, outlines, under


def size(P, I):
    c = P[I][:, :, [0, 2]]; return np.abs((c[:, 1, 0] - c[:, 0, 0]) * (c[:, 2, 1] - c[:, 0, 1]) - (c[:, 1, 1] - c[:, 0, 1]) * (c[:, 2, 0] - c[:, 0, 0])) / 2


class Greens(unittest.TestCase):
    def test_grass_and_leaves_are_green_and_what_is_built_is_not(self):
        """Colours measured on the aerial: a field, a lawn and trees on one side, two car parks, a tile roof and a drive on the other."""
        g = green(np.array([[108, 120, 88], [100, 117, 86], [73, 90, 76], [173, 170, 166], [107, 106, 116], [189, 138, 117], [183, 184, 175]], 'u1')); self.assertGreater(g[:3].min(), .055); self.assertLess(g[3:].max(), .055)

    def test_a_tree_in_a_car_park_does_not_make_a_lawn_and_one_on_a_lawn_no_hole(self):
        """The crown is green in the picture either way; the ground beside it tells."""
        for ground, want in ((0., False), (.14, True)):
            g = np.full((60, 60), ground, 'f4'); g[25:32, 25:32] = .13; known = np.ones((60, 60), bool); known[25:32, 25:32] = False
            self.assertEqual(lawn(g, known).all() if want else lawn(g, known).any(), want)

    def test_specks_are_left_out_and_a_lawn_keeps_its_size(self):
        g = np.zeros((100, 100), 'f4'); g[5:8, 5:8] = .15; g[40:70, 30:80] = .15; on = lawn(g, np.ones((100, 100), bool)); self.assertFalse(on[:20, :20].any())
        a = sum(p.area for p in outlines(on, 0, 200)); self.assertAlmostEqual(a, 30 * 50 * 4, delta=300); p = max(outlines(on, 0, 200), key=lambda p: p.area); self.assertLess(abs(p.centroid.y - (200 - 110)), 2) # rows run south

    def test_a_lawn_with_several_car_parks_in_it_keeps_them_all(self):
        """Holes with different numbers of corners once stopped the bake."""
        on = np.ones((60, 60), bool); on[10:20, 10:20] = False; on[30:50, 30:40] = False; on[40:50, 40:50] = False; p, = outlines(on, 0, 120); self.assertEqual(len(p.interiors), 2); self.assertAlmostEqual(p.area, on.sum() * 4, delta=on.sum() * 4 * .015)

    def test_a_lawn_goes_on_under_the_street_beside_it_and_not_over_the_car_park(self):
        on = np.zeros((50, 50), bool); on[:20] = True; new = under(on, [shapely.box(0, 48, 100, 60)], 0, 100); self.assertTrue(new[:22].all()); self.assertFalse(new[26:].any()); np.testing.assert_array_equal(under(on, [shapely.box(0, 10, 100, 20)], 0, 100), on)

    def test_an_edge_askew_to_the_grid_is_a_line_and_not_a_stair(self):
        y, x = np.mgrid[:100, :100]; on = (y > 20 + x * .37) & (y < 90) & (x > 5) & (x < 95); p, = outlines(on, 0, 200); self.assertLess(len(shapely.get_coordinates(p)), 12); self.assertLess(abs(p.area - on.sum() * 4), on.sum() * 4 * .02)

    def test_cutting_keeps_the_ground_whole_and_level_and_the_order_it_is_drawn_in(self):
        """A hole or a step in the ground would show as a crack; a street drawn before the lawn would vanish under it."""
        P = np.array([[0, 10, 0, 0], [100, 20, 0, 0], [0, 10, 100, 0], [100, 20, 100, 0]], float); A = np.array([[11, 128, 0, 215]] * 4 + [[30, 5, 6, 7]] * 4, 'u1'); P = np.r_[P, P]
        I = np.array([[0, 2, 1], [1, 2, 3], [4, 6, 5]]); Q, B, J, area = cut(P, A, I, [shapely.box(20, 20, 60, 50)])
        self.assertAlmostEqual(area, 1200, delta=5); k = B[J[:, 0], 0]; s = size(Q, J); self.assertAlmostEqual(s[k == LAND].sum(), 1200, delta=5); self.assertAlmostEqual(s[k == 11].sum(), 8800, delta=5)
        np.testing.assert_allclose(Q[:, 1], 10 + Q[:, 0] / 10, atol=.07); self.assertEqual(k[-1], 30); np.testing.assert_array_equal(B[J[-1]], A[[4, 6, 5]])
        c = Q[J][:, :, [0, 2]]; way = np.sign((c[:, 1, 0] - c[:, 0, 0]) * (c[:, 2, 1] - c[:, 0, 1]) - (c[:, 1, 1] - c[:, 0, 1]) * (c[:, 2, 0] - c[:, 0, 0])); self.assertEqual(len(set(way[s > .01])), 1) # all face up as before


if __name__ == '__main__': unittest.main()
