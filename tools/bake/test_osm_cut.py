"""Checks of the shapes osm_cut.py makes. Run: python tools/bake/test_osm_cut.py"""
import os, sys, unittest
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import osm_cut

AT = {n: (x, y) for n, (x, y) in enumerate([(0, 0), (4, 0), (4, 4), (0, 4), (1, 1), (2, 1), (2, 2), (1, 2), (8, 0), (8, 4)])}
def way(*ids, **tags): return list(ids), [AT[i] for i in ids], tags
def shapes(ways, rels, *keys):
    was, osm_cut.cut = osm_cut.cut, lambda *a: ({}, ways, rels)
    try: return {i: g for i, _, g in osm_cut.areas([], (), list(keys))[1]}
    finally: osm_cut.cut = was
WHOLE = {'type': 'multipolygon', 'leisure': 'track'}

class Shapes(unittest.TestCase):
    def test_an_outline_in_pieces_is_joined_and_its_hole_is_cut_out(self):
        g = shapes({1: way(0, 1, 2), 2: way(0, 3, 2), 3: way(4, 5, 6, 7, 4)}, {9: ([(1, 'outer'), (2, 'outer'), (3, 'inner')], WHOLE)}, 'leisure=track')
        self.assertEqual(list(g), ['r9']); self.assertEqual(g['r9'].area, 15)
    def test_two_parts_that_share_an_edge_are_one_shape(self):
        g = shapes({1: way(0, 1, 2, 3, 0), 2: way(1, 8, 9, 2, 1)}, {9: ([(1, 'outer'), (2, 'outer')], WHOLE)}, 'leisure')['r9']
        self.assertEqual((g.geom_type, g.area, g.is_valid), ('Polygon', 32, True))
    def test_an_edge_tagged_like_its_whole_is_not_a_second_track(self):
        ways = {1: way(0, 1, 2, 3, 0, leisure='track'), 3: way(4, 5, 6, 7, 4, leisure='track')}; parts = [(1, 'outer'), (3, 'inner')]
        self.assertEqual(list(shapes(ways, {9: (parts, WHOLE)}, 'leisure=track')), ['r9'])
        ways[3][2]['name'] = 'Infield'; self.assertEqual(set(shapes(ways, {9: (parts, WHOLE)}, 'leisure=track')), {'w3', 'r9'})
    def test_grass_in_a_hole_of_the_grass_is_kept(self):
        grass = {'type': 'multipolygon', 'natural': 'grassland'}; ways = {1: way(0, 1, 2, 3, 0, natural='grassland'), 3: way(4, 5, 6, 7, 4, natural='grassland')}
        self.assertEqual(set(shapes(ways, {9: ([(1, 'outer'), (3, 'inner')], grass)}, 'natural')), {'w3', 'r9'})
    def test_what_does_not_close_or_is_not_asked_for_is_left_out(self):
        self.assertEqual(shapes({1: way(0, 1, 2, leisure='track'), 2: way(0, 1, 2, 3, 0, landuse='retail'), 3: way(0, 1, 2, 3, 0, leisure='track', area='no')}, {9: ([(1, 'outer')], WHOLE)}, 'leisure=track'), {})
    def test_however_it_is_drawn_a_ring_starts_in_the_west_and_runs_against_the_clock(self):
        for ids in ((2, 3, 0, 1, 2), (1, 0, 3, 2, 1)):
            r = shapes({1: way(*ids, leisure='track')}, {}, 'leisure')['w1'].exterior; self.assertEqual((r.coords[0], r.is_ccw), ((0, 0), True))

if __name__ == '__main__': unittest.main()
