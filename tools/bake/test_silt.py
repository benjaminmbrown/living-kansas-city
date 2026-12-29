"""python tools/bake/test_silt.py"""
import os, sys
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from silt import even, middle, paint

brown, sun = np.tile([110, 98, 88], (60, 1)), np.tile([240, 238, 235], (30, 1))
# a strip of glare across a river must not make it white, and a lake that is all glare has no colour to give
assert np.allclose(middle(np.concatenate([brown, sun])), [110, 98, 88]); assert middle(np.concatenate([brown[:10], sun])) is None; assert middle(brown[:5]) is None
# one odd picture among those of a river does not show as a patch, but a far river keeps its own
C = even([(0, 0), (4000, 0), (8000, 0), (90000, 0)], [[110, 98, 88], [60, 90, 60], [112, 98, 90], [40, 50, 60]]); assert np.allclose(C[1], [110, 98, 88]) and np.allclose(C[3], [40, 50, 60])
# a dark lake stays about as it is; a bright river gets darker, stays brown, and stays brighter than the lake
lake, river = paint([54, 71, 71]), paint([121, 110, 102]); assert np.abs(lake - [54, 71, 71]).max() < 5; assert river.max() < 121 and river[0] > river[1] > river[2] and river.mean() > lake.mean()
print('ok')
