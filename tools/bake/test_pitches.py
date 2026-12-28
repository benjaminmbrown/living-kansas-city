"""CITY=<id> python tools/bake/test_pitches.py"""
import shapely
from pitches import diamond

# a square ball field fits from all four corners alike: where home is known, that corner must win, and the field must open away from it
g = shapely.box(0, 0, 90, 90)
for home, toward in (((0, 0), 45), ((90, 0), 315), ((90, 90), 225), ((0, 90), 135)):
    x, n, h, r, f = diamond(g, home); assert abs(x - home[0]) < 12 and abs(n - home[1]) < 12, (home, x, n); assert abs((h - toward + 180) % 360 - 180) < 12, (home, h); assert f > .8
x, n, h, r, f = diamond(shapely.Polygon([(0, 0), (90, 0), (84, 34), (64, 64), (34, 84), (0, 90)])); assert abs(x) < 12 and abs(n) < 12 and abs(h - 45) < 12, 'a plain fan needs no help'
print('pitches: ok')
