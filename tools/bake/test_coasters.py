"""What coasters.py makes of a survey: python -m pytest tools/bake/test_coasters.py, or run it."""
import math, os, sys
sys.path.insert(0, os.path.dirname(__file__)); os.environ.setdefault('CITY', 'kansas-city')
import numpy as np, shapely
from coasters import chains, fit, guess, mend, samples

class Sky:
    """A survey that shows a known hill along y = 0, with things in the way."""
    def __init__(self, hill, over): self.hill, self.over = hill, over
    def at(self, x, n): return self.over.get(round(x), self.hill(x))
HILL = lambda x: 12 + 10 * math.sin(x / 25)
P = samples(shapely.LineString([(0, 0), (300, 0)])); NO = np.zeros(len(P), bool)

def test_a_tree_over_the_track_and_holes_in_it_do_not_move_it():
    """Seen from above a tree hides the rails and the laser falls between them. If either counted, trains would jump over crowns or dive to the ground."""
    over = {**{x: 31. for x in range(100, 107)}, **{x: 0. for x in range(200, 240, 2)}}; y, share = fit(P, Sky(HILL, over), NO)
    assert max(abs(a - HILL(p[0])) for a, p in zip(y, P)) < 1.6 and share > .9

def test_a_train_stands_on_the_platform_not_on_the_roof():
    roof = NO.copy(); roof[:31] = True; y, _ = fit(P, Sky(lambda x: 6. if x < 31 else 2., {}), roof); assert y[:25].max() < 2.5

def test_pieces_are_put_in_order_whichever_way_each_was_drawn():
    ways = {1: ([1, 2], 0, {}), 2: ([3, 2], 0, {}), 3: ([3, 1], 0, {}), 9: ([7, 8], 0, {})}; c = sorted(chains(ways), key=len); assert [len(q) for q in c] == [1, 3]
    at = [(ways[k][0][::-1] if b else ways[k][0]) for k, b in c[1]]; assert all(a[1] == b[0] for a, b in zip(at, at[1:])) and at[-1][1] == at[0][0]

def test_a_gap_is_closed_as_the_track_runs_and_open_ends_stay_open():
    g = [(20, 0), (30, 0), (60, 10), (60, 50), (30, 60), (20, 60)]; m = mend([np.array(q, float) for q in g]); assert np.allclose(m[-1], g[0]) and min(q[0] for q in m) < 5 # round, not straight across
    assert len(mend([np.array(q, float) for q in [(0, 0), (100, 0), (200, 0), (400, 0)]])) == 4

def test_made_up_hills_get_lower_and_end_in_the_station(): y = guess(700, (18, 95), 22); assert abs(y.max() - 22) < 1.5 and y[-1] < 3.5 and y[500:].max() < y[120:300].max()

if __name__ == '__main__':
    for n, f in list(globals().items()):
        if n.startswith('test_'): f(); print('ok', n)
