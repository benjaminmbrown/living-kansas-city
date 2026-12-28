"""python tools/bake/test_barriers.py: what barriers.py makes of tags and lines."""
import numpy as np, shapely, shapely.ops
from shapely import LineString as Line, Point
from barriers import BLOCK, BOARDS, LINK, RAILING, RAILS, STEEL, cuts, fall, kind, pieces, rounded, row

# only the line is mapped: chain link by a works, and among homes some of boards, the same ones each time; what is mapped wins
assert kind({'barrier': 'fence'}, 1, False) == LINK and {kind({'barrier': 'fence'}, i, True) for i in range(5)} == {LINK, BOARDS} and kind({'barrier': 'fence', 'fence_type': 'chain_link'}, 1, True) == LINK
assert kind({'barrier': 'fence', 'fence_type': 'split_rail'}, 1, True) == RAILS and kind({'barrier': 'fence', 'material': 'wood'}, 1, False) == BOARDS and kind({'barrier': 'fence', 'fence_type': 'railing'}, 1, False) == RAILING
assert kind({'barrier': 'jersey_barrier'}, 1, False) == BLOCK and kind({'barrier': 'guard_rail'}, 1, False) == STEEL
# the map knows only the ground: what is on a bridge or below the ground would stand in the wrong place
assert kind({'barrier': 'guard_rail', 'bridge': 'yes'}, 1, False) is None and kind({'barrier': 'wall', 'layer': '-1'}, 1, False) is None and kind({'barrier': 'bollard'}, 1, False) is None
assert kind({'natural': 'cliff'}, 1, True) == 12 and [kind({'railway': 'miniature', **t}, 1, False) for t in ({}, {'bridge': 'yes'}, {'tunnel': 'yes'})] == [13, 14, None]
# a drive that crosses a fence opens it, and a walk that runs beside a wall does not
f = Line([(0, 0), (100, 0)]); W = [(Line([(50, -9), (50, 9)]), 3), (Line([(0, 1), (100, 1)]), 1.4)]; T, G = shapely.STRtree([w for w, _ in W]), [Point(20, .5), Point(80, 30)]
p = pieces(f, cuts(f, W, T, G, shapely.STRtree(G))); assert [tuple(round(v) for v in (q.bounds[0], q.bounds[2])) for q in p] == [(0, 18), (22, 47), (53, 100)], p
# long lines are cut up without a gap
q = pieces(Line([(0, 0), (500, 0)]), []); assert len(q) == 5 and abs(sum(x.length for x in q) - 500) < 1e-6
r = row(LINK, 1.8, Line([(10, 20), (12, 20), (12, 25.5)])); assert r == [0, 18, 100, -200, 20, 0, 0, -55], r
# a creek that runs south: whichever way its weir was drawn, the lower water is to the right, which is what the map draws by; a fall mapped as a point goes from bank to bank, and dry ground has none
creek, pool = Line([(0, 50), (0, -50)]), shapely.box(-6, -50, 4, 50)
for w in (Line([(-5, 0), (5, 1)]), Line([(5, 1), (-5, 0)])): c = fall(w, [creek], []).coords; assert c[0][0] < c[-1][0], list(c)
c = fall(Point(1, 3), [creek], [pool]).coords; assert [round(v[0]) for v in c] == [-6, 4] and abs(fall(Point(1, 3), [creek], []).length - 6.5) < 1e-6 and fall(Point(40, 3), [creek], [pool]) is None
# where the map draws the creek a little beside its mapped line, and the other way round, the fall lies across what is drawn
c = fall(Point(1, 3), [creek], [], [(Line([(6, -50), (6, 50)]), 10)]).coords; assert [round(v[0]) for v in c] == [2, 10], list(c)
assert np.allclose(rounded([np.array(v, float) for v in ((0, 0), (10, 0), (10, 10))])[0], (0, 0)) and len(rounded([np.array(v, float) for v in ((0, 0), (10, 0), (10, 10))])) > 3
print('ok')
