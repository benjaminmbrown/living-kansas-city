"""python tools/bake/test_driveways.py"""
import os, sys
import numpy as np
from shapely import box
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from driveways import place, straight

house = box(-6, 0, 6, 12) # its garage door is on the south side, at y = 0
# a driveway drawn from the street to the door: the car's end is the one by the house, whichever way the line runs
for way in ([(0, -20), (0, 0)], [(0, 0), (0, -20)]):
    a, b = place(np.array(way, float), [house]); assert abs(a[1]) < .5 and b[1] < -14, (a, b)
# one that goes on into the garage starts at its door
a, b = place(np.array([(0, 6), (0, -20)], float), [house]); assert -.5 < a[1] <= 0
# beside a shop or a warehouse, or where no house is near, none
assert place(np.array([(0, 0), (0, -20)], float), [box(-40, 0, 40, 60)]) is None
assert place(np.array([(0, -30), (0, -60)], float), [house]) is None
# too short for a car
assert place(np.array([(0, 0), (0, -6)], float), [house]) is None
# a bend at the house: the car stands on the straight part after it, not across the bend
s = straight(np.array([(0, 0), (4, 0), (4, -20)], float)); assert abs(s[0][0] - 4) < .4 and abs(s[1][0] - 4) < .4, s
# right along a wall there is no room for its side
assert place(np.array([(6.5, 0), (6.5, 12)], float), [house]) is None
print('ok')
