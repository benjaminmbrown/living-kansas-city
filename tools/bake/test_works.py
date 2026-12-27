"""python tools/bake/test_works.py"""
import shapely
from works import kind
box = shapely.box
assert kind(shapely.Point(0, 0).buffer(12), {}) == 1, 'a circle is a tank'
assert kind(box(0, 0, 40, 20), {}) == 0 and kind(box(0, 0, 20, 20), {}) == 0, 'a box is a basin, a square one too'
assert kind(box(0, 0, 90, 60), {}) == 0, 'a true rectangle of that size is of concrete'
assert kind(box(0, 0, 120, 60), {}) == 2 and kind(box(0, 0, 120, 60), {'basin': 'aeration'}) == 0, 'a large one is a lagoon, unless air is blown through it'
assert kind(box(0, 0, 2, 2), {}) is None
print('works ok')
