"""python tools/bake/test_beds.py"""
import os, sys
os.environ.setdefault('CITY', 'kansas-city'); sys.path.insert(0, os.path.dirname(__file__))
import shapely
from shapely import LineString as Line, Point, box
from beds import BED, PIECE, PLOT, ROSES, beds, kind, row

def test_what_grows_and_where_nobody_is_shown():
    """A garden mapped as private is somebody's, and one on a roof would be drawn on the street below it."""
    assert kind({'leisure': 'garden'}) == BED and kind({'leisure': 'garden', 'name': 'Rose Garden'}) == ROSES and kind({'landuse': 'allotments'}) == PLOT and kind({'leisure': 'garden', 'name': 'Roseland Court'}) == BED
    for t in ({'access': 'private'}, {'garden:type': 'residential'}, {'layer': '2'}, {'location': 'roof'}): assert kind({'leisure': 'garden', **t}) is None

def test_a_large_garden_is_planted_beside_its_walks_only():
    """Filled from edge to edge it would hide the lawn that the photographs show; and nothing may grow on the walk."""
    g, walk = box(0, 0, 60, 60), (Line([(0, 30), (60, 30)]), 1.); L = shapely.union_all(beds(BED, g, [walk], []))
    assert not L.intersects(walk[0].buffer(1.2)) and .02 < L.area / g.area < .15 and L.distance(walk[0]) < 2 and beds(BED, g, [], []) == []

def test_pieces_are_simple_small_and_out_of_buildings():
    """The map fills outlines without holes, and lays each piece on the ground by its corners."""
    house = box(4, 4, 8, 8); L = beds(BED, box(0, 0, 19, 19), [], [house])
    assert L and not any(p.interiors or max(p.bounds[2] - p.bounds[0], p.bounds[3] - p.bounds[1]) > PIECE + .01 for p in L) and shapely.union_all(L).intersection(house).area < .1 and shapely.union_all(L).area > 330

def test_plots_stay_apart_in_the_garden():
    """People walk between them."""
    g = shapely.affinity.rotate(box(0, 0, 40, 25), 30); L = beds(PLOT, g, [], []); assert len(L) > 30 and all(g.contains(p) for p in L) and min(a.distance(b) for i, a in enumerate(L) for b in L[:i]) > .8

def test_a_row_goes_south_in_tenths(): assert row(BED, box(1, 2, 3, 4))[:2] == [0, 0] and set(row(BED, box(1, 2, 3, 4))[2:4]) <= {10, 30, -20, -40}

if __name__ == '__main__':
    for n, f in list(globals().items()):
        if n.startswith('test_'): f()
    print('ok')
