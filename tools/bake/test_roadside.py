"""python tools/bake/test_roadside.py: what roadside.py makes of tags, and which way a gate lies."""
import numpy as np

from roadside import ARM, BAGS, BILLBOARD, BOLLARD, CHARGER, CLOCK, FITNESS, GATE, GUN, MAIL, STONE, STOP, WELL, across, kind, width

def test_a_gate_is_shut_only_if_it_is_mapped_so():
    """A shut gate across a public path would look as if the park were closed."""
    assert kind({'barrier': 'gate'})[:2] == (GATE, 0) and all(kind({'barrier': 'gate', **t})[1] == 1 for t in ({'locked': 'yes'}, {'access': 'private'}, {'motor_vehicle': 'no'}))

def test_what_is_mapped_at_a_stop_stands_there():
    assert kind({'highway': 'bus_stop'})[1] == 0 and kind({'highway': 'bus_stop', 'bench': 'yes', 'shelter': 'yes'})[1] == 3 and kind({'highway': 'bus_stop', 'shelter': 'no', 'bench': 'no'})[1] == 0

def test_odd_numbers_do_no_harm():
    assert kind({'amenity': 'charging_station', 'capacity': 'many'})[2] == 2 and kind({'amenity': 'charging_station', 'capacity': '400'})[2] == 12 and kind({'barrier': 'bollard', 'height': '1 m'})[2] == 1 and kind({'barrier': 'fence'}) is None and kind({'advertising': 'billboard'})[0] == BILLBOARD

def test_only_a_memorial_that_is_a_stone_is_drawn_as_one():
    """Statues are somebody's work and are not copied; graves are left alone; a plaque on a wall has no stone."""
    assert kind({'historic': 'memorial', 'memorial': 'plaque'})[0] == STONE and kind({'historic': 'memorial', 'memorial': 'war_memorial'})[:2] == (STONE, 1)
    assert all(kind({'historic': 'memorial', **t}) is None for t in ({'memorial': 'statue'}, {'memorial': 'grave'}, {'memorial': 'bust'}, {'tourism': 'artwork'}, {'name': 'War Mothers Memorial Fountain'}, {'support': 'wall'}))
    assert kind({'historic': 'cannon'})[0] == GUN and kind({'amenity': 'clock', 'support': 'pole'})[0] == CLOCK and kind({'amenity': 'clock', 'support': 'wall_mounted'}) is None and kind({'leisure': 'fitness_station', 'fitness_station': 'parallel_bars'})[:2] == (FITNESS, 1)

def test_the_letter_box_of_a_home_is_not_drawn():
    """OpenStreetMap has some with their address; the map shows where to post a letter, not where somebody gets theirs."""
    assert kind({'amenity': 'letter_box', 'post:street': 'Elm'}) is None and kind({'amenity': 'post_box', 'access': 'private'}) is None and kind({'amenity': 'post_box'})[:2] == (MAIL, 0)

def test_a_pump_stands_only_where_oil_is_named():
    assert kind({'man_made': 'petroleum_well', 'substance': 'oil'})[:2] == (WELL, 0) and kind({'man_made': 'petroleum_well'})[:2] == (WELL, 1) and kind({'man_made': 'petroleum_well', 'substance': 'water'}) is None and kind({'man_made': 'petroleum_well', 'abandoned': 'yes'}) is None
    assert kind({'amenity': 'vending_machine', 'vending': 'drinks'}) is None and kind({'amenity': 'vending_machine', 'vending': 'excrement_bags', 'bin': 'yes'})[:2] == (BAGS, 1)

def test_a_gate_lies_across_its_road_or_along_its_fence():
    """On a road that crosses a fence the road counts; the wider road, if two meet there."""
    road, fence = np.array([(0., 0.), (0., 10.), (0., 20.)]), np.array([(-9., 10.), (0., 10.), (9., 10.)]); R, F = (road, 1, {'highway': 'service'}), (fence, 1, {'barrier': 'fence'})
    f, w = across(1, [F, R]); assert f[0] == 0 and f[1] > 0 and w == width({'highway': 'service'}); f, w = across(1, [F]); assert abs(f[0]) < 1e-9 and f[1] != 0 and w < 2; assert across(1, []) is None and width({'highway': 'footway'}) < 2 and width({'highway': 'primary', 'lanes': '8'}) == 9

if __name__ == '__main__':
    for n, f in list(globals().items()):
        if n.startswith('test_'): f()
    print('ok')
