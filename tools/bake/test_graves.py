"""python tools/bake/test_graves.py: which raised spots of a survey graves.py takes for stones."""
import numpy as np
from shapely import box

from graves import SPARSE, rows_run, spots, stones

def test_a_stone_is_a_spot_alone_and_a_tree_a_hedge_or_a_house_is_none():
    """Crowns, clipped hedges and porches are raised as well: a cemetery under trees must not fill with stones."""
    h = np.zeros((60, 60), 'u1'); h[10, 10] = 3; h[10, 14] = 5; h[30:36, 30:36] = 40; h[30, 37] = 3; h[45:47, 5:20] = 4; h[50, 50] = 3; b = np.zeros_like(h); b[48:53, 52:56] = 1
    on, _ = spots(h, b); assert sorted(zip(*np.nonzero(on))) == [(10, 10), (10, 14)], np.argwhere(on)

def test_low_ones_count_only_among_others():
    """A quarter of a metre is also a tuft of grass; between stones it is a low stone."""
    g = box(0, 0, 100, 100); at = np.array([(20 + 3 * i, 20 + 5 * j) for i in range(6) for j in range(4)], float); S = stones(g, at, np.array([(24., 27.), (90., 90.)]), np.full(len(at), .75)); assert len(S) == len(at) + 1 and S[-1].tolist() == [24, 27, .3]

def test_a_lawn_with_flat_markers_stays_a_lawn():
    """Memorial gardens have as many raised spots as a golf course has, which stand for nothing."""
    rnd = np.random.default_rng(1); g = box(0, 0, 300, 300); few = rnd.uniform(0, 300, (int(9 * SPARSE) - 2, 2)); assert stones(g, few, np.zeros((0, 2)), np.full(len(few), .5)) is None

def test_rows_are_found_and_not_made_up():
    """Stones face across their row; where no row shows, they stand north to south as is usual."""
    a = np.radians(30); P = np.array([(i * 2.2 * np.cos(a) - j * 6 * np.sin(a), i * 2.2 * np.sin(a) + j * 6 * np.cos(a)) for i in range(20) for j in range(8)]); assert abs(rows_run(P) - 30) <= 3 and rows_run(np.random.default_rng(2).uniform(0, 80, (300, 2))) == 90 and rows_run(P[:10]) == 90

if __name__ == '__main__':
    for n, f in list(globals().items()):
        if n.startswith('test_'): f()
    print('ok')
