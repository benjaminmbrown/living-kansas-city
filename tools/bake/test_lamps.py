"""Checks of lamps.py. Run: python tools/bake/test_lamps.py"""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from shapely.geometry import LineString
import lamps
from lamps import KIND, DARK

TOWN = [(x, y) for x in range(-600, 601, 40) for y in range(-600, 601, 40)]
def road(pts, cls=5, w=8, link=False, name='Oak', lit=''): return (LineString(pts), cls, w, False, link, name, lit)
def put(roads, mapped=(), built=TOWN, rules=None): return lamps.place(roads, list(mapped), lamps.Built(built), [], rules or {})

class Rules(unittest.TestCase):
    def test_a_town_street_is_lit_and_a_country_road_is_dark(self):
        r = [road([(-300, 0), (300, 0)])]; a, g = put(r); self.assertGreater(len(a), 5); self.assertNotEqual(g[0], DARK)
        a, g = put(r, built=[(0, 50)]); self.assertEqual((len(a), g[0]), (0, DARK))
    def test_what_people_mapped_stands_and_is_not_doubled(self):
        m = [(x, 6) for x in range(-300, 301, 50)]; a, g = put([road([(-300, 0), (300, 0)])], m); self.assertEqual([(x, y) for x, y, _ in a], m); self.assertNotEqual(g[0], DARK)
    def test_a_road_tagged_unlit_stays_dark_in_town(self):
        a, g = put([road([(-300, 0), (300, 0)], lit='no')]); self.assertEqual((len(a), g[0]), (0, DARK))
    def test_corners_only(self):
        r = [road([(-300, 0), (0, 0)]), road([(0, 0), (300, 0)]), road([(0, 0), (0, 300)], name='Elm')]; a, g = put(r, rules={'local': {'pattern': 'corners', 'type': 'post-top'}})
        self.assertEqual(len(a), 1); self.assertEqual(a[0][2], KIND['post-top']); self.assertLess(abs(a[0][0]) + abs(a[0][1]), 15); self.assertTrue((g == DARK).all())
    def test_masts_only_where_two_freeways_meet(self):
        one = [road([(-600, 0), (600, 0)], 0, 14, name='A')]; ramps = [road([(-300, s * k), (300, s * k)], 0, 6, True, f'r{s}{k}') for s in (-1, 1) for k in (40, 70, 100)]
        n = lambda r: int((put(r)[0][:, 2] == KIND['high-mast']).sum()); self.assertEqual(n(one + ramps), 0); self.assertGreater(n(one + [road([(0, -600), (0, 600)], 0, 14, name='B')] + ramps), 0)
    def test_a_freeway_past_the_houses_is_lit_and_one_in_the_country_is_not(self):
        r = [road([(-300, 0), (300, 0)], 0, 14)]; off = [(x, y + 1040) for x, y in TOWN]; self.assertEqual(lamps.Built(off).at(0, -10), 0)
        self.assertNotEqual(put(r, built=off)[1][0], DARK); self.assertEqual(put(r, built=[(0, 50)])[1][0], DARK)
    def test_every_bake_comes_out_the_same(self):
        r = [road([(-300, k), (300, k)], name=f's{k}') for k in range(-200, 201, 100)]; a, b = put(r, rules={'local': {'old': .5, 'share': .6}})[0], put(r, rules={'local': {'old': .5, 'share': .6}})[0]; self.assertTrue((a == b).all())

if __name__ == '__main__': unittest.main()
