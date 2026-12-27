"""python tools/bake/test_crossings.py"""
from crossings import is_crossing, paint, rows
assert paint({'crossing': 'unmarked', 'crossing:markings': 'no'}) == 0 and paint({}) == 0, 'no paint is made up'
assert paint({'crossing': 'traffic_signals', 'crossing:markings': 'no'}) == 0, 'a signal alone does not mean paint where the map says there is none'
assert paint({'crossing': 'uncontrolled', 'crossing:markings': 'zebra'}) == 1 and paint({'crossing:markings': 'lines'}) == 2 and paint({'crossing:markings': 'ladder:skewed'}) == 3 and paint({'crossing': 'marked'}) == 1
assert is_crossing({'cycleway': 'crossing'}) and not is_crossing({'footway': 'sidewalk'})
r = rows([((7990., 100.), (8010., 100.), 2), ((-5., 50.), (-25., 50.), 1), ((0., 0.), (500., 0.), 1)])
assert r[0, 0][:5] == [79900, 1000, 80100, 1000, 2] and r[1, 0][:5] == [-100, 1000, 100, 1000, 2], 'by a border it is in both squares'
assert all(len(v) % 5 == 0 for v in r.values()) and sum(len(v) for v in r.values()) // 5 >= 3 and not any(abs(v[k] - v[k + 2]) > 4000 for v in r.values() for k in range(0, len(v), 5)), 'far too long is a mistake in the map'
print('ok')
