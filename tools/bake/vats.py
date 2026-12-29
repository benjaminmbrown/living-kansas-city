"""Silos, grain bins, storage tanks and chimneys, for "vats" of city.json (web/src/live/tanks.ts).

    CITY=<id> python tools/bake/vats.py area.osm.pbf HEIGHTS OUT.json [--aerial DIR] [--towers tanks.json] [--chimneys LIST.json] [--measured FILE.json] [--tiles TILES]

Without this a round tank is a building of the tiles like any other, with windows and a gable. Where one stands and how wide it is are OpenStreetMap's; its height, and whether its roof is a cone, a dome or flat, come from a laser survey: HEIGHTS is
the folder that pitch.py reads. One that the survey did not find, or that is not round, stays as it is.
A chimney is mapped as a point; where it really stands, how high and how wide it is come from the survey.
With TILES, a building there that is nothing but the chimney makes way for it.
HEIGHTS may not have all of a high one: FILE has better numbers, { id: { lon, lat, height, r } }, and with beacons, lights and record the warning lights as in "towers" of city.json, in words, and the FAA's number for it, and LIST gets { id: [lon, lat] } of all, from which to measure them. DIR has aerial tiles, as greens.py reads them, from which the wider ones get a light, middle or dark paint; the others get the usual one.
tanks.json names water towers, which are drawn already. Needs cargo in PATH, as osm_cut.py does.
"""
import collections, glob, json, math, os, sys
import numpy as np, shapely
from scipy import ndimage

import geo
from osm_cut import cut, day
from shelters import PAD

LIGHT, MIDDLE, DARK, STEEL, CONCRETE = '#dcdcd6', '#b4b3ab', '#6d675f', '#aeb3b5', '#b3ac9e'

def round_(g):
    """The middle and half the width of an outline that is a circle, or None."""
    if not g.is_valid or g.area < 5 or g.area > 9000 or 4 * math.pi * g.area / g.length ** 2 < .86: return None
    b = shapely.get_coordinates(g.minimum_rotated_rectangle); a, c = math.dist(b[0], b[1]), math.dist(b[1], b[2])
    return (g.centroid.x, g.centroid.y, math.sqrt(g.area / math.pi)) if max(a, c) < 1.15 * min(a, c) else None

def form(h, d, r):
    """(shape, height of the top, height of the eaves) from surveyed heights `h` at the distances `d` from the middle, or None if nothing stands there."""
    on = d < r * .9
    if on.sum() < 4: return None
    if np.median(h[on]) < 1.6: return None
    mid, rim = np.median(h[d < max(r * .3, .8)]) if (d < max(r * .3, .8)).any() else np.median(h[on]), np.median(h[(d > r * .6) & on]) if ((d > r * .6) & on).any() else np.median(h[on])
    rise = float(mid - rim) # between about .15 and .75 of the way out, so the whole roof rises by about 1.6 times that
    if rise > .1 * r and rise > .4: top = float(np.quantile(h[on], .95)); return 'bin', top, max(top * .45, top - 1.6 * rise)
    top = float(np.median(h[on])); return ('flat', top, top) if r > 5 or top > 2.6 * r else ('ground', top * 1.05, top)

def stack(h, e, s):
    """(steps east, steps south, height, half the width) of a chimney in surveyed heights `h`, a square with a value for each metre whose middle is where it is mapped; `e` and `s` are the steps from there. None if nothing stands out of its surroundings."""
    near = np.hypot(e, s) < 6; base = float(np.median(h)); top = float(h[near].max())
    if top - base < 5: return None
    parts, _ = ndimage.label(h > base + .8 * (top - base), np.ones((3, 3))); on = parts == parts[np.unravel_index(np.argmax(np.where(near, h, -1)), h.shape)] # what stands as high and hangs together with it
    if on.sum() < 2: # a thin one, of which the laser caught a few loose bits: they are close together and have air around them
        i = np.argmax(np.where(near, h, -1)); on = (h > base + .55 * (top - base)) & (np.hypot(e - e.flat[i], s - s.flat[i]) < 3)
        if on.sum() < 2: return None # a bird
    if np.ptp(e[on]) > 9 or np.ptp(s[on]) > 9: return None # a building
    far = np.hypot(e - e[on].mean(), s - s[on].mean()); ring = (far > 6) & (far < 7.5)
    if (h[ring] > base + .8 * (top - base)).mean() > .3: return None
    return float(e[on].mean()), float(s[on].mean()), top, min(4., max(.45, math.sqrt(ndimage.binary_fill_holes(on).sum() / math.pi) - .45))

def swaps(houses, x, n, top=0):
    """How far around x, n (metres) buildings of the tiles must go for a chimney there: those with an outline that is the chimney itself, not a hall that it rises from."""
    p = shapely.Point(x, n); own = [g for g, _ in houses.on(p.buffer(1)) if g.area < 160 and g.contains(p) and g.centroid.distance(p) < 2]
    if not own: return 0
    far = max(math.dist((x, n), c) for g in own for c in shapely.get_coordinates(g)); tx, ty = int(x // 1000), int(n // 1000); f = f'{getattr(houses, "dir", "")}/m/{tx}_{ty}.bin.gz'
    if os.path.exists(f): # from further off it is drawn with rougher corners
        p = houses.load(f)[1]['p'].astype(float); d = np.hypot(p[:, 0] / 16 + tx * 1000 + 500 - x, ty * 1000 + 500 - p[:, 2] / 16 - n); far = max([far, *d[(d < far + 3.5) & (p[:, 3] / 8 > .4 * top)]])
    return round(float(far) - 1.5, 1) # clearing.ts adds two

class Survey:
    def __init__(self, folder): self.dir, self.kept = folder, {}
    def around(self, x, n, r):
        """Heights and their distances from x, n, or None."""
        k = int(x // 1000), int(n // 1000)
        if k not in self.kept: f = f'{self.dir}/{k[0]}_{k[1]}.npz'; self.kept = {k: np.load(f)['h'] if os.path.exists(f) else None}
        h = self.kept[k]
        if h is None: return None
        u, v, w = x - k[0] * 1000 + PAD, k[1] * 1000 + 1000 + PAD - n, int(min(r, 14.5)) + 1; u0, v0 = max(0, int(u) - w), max(0, int(v) - w); q = h[v0:int(v) + w + 1, u0:int(u) + w + 1]
        self.steps = np.broadcast_arrays(np.arange(q.shape[1])[None] + u0 + .5 - u, np.arange(q.shape[0])[:, None] + v0 + .5 - v); return q / 4., np.hypot(np.arange(q.shape[1])[None] + u0 + .5 - u, np.arange(q.shape[0])[:, None] + v0 + .5 - v)

class Air:
    """The brightness of the ground from above."""
    def __init__(self, folder): self.dir = folder; self.zoom = int(os.path.basename(next(iter(glob.iglob(f'{folder}/*.jpg')))).split('_')[0]); self.kept = {}
    def at(self, x, n):
        from PIL import Image
        lon, lat = geo.inv(x, n); s = 2 ** self.zoom; u = (lon + 180) / 360 * s; v = (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * s; k = int(u), int(v)
        if k not in self.kept: f = f'{self.dir}/{self.zoom}_{k[0]}_{k[1]}.jpg'; self.kept[k] = np.asarray(Image.open(f).convert('L')) if os.path.exists(f) else None
        a = self.kept[k]
        if a is None: return None
        i, j = int((v % 1) * a.shape[0]), int((u % 1) * a.shape[1]); return float(a[max(0, i - 1):i + 2, max(0, j - 1):j + 2].mean())

def paint(silo, r, high, bright):
    if bright is not None and r > 7: return LIGHT if bright > 165 else MIDDLE if bright > 105 else DARK
    return (CONCRETE if high > 3.4 * r else STEEL) if silo else LIGHT

def main():
    a = sys.argv[1:]; opt = lambda k: a[a.index(k) + 1] if k in a else None; pbf, heights, out = a[:3]; air = Air(opt('--aerial')) if opt('--aerial') else None
    towers = [(*geo.fwd(t['lon'], t['lat']), t['r']) for t in json.load(open(opt('--towers'), encoding='utf8'))['tanks']] if opt('--towers') else []
    ways = cut([pbf], (geo.S, geo.W, geo.N, geo.E), ['man_made=silo', 'man_made=storage_tank', 'building=silo', 'building=storage_tank', 'building=tank', 'man_made=chimney', '@']); points, ways = ways[0], ways[1]; left, got, newest = collections.Counter(), [], 0
    for i, (_, p, t) in ways.items():
        silo, tank = 'silo' in (t.get('man_made'), t.get('building')), t.get('man_made') == 'storage_tank' or t.get('building') in ('storage_tank', 'tank')
        if not (silo or tank): continue
        if t.get('location') in ('underground', 'indoor') or str(t.get('layer', '0')).startswith('-') or t.get('covered') == 'yes': left['underground or indoors'] += 1; continue
        c = round_(shapely.Polygon(np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T)))) if len(p) > 3 and p[0] == p[-1] else None
        if c is None: left['not round'] += 1; continue
        got.append((int(c[0] // 1000), int(c[1] // 1000), i, silo, c, t)); newest = max(newest, int(t['@']))
    survey, rows, F = Survey(heights), [], lambda m: f'{round(m / .3048)} ft ({round(m)} m)'
    for *_, i, silo, (x, n, r), t in sorted(got, key=lambda g: g[:3]):
        if any(math.hypot(x - u, n - v) < r + w for u, v, w in towers): left['a water tower'] += 1; continue
        if any(math.hypot(x - q['x'], n - q['n']) < .6 * max(r, q['r']) for q in rows): left['twice'] += 1; continue
        s = survey.around(x, n, r); f = s and form(s[0], s[1], min(r, 14.5))
        if not f: left['not in the survey'] += 1; continue
        shape, top, eave = f; lon, lat = geo.inv(x, n); kind = 'Silo or grain bin' if silo else 'Storage tank'
        rows.append({'x': x, 'n': n, 'id': f'w{i}', 'name': (t.get('name') or kind)[:70], 'kind': kind, 'lat': round(float(lat), 6), 'lon': round(float(lon), 6), 'height': round(top, 1), 'eave': round(eave, 1), 'r': round(r, 1), 'shape': shape, 'paint': paint(silo, r, top, air and air.at(x, n)), 'over': round(r * 1.12 + .5, 1), 'rows': [['Height', 'About ' + F(top)], ['Across', 'About ' + F(r * 2)], ['Drawn', 'Outline from OpenStreetMap, height from a laser survey, the paint a guess']]})
    stacks = [(f'n{i}', *map(float, geo.fwd(lo, la)), t) for i, (lo, la, t) in points.items()] + [(f'w{i}', *map(float, geo.fwd(*np.mean([q[:2] for q in p[:-1]], 0))), t) for i, (_, p, t) in ways.items() if len(p) > 3]; stacks = [s for s in stacks if s[3].get('man_made') == 'chimney']; known = json.load(open(opt('--measured'), encoding='utf8')) if opt('--measured') else {}
    if opt('--chimneys'): json.dump({s[0]: [round(float(v), 7) for v in geo.inv(s[1], s[2])] for s in stacks}, open(opt('--chimneys'), 'w'))
    if opt('--tiles'): from parkland import Houses; houses = Houses(opt('--tiles'))
    else: houses = None
    for i, x, n, t in stacks:
        m = known.get(i); s = None if m else survey.around(x, n, 13); f = s and stack(s[0], *survey.steps)
        if m: u, v = geo.fwd(m['lon'], m['lat']); f = float(u) - x, n - float(v), m['height'], m['r']
        if not f: left['a chimney not in the survey'] += 1; continue
        x += f[0]; n -= f[1]; top, r = f[2:]
        if r > .3 * top: left['as wide as a building'] += 1; continue
        if any(q['kind'] == 'Chimney' and math.hypot(x - q['x'], n - q['n']) < 2 for q in rows): left['twice'] += 1; continue
        lon, lat = geo.inv(x, n); newest = max(newest, int(t.get('@', 0))); rows.append({'x': x, 'n': n, 'id': i, 'name': (t.get('name') or 'Chimney')[:70], 'kind': 'Chimney', 'lat': round(float(lat), 6), 'lon': round(float(lon), 6), 'height': round(top, 1), 'r': round(r, 1), 'shape': 'stack', 'paint': '#8f5d49' if t.get('material') == 'brick' else STEEL if r < .9 else CONCRETE, 'over': swaps(houses, x, n, top) if houses else 0, 'rows': [['Height', 'About ' + F(top)], ['Drawn', 'Place from OpenStreetMap, height and width from a laser survey, shape and paint a guess']]})
        if m and 'beacons' in m: rows[-1] |= {'beacons': m['beacons']}; rows[-1]['rows'][1:1] = [['Warning lights', m['lights']], ['FAA record', m['record']]]
    d = day(newest); json.dump({'asOf': d, 'tanks': [{**{k: v for k, v in q.items() if k not in 'xn'}, 'asOf': d} for q in rows]}, open(out, 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
    print(len(rows), dict(collections.Counter((q['kind'], q['shape']) for q in rows)), collections.Counter(q['paint'] for q in rows), 'left out', dict(left), os.path.getsize(out) // 1000, 'kB'); [print({k: q[k] for k in ('id', 'kind', 'height', 'r', 'shape', 'paint')}) for q in rows[::len(rows) // 9 or 1]]

if __name__ == '__main__': main()
