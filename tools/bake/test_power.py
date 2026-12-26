"""CITY=<id> PYTHONPATH=tools/bake python tools/bake/test_power.py"""
import power
A = lambda *t: {k: v for k, v in t}
BOX = dict(south=39, north=39.2, west=-94.7, east=-94.4)
P = {i: (-94.6 + i * .002, 39.1) for i in range(1, 12)}
def way(ids, **t): return (list(ids), [P[i] for i in ids], dict(power='line', **t))
def poles(*ids): return {i: (*P[i], dict(power='tower')) for i in ids}
made = lambda ways, nodes, **k: power.make(nodes, ways, BOX, **k)[0]
# what is under the ground or inside a substation is not drawn
d = made({1: way([1, 2], location='underground'), 2: way([1, 2], line='busbar'), 3: (list([1, 2]), [P[1], P[2]], dict(power='cable')), 4: way([1, 2], tunnel='yes')}, poles(1, 2)); assert d['lines'] == [] and d['s'] == []
# two lines on the same towers share them, and the higher voltage says what a tower is
d = made({1: way([1, 2, 3], voltage='345000'), 2: way([1, 2, 3], voltage='69000')}, poles(1, 2, 3)); assert len(d['s']) == 15 and len(d['lines']) == 2 and d['s'][3] == power.FRAME
# ways of the same kind that go on into one another are one line
d = made({1: way([1, 2, 3], voltage='161000'), 2: way([5, 4, 3], voltage='161000')}, poles(1, 2, 3, 4, 5)); assert len(d['lines']) == 1 and len(d['lines'][0][4]) == 5
# several voltages, none, and 0
assert power.volts(dict(voltage='69000;161000')) == 161 and power.volts({}) == 0 and power.volts(dict(voltage='0')) == 0 and power.count(dict(cables='6'), 161) == 2 and power.count(dict(voltage='161000;0'), 161) == 1
# a measured height is kept and says so; one far from its neighbours' is not, and says so too
d = made({1: way(range(1, 8), voltage='161000')}, poles(*range(1, 8)), seen={1: 21, 2: 22, 3: 21, 4: 60, 5: 22, 6: 21}); h = d['s'][2::5]; f = d['s'][4::5]; assert h[0] == 210 and f[0] & 1 and h[3] == 220 and not f[3] & 1 and h[6] and not f[6] & 1, (h, f)
# a support nobody mapped is marked as assumed
d = made({1: way([1, 2], voltage='161000')}, poles(1)); assert d['s'][4] & 2 and not d['s'][9] & 2
print('ok')
