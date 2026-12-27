"""What parkland.py puts together: python -m pytest tools/bake/test_parkland.py, or run it. With the file it made as an argument, that file is checked as well."""
import json, math, os, sys
sys.path.insert(0, os.path.dirname(__file__)); os.environ.setdefault('CITY', 'kansas-city')
from shapely import LineString, Point, Polygon, box
from parkland import ROOM, SWINGS, TOWER, garden, merged, usual

def test_a_usual_set_fits_its_ground_and_never_overlaps():
    for key in range(40):
        g = Polygon([(0, 0), (30, 4), (26, 24), (3, 18)]); s = usual(g, key); assert s == usual(g, key) and len(s) > 2 # the same on every run
        for i, (k, x, y, _) in enumerate(s):
            assert g.contains(Point(x, y))
            for q, a, b, _ in s[i + 1:]: assert math.dist((x, y), (a, b)) > max(ROOM[k], ROOM[q])

def test_a_small_ground_gets_little(): assert len(usual(box(0, 0, 7, 7), 3)) <= 2 and TOWER not in [r[0] for r in usual(box(0, 0, 7, 7), 3)]

def test_bays_of_swings_are_one_set_along_their_line():
    s = merged([(SWINGS, 0, 0), (SWINGS, 0, 2), (SWINGS, 0, 4), (SWINGS, 40, 0)], 10); assert len(s) == 2
    assert s[0][1:3] == (0, 2) and abs(math.sin(math.radians(s[0][3]))) > .99 and s[1][3] == 10

class Homes:
    """Stands in for the buildings of the tiles."""
    def __init__(self, *g): self.g = g
    def on(self, a): return [(q, 0) for q in self.g if q.intersects(a)]

def test_a_playground_in_a_garden_is_left_out():
    """The map is public and people live in these houses: what stands in someone's garden is not for it, while the same thing at a school or in a park is."""
    play, park, house, hall = box(0, 0, 8, 8), box(-50, -50, 50, 50), box(15, 0, 27, 12), box(15, 0, 55, 30); none = Polygon()
    assert garden(play, none, Homes(house)) and not garden(play, park, Homes(house))
    assert not garden(play, none, Homes(hall)) and not garden(play, none, Homes(box(40, 0, 52, 12)))

def check(path, pitches, zoo):
    """Nothing twice: no fence in the zoo, none on the fence that the map draws round a ball field, no roof drawn over a building that is one already."""
    d = json.load(open(path, encoding='utf8')); bars = [LineString([(b[i] / 10, b[i + 1] / 10) for i in range(2, len(b), 2)]) for b in d['bars']]; from shapely import STRtree; T = STRtree(bars)
    for r in json.load(open(pitches, encoding='utf8'))['pitches']:
        if r[0] < 2: assert not len(T.query(Point(r[1], r[2]).buffer(9), 'intersects')), r[:3]
        if r[0] < 2 and r[5] != 1 and r[4] >= 50 and len(r) > 10: ring = LineString([(r[1] + x, r[2] + z) for x, z in zip(r[10][::2], r[10][1::2])]); assert not len(T.query(ring.buffer(4), 'intersects')), r[:3]
    z = json.load(open(zoo, encoding='utf8'))['bars']; own = STRtree([LineString([(b[i] / 10, b[i + 1] / 10) for i in range(1, len(b), 2)]) for b in z if len(b) > 4]); assert not sum(any(own.geometries[j].buffer(.3).contains(b) for j in own.query(b)) for b in bars)
    looks = STRtree([Polygon(list(zip(q['ring'][::2], q['ring'][1::2]))) for q in d['looks']]); drawn = [r for r in d['roofs'] if r[3] == 1]
    for r in drawn: c = Point(sum(r[4::2]) / 40, sum(r[5::2]) / 40); assert not len(looks.query(c, 'within')), r
    assert len(d['roofs']) == len(d['looks']) + len(drawn); print('file ok:', len(bars), 'fences', len(d['roofs']), 'roofs')

if __name__ == '__main__':
    for n, f in list(globals().items()):
        if n.startswith('test_'): f(); print('ok', n)
    if len(sys.argv) > 1: check(*sys.argv[1:])
