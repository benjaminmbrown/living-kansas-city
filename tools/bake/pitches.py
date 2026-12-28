"""How each mapped sports field and court lies, so that its lines and equipment can be drawn on it.

    CITY=<id> python tools/bake/pitches.py OUT.json area.osm.pbf [another.osm.pbf ...] [--homes HOMES.json]

OUT is for "pitches" of city.json (web/src/live/pitches.ts). The outline and the sport are the map's; which way a field lies and how big it is are worked out from the
outline, and the lines follow from the usual measures of the sport. A long shape is a box: middle, direction of its long side, length and width. A baseball or softball
field is a fan: home plate, the direction to center field, and how far out it goes. Home is where the two straight sides would meet, found by laying a quarter circle
over the outline until it fits best. A field that fits neither is left out, and so is one indoors, closed, or without a sport that has lines; how many is printed.
An outline can fit from two corners alike. HOMES.json says where home plate is for such fields: {"<way>": [lon, lat] or [lon, lat, heading in degrees]}.
"""
import argparse, collections, datetime, json, math, os, sys
from pathlib import Path
import numpy as np, shapely
from shapely.affinity import rotate, translate

import geo
from osm_cut import areas, day

SPORTS = ['baseball', 'softball', 'american_football', 'soccer', 'basketball', 'tennis', 'pickleball', 'volleyball', 'beachvolleyball', 'futsal', 'four_square', 'horseshoes']
SAME = {'football': 'american_football', 'beach_volleyball': 'beachvolleyball', 'cricket;baseball': 'baseball'}
FAN = {'baseball', 'softball'}
LEAST_FIT, LEAST_BOX = .72, .80 # how much of the outline and the shape laid over it must be shared
ONE = {'tennis': (36.6, 18.3), 'pickleball': (18.3, 9.1)} # a court with the room around it, metres: a bigger outline holds several

def fan(r, n=16):
    """A quarter circle that opens to the north from home at 0, 0, with the few metres behind the plate that belong to a field."""
    b = min(9., r * .12); return shapely.Polygon([(-b, -b * .4), (0, -b), (b, -b * .4)] + [(r * math.sin(a), r * math.cos(a)) for a in np.linspace(math.pi / 4, -math.pi / 4, n)])

def shared(a, b): i = a.intersection(b).area; return i / (a.area + b.area - i)

def diamond(g, home=None, near=12.):
    """(x, north, heading in degrees, reach, fit) of the quarter circle that lies best over an outline; with its home no further than `near` metres from `home` if that is known."""
    r = math.sqrt(4 * g.area / math.pi) * .985; c = g.centroid; best = (0, 0, 0, 0, r); base = {}
    def fit(x, n, h, r):
        if home is not None and math.hypot(x - home[0], n - home[1]) > near: return 0
        k = round(r, 1); f = base.setdefault(k, fan(k)); return shared(g, translate(rotate(f, -h, origin=(0, 0)), x, n))
    for h in range(0, 360, 10): # the middle of a quarter circle is 0.6 of its radius out from home
        a = math.radians(h); x, n = (c.x - .58 * r * math.sin(a), c.y - .58 * r * math.cos(a)) if home is None else home; s = fit(x, n, h, r)
        if s > best[0]: best = (s, x, n, h, r)
    step, turn = r * .08, 6.
    while step > .25:
        s, x, n, h, r = best; tries = [(x + step, n, h, r), (x - step, n, h, r), (x, n + step, h, r), (x, n - step, h, r), (x, n, h + turn, r), (x, n, h - turn, r), (x, n, h, r + step), (x, n, h, r - step)]
        t = max(((fit(*q), *q) for q in tries), key=lambda q: q[0])
        if t[0] > s + 1e-6: best = t
        else: step /= 2; turn /= 2
    s, x, n, h, r = best; return x, n, h % 360, r, s

def box(g):
    """(x, north, heading of the long side, length, width, fit) of the tightest box around an outline."""
    b = shapely.minimum_rotated_rectangle(g); p = np.array(b.exterior.coords); e = p[1:3] - p[0:2]; l = np.hypot(*e.T); k = int(l[1] > l[0]); m = p[:4].mean(0)
    return m[0], m[1], math.degrees(math.atan2(e[k][0], e[k][1])) % 180, l[k], l[1 - k], g.area / b.area

def courts(sport, x, n, h, long, wide):
    """An outline drawn around several courts side by side, as its courts; else itself."""
    if sport not in ONE: return [(x, n, h, long, wide)]
    L, W = ONE[sport]; best = None
    for turned in (0, 1): # courts lie across a row of them
        a, b = (wide, long) if turned else (long, wide); rows, cols = max(1, round(a / L)), max(1, round(b / W)); off = abs(math.log(a / rows / L)) + abs(math.log(b / cols / W))
        if best is None or off < best[0] - .05: best = (off, turned, a, b, rows, cols)
    _, turned, a, b, rows, cols = best; d = math.radians(h + 90 * turned); u, v = (math.sin(d), math.cos(d)), (math.cos(d), -math.sin(d))
    return [(x + u[0] * (i + .5 - rows / 2) * a / rows + v[0] * (j + .5 - cols / 2) * b / cols, n + u[1] * (i + .5 - rows / 2) * a / rows + v[1] * (j + .5 - cols / 2) * b / cols, (h + 90 * turned) % 180, a / rows, b / cols) for i in range(rows) for j in range(cols)]

def main():
    a = argparse.ArgumentParser(); a.add_argument('out'); a.add_argument('files', nargs='+'); a.add_argument('--homes'); a = a.parse_args(); out, files = a.out, a.files; homes = json.load(open(a.homes, encoding='utf-8')) if a.homes else {}; _, shapes = areas(files, (geo.S, geo.W, geo.N, geo.E), ['leisure=pitch'], edited=True); rows, count, newest = [], collections.Counter(), 0; fits = []
    for i, t, g in shapes:
        if t.get('leisure') != 'pitch': continue
        said = [SAME.get(s.strip(), s.strip()) for s in t.get('sport', '').split(';')]; said = [s for s in said if s in SPORTS]
        if t.get('baseball') == 'softball' and said[:1] == ['baseball']: said[0] = 'softball'
        if not said: count['no sport with lines'] += 1; continue
        if t.get('indoor') in ('yes', 'room') or t.get('disused') == 'yes' or t.get('access') == 'no' and t.get('abandoned'): count['indoors or closed'] += 1; continue
        g = shapely.make_valid(geo.to_local(g)); g = max(g.geoms, key=lambda q: q.area) if hasattr(g, 'geoms') else g
        if g.geom_type != 'Polygon' or g.area < 12: count['too small'] += 1; continue
        g = shapely.Polygon(g.exterior); s = said[0]; d = datetime.datetime.fromtimestamp(int(t['@']), datetime.timezone.utc); when = d.year * 10000 + d.month * 100 + d.day; newest = max(newest, int(t['@']))
        try: hoops = int(t.get('hoops', -1))
        except ValueError: hoops = -1
        hard = {'grass': 1, 'artificial_turf': 2, 'dirt': 3, 'clay': 3, 'sand': 4, 'concrete': 5, 'asphalt': 6, 'acrylic': 7, 'hard': 7, 'tartan': 7}.get(t.get('surface', ''), 0); wid = int(i[1:])
        if s in FAN:
            known = homes.pop(str(wid), None); x, n, h, r, f = diamond(g, known and [float(v) for v in geo.fwd(*known[:2])]); fits.append(f)
            if known and len(known) > 2: (x, n), h = map(float, geo.fwd(*known[:2])), known[2]
            if (f < LEAST_FIT and not known) or r < 25: count['no clear home plate'] += 1; continue
            rows.append([SPORTS.index(s), round(x, 1), round(-n, 1), round(h, 1), round(r, 1), 0, hard, hoops, wid, when, [round(v, 1) for p in shapely.simplify(g, .4).exterior.coords[:-1] for v in (p[0] - x, -(p[1] - n))]]); count[s] += 1; continue
        x, n, h, long, wide, f = box(g)
        if f < LEAST_BOX or long > 6 * wide: count['not a box'] += 1; continue
        for c in courts(s, x, n, h, long, wide): rows.append([SPORTS.index(s), *(round(v, 1) for v in (c[0], -c[1], c[2], c[3], c[4])), hard, hoops, wid, when]); count[s] += 1
    if homes: print('homes given for fields that are not there:', *homes)
    laid = [shapely.Polygon([(r[1] + r[10][k], r[2] + r[10][k + 1]) for k in range(0, len(r[10]), 2)]).buffer(0) if r[0] < 2 else rotate(shapely.box(r[1] - r[5] / 2, r[2] - r[4] / 2, r[1] + r[5] / 2, r[2] + r[4] / 2), r[3]) for r in rows]; tree = shapely.STRtree(laid)
    for k, r in enumerate(rows): # a diamond whose outfield another field lies on has no fence across it
        if r[0] < 2 and any(j != k and laid[k].intersection(laid[j]).area > 60 for j in tree.query(laid[k], 'intersects')): r[5] = 1; count['diamonds that share their ground'] += 1
    Path(out).parent.mkdir(parents=True, exist_ok=True); Path(out).write_text('{"asOf":' + json.dumps(day(newest)) + ',"sports":' + json.dumps(SPORTS) + ',"pitches":[' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in rows) + ']}\n', encoding='utf-8', newline='\n')
    print(len(rows), 'fields and courts;', dict(count.most_common()), ';', os.path.getsize(out) // 1024, 'KB'); print('fit of the fans, by tenths:', sorted(collections.Counter(round(f, 1) for f in fits).items()))

if __name__ == '__main__': main()
