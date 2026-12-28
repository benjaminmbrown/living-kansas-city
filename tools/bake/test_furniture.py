"""Tests of furniture.py: python tools/bake/test_furniture.py, with CITY set."""
import math
import numpy as np
from shapely import LineString as Line, Point
from furniture import BENCH, BOARD, FLAG, HYDRANT, RACK, beside, deck, faces, falling, kind, loungers, putts, outdoors, turn

# what is drawn, and what is not: a pipe under the pavement or a bicycle shed has no post or hoop to show
assert kind({'amenity': 'bench', 'backrest': 'no'}) == (BENCH, 1) and kind({'amenity': 'bench', 'material': 'stone'}) == (BENCH, 2)
assert kind({'emergency': 'fire_hydrant', 'fire_hydrant:type': 'underground'}) is None and kind({'emergency': 'fire_hydrant', 'colour': 'yellow'}) == (HYDRANT, 1)
assert kind({'amenity': 'bicycle_parking', 'bicycle_parking': 'lockers'}) is None and kind({'amenity': 'bicycle_parking', 'capacity': '10'}) == (RACK, 5)
assert kind({'tourism': 'information', 'information': 'office'}) is None and kind({'tourism': 'information', 'information': 'map'}) == (BOARD, 0)
# only a pole that is mapped as flying the nation's flag gets one
assert kind({'man_made': 'flagpole'}) == (FLAG, 0) and kind({'man_made': 'flagpole', 'flag:type': 'national'}) == (FLAG, 1) and kind({'man_made': 'flagpole', 'flag:type': 'national', 'country': 'MX'}) == (FLAG, 0)
assert not outdoors({'level': '2'}) and not outdoors({'indoor': 'yes'}) and outdoors({'level': '0'})
# the map draws with x east and z south, and a thing's front at (sin, cos) of its turn
for d in ('N', 'E', '200'):
    e, n = faces({'direction': d}); a = math.radians(turn(e, n)); assert abs(math.sin(a) - e) < .02 and abs(math.cos(a) + n) < .02
assert faces({'direction': 'forward'}) is None
# off the pavement on the side it is on, and left alone where it stands clear
street = Line([(0, 0), (100, 0)]); assert beside(50, 1, street, 4) == (50, 4.5) and beside(50, -2, street, 4) == (50, -4.5) and beside(50, 9, street, 4) == (50, 9); x, n = beside(50, 0, street, 4); assert abs(abs(n) - 4.5) < 1e-9
# a slide falls all the way, whichever way it was drawn, and one that the survey does not show gets a height that goes with its length
P = np.column_stack([np.arange(0, 45, 1.5), np.zeros(30)]); up = np.linspace(.5, 9, 30) + np.sin(np.arange(30)); Q, y = falling(P, up)
assert Q[0, 0] == 43.5 and 7 < y[0] < 11 and y[-1] < 1.8 and (np.diff(y) <= 1e-9).all(); y = falling(P, None)[1]; assert 4 < y[0] < 7 and y[-1] == .5
# chairs stand on the deck and look at the water; a private yard's small pool has none
class Free:
    def on(self, g): return []
from shapely import box
c = loungers([(7, box(0, 0, 40, 20)), (8, box(100, 0, 108, 5))], Free(), []); assert 10 < len(c) < 90 and all(x < 700 for _, x, *_ in c)
for k, x, z, a, _ in c: p = Point(x / 10, -z / 10); d = box(0, 0, 40, 20).distance(p); f = math.radians(a); assert .8 < d < deck(800) and box(0, 0, 40, 20).distance(Point(p.x + math.sin(f) * .5, p.y - math.cos(f) * .5)) < d
g = putts(5, box(0, 0, 60, 40), Free(), []); assert len(g) == 18 and len(putts(5, box(0, 0, 9, 9), Free(), [])) <= 1 and all(10 < x < 590 and -390 < z < -10 for _, x, z, *_ in g)
print('ok')
