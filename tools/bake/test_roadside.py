"""python tools/bake/test_roadside.py: what roadside.py makes of tags, and which way a gate lies."""
import numpy as np

from roadside import ARM, BAGS, BILLBOARD, BOLLARD, CHARGER, CLOCK, FITNESS, GATE, GUN, STONE, STOP, WELL, across, gantry, kind, pad, pitch, public, width

def test_a_gate_is_shut_only_if_it_is_mapped_so():
    """A shut gate across a public path would look as if the park were closed."""
    assert kind({'barrier': 'gate'})[:2] == (GATE, 0) and all(kind({'barrier': 'gate', **t})[1] == 1 for t in ({'locked': 'yes'}, {'access': 'private'}, {'motor_vehicle': 'no'}))

def test_only_a_public_campground_gets_campers():
    """A scout or church camp and a business are not shown with guests."""
    assert public({}, True) and public({'operator': 'Jackson County Parks + Rec'}, False) and not public({'access': 'private'}, True) and not public({'operator': 'Boy Scouts of America'}, False) and not public({'name': 'Scout Campsite #1'}, True) and not public({'name': 'Organized Youth Campground'}, True) and not public({}, False)

def test_a_camper_stands_on_its_pad_not_on_the_road():
    """On a spur near its blind end, whichever way it was drawn; not on the loop road itself, which goes on at both ends."""
    at, _ = pad([(0, 0), (0, 15)], (True, False)); assert at[1] > 9
    at, _ = pad([(0, 15), (0, 0)], (False, True)); assert at[1] > 9
    assert pad([(0, 0), (200, 0)], (True, True)) is None and pad([(0, 0), (0, 80)], (True, False)) is None and pad([(0, 0), (0, 15)], (False, False)) is None
    at, _ = pad([(0, 0), (10, 8), (20, 8), (30, 0)], (True, True)); assert at[1] > 7

def test_nobody_pitches_a_tent_on_a_path_or_into_another():
    """Campgrounds are mapped as a point, often on the lane that leads there: tents once stood half on it."""
    from shapely import LineString as Line
    lane = Line([(-50, 0), (50, 0)]); at = pitch(0, 0, [(lane, 2.2)], []); assert at[1] ** 2 >= 4.8 ** 2 and at[0] == 0
    assert pitch(0, 0, [], []) == (0, 0) and np.hypot(*np.subtract(pitch(0, 0, [], [(1, 0)]), (1, 0))) >= 4.2 and pitch(0, 0, [(lane, 12)], []) is None

def test_what_is_mapped_at_a_stop_stands_there():
    assert kind({'highway': 'bus_stop'})[1] == 0 and kind({'highway': 'bus_stop', 'bench': 'yes', 'shelter': 'yes'})[1] == 3 and kind({'highway': 'bus_stop', 'shelter': 'no', 'bench': 'no'})[1] == 0

def test_odd_numbers_do_no_harm():
    assert kind({'amenity': 'charging_station', 'capacity': 'many'})[2] == 2 and kind({'amenity': 'charging_station', 'capacity': '400'})[2] == 12 and kind({'barrier': 'bollard', 'height': '1 m'})[2] == 1 and kind({'barrier': 'fence'}) is None and kind({'advertising': 'billboard'})[0] == BILLBOARD

def test_only_a_memorial_that_is_a_stone_is_drawn_as_one():
    """Statues are somebody's work and are not copied; graves are left alone; a plaque on a wall has no stone."""
    assert kind({'historic': 'memorial', 'memorial': 'plaque'})[0] == STONE and kind({'historic': 'memorial', 'memorial': 'war_memorial'})[:2] == (STONE, 1)
    assert all(kind({'historic': 'memorial', **t}) is None for t in ({'memorial': 'statue'}, {'memorial': 'grave'}, {'memorial': 'bust'}, {'tourism': 'artwork'}, {'name': 'War Mothers Memorial Fountain'}, {'support': 'wall'}))
    assert kind({'historic': 'cannon'})[0] == GUN and kind({'amenity': 'clock', 'support': 'pole'})[0] == CLOCK and kind({'amenity': 'clock', 'support': 'wall_mounted'}) is None and kind({'leisure': 'fitness_station', 'fitness_station': 'parallel_bars'})[:2] == (FITNESS, 1)

def test_nothing_is_drawn_twice():
    """What furniture.py puts on the map is not drawn here as well: mail boxes once stood there in pairs. Nor is the letter box of a home, which OpenStreetMap has with its address."""
    import furniture
    for q in furniture.KEYS:
        if '=' in q: k, v = q.split('='); assert kind({k: v}) is None or furniture.kind({k: v}) is None, q
    assert kind({'amenity': 'letter_box', 'post:street': 'Elm'}) is None and furniture.kind({'amenity': 'letter_box'}) is None

def test_a_pump_stands_only_where_oil_is_named():
    assert kind({'man_made': 'petroleum_well', 'substance': 'oil'})[:2] == (WELL, 0) and kind({'man_made': 'petroleum_well'})[:2] == (WELL, 1) and kind({'man_made': 'petroleum_well', 'substance': 'water'}) is None and kind({'man_made': 'petroleum_well', 'abandoned': 'yes'}) is None
    assert kind({'amenity': 'vending_machine', 'vending': 'drinks'}) is None and kind({'amenity': 'vending_machine', 'vending': 'excrement_bags', 'bin': 'yes'})[:2] == (BAGS, 1)

def test_signs_look_at_the_traffic_that_comes():
    """From west to east the front of a gantry looks south, so it is for those who drive north."""
    a, b, how = gantry((0, 0), (20, 0), [(10, 6, (0., 1.), 3)]); assert how & 15 == 1 and how // 16 == 2 and tuple(a) == (0, 0) and tuple(b) == (20, 0)
    assert gantry((0, 0), (20, 0), [(10, 6, (0., -1.), 3)])[2] & 3 == 2 and gantry((0, 0), (40, 0), [(10, 6, (0., -1.), 3), (30, 6, (0., 1.), 3)])[2] & 3 == 3

def test_no_post_of_a_gantry_stands_in_the_lanes():
    a, b, how = gantry((0, 0), (14, 0), [(7, 8, (0., 1.), 4)]); assert a[0] <= -2 and b[0] >= 16 and how & 12 == 0 # moved out beside the road
    a, b, how = gantry((0, 0), (9, 0), [(12, 8, (0., 1.), 4)]); assert how & 12 == 8 and b[0] == 9 # an arm over the road from one side
    assert gantry((0, 0), (20, 0), []) is None

def test_a_gate_lies_across_its_road_or_along_its_fence():
    """On a road that crosses a fence the road counts; the wider road, if two meet there."""
    road, fence = np.array([(0., 0.), (0., 10.), (0., 20.)]), np.array([(-9., 10.), (0., 10.), (9., 10.)]); R, F = (road, 1, {'highway': 'service'}), (fence, 1, {'barrier': 'fence'})
    f, w = across(1, [F, R]); assert f[0] == 0 and f[1] > 0 and w == width({'highway': 'service'}); f, w = across(1, [F]); assert abs(f[0]) < 1e-9 and f[1] != 0 and w < 2; assert across(1, []) is None and width({'highway': 'footway'}) < 2 and width({'highway': 'primary', 'lanes': '8'}) == 9

if __name__ == '__main__':
    for n, f in list(globals().items()):
        if n.startswith('test_'): f()
    print('ok')
