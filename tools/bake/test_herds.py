"""CITY=<id> PYTHONPATH=tools/bake python tools/bake/test_herds.py [HERDS.json area.osm.pbf]: with a file, no animal of it may stand in a building or in water."""
import json, random, sys, unittest
import numpy as np, shapely
import geo
from herds import BISON, ELK, Meadow, graze, wild
from osm_cut import areas

FILES = sys.argv[1:3]

class Herds(unittest.TestCase):
    def test_each_animal_has_clear_ground(self):
        rng = random.Random(1); trees = np.random.default_rng(1).uniform(0, 200, (60, 2)); at = graze(Meadow(shapely.box(0, 0, 200, 200), rng, trees), 20, rng); self.assertGreater(len(at), 10)
        for i, (x, n, r) in enumerate(at):
            self.assertGreater(np.hypot(*(trees - (x, n)).T).min(), r + 2)
            for a, b, q in at[:i]: self.assertGreater(np.hypot(x - a, n - b), r + q)

    def test_wild_grazers_only_where_the_map_says_so(self):
        self.assertEqual(wild({'attraction': 'animal', 'species:wikidata': 'Q82728'}), [BISON]); self.assertEqual(wild({'attraction': 'animal', 'species:wikidata': 'Q82728', 'note': 'also elk, Wikidata Q35517.'}), [BISON, ELK])
        self.assertEqual(wild({'landuse': 'grass', 'name': 'Buffalo Grazing Area'}), [BISON])
        for t in ({'leisure': 'park', 'name': 'Buffalo Meadows Park'}, {'landuse': 'residential', 'name': 'Bison Park'}, {'attraction': 'animal', 'name': 'Goats'}, {'landuse': 'grass', 'name': 'Buffalo Ridge'}): self.assertEqual(wild(t), [])

    @unittest.skipUnless(FILES, 'no file given')
    def test_none_stands_in_a_building_or_water(self):
        P = np.array([(x + l[k] / 10, -(z + l[k + 1] / 10)) for x, z, *_, l in json.load(open(FILES[0]))['herds'] for k in range(0, len(l), 3)]); lon, lat = geo.inv(P[:, 0], P[:, 1])
        solid = shapely.STRtree([g for _, t, g in areas(FILES[1:], (geo.S, geo.W, geo.N, geo.E), ['building', 'natural=water', 'water'])[1]]); self.assertGreater(len(solid), 100000)
        self.assertEqual(len(solid.query(shapely.points(lon, lat), 'intersects')[0]), 0)

if __name__ == '__main__': unittest.main(argv=sys.argv[:1])
