"""python tools/bake/test_railroad.py: what stands at a railroad crossing, and where."""
import numpy as np

from railroad import BOARDS, CLEAR, GATES, LIGHTS, sides, what

STREET, MAIN = {'highway': 'residential'}, {'highway': 'secondary'}

def test_what_is_mapped_counts_before_what_is_assumed():
    """Someone who mapped that there are no gates has been there."""
    assert what([{'crossing:barrier': 'half'}], STREET, {}, False) == (GATES, 0) and what([{'crossing:light': 'yes'}], STREET, {}, True) == (LIGHTS, 0) and what([{'crossing:barrier': 'no'}, {}], MAIN, {}, True) == (BOARDS, 1)

def test_assumed_from_the_road_and_the_track():
    assert what([{}], STREET, {}, True) == (GATES, 1) and what([{}], MAIN, {}, False) == (LIGHTS, 1) and what([{}], STREET, {'service': 'spur'}, False) == (BOARDS, 1) and what([{}], {'highway': 'service'}, {'service': 'yard'}, False) is None and what([{}], {'highway': 'service'}, {}, True) == (BOARDS, 1)

def test_signs_stand_right_of_the_road_before_all_tracks():
    """Two tracks 5 m apart over a road to the north: those who drive north meet the signs south of both and east of the road, those who drive south the other way round."""
    a, b = sides([np.array([0., 0.]), np.array([0., 5.])], np.array([0., 1.]), 1., STREET); assert a[0] > 4 and abs(a[1] + CLEAR) < 1e-6 and a[2] == (0, 1); assert b[0] < -4 and abs(b[1] - 5 - CLEAR) < 1e-6 and b[2] == (0, -1)

def test_a_one_way_road_has_them_on_one_side():
    l = sides([np.array([0., 0.])], np.array([0., 1.]), 1., {'highway': 'primary', 'oneway': 'yes', 'lanes': '2'}); assert len(l) == 1 and l[0][2] == (0, 1) and l[0][3] > 6; assert sides([np.array([0., 0.])], np.array([0., 1.]), 1., {'highway': 'primary', 'oneway': '-1'})[0][2] == (0, -1)

if __name__ == '__main__':
    for n, f in list(globals().items()):
        if n.startswith('test_'): f()
    print('ok')
