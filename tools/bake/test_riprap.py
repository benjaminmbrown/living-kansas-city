"""python tools/bake/test_riprap.py"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from riprap import strips, width

# stone up to where the grass begins, in spite of one green stone; none on a dam of grass, and none where the lake stands higher than the map has it
assert width([0, .02, .2, .01, .01, .2, .2, .2], [150] * 8) == 10 and width([.2, .2, .2], [120] * 3) == 0 and width([0, 0, 0, .2, .2], [40] * 5) == 0
# a single place that looks bare, as a boat ramp does, is no facing; a gap of one in a long one closes
assert strips([0] * 10 + [12] * 2 + [0] * 10) == [] and [(a, b) for a, b, _ in strips([0] * 9 + [12] * 12 + [0] + [12] * 12 + [0] * 9)] == [(9, 34)]
print('ok')
