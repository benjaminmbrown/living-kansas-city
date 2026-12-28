"""Fences, walls, hedges, guard rails, concrete barriers, cliffs, weirs, waterfalls and the tracks of park trains of a whole city, for "barriers" of city.json (web/src/live/barriers.ts).

    CITY=<id> python tools/bake/barriers.py area.osm.pbf PARKLAND.json OUT_DIR [--pitches FILE] [--without ID,ID] [--waters DIR] [--tiles DIR]

Those of parks are in the file of parkland.py, PARKLAND.json, and are left out here, as are zoos and theme parks, and the backstops and outfield fences that the map draws itself (FILE is what pitches.py wrote). --without is as for parkland.py. --waters is the folder of the city's `waters`, so that a waterfall lies across the creek as drawn, and --tiles the baked tiles, for how high the water lies: the height of a weir then has 1000 for each tenth of a metre of it added.
Where one stands is OpenStreetMap's, and its height and material if mapped. Of most fences only the line is mapped: those are taken as chain link, and among homes some as boards, chosen by their number so that every run gives the same.
A line is open where a gate is mapped, and where a street, drive or path crosses it; what stands on a bridge is left out, as the map would draw it on the ground below. OUT_DIR gets index.json and one file for each square
of CELL metres, so that a visitor loads only what is near. Needs cargo in PATH, as osm_cut.py does.
"""
import collections, json, math, os, sys
import numpy as np, shapely, shapely.ops
from shapely import LineString as Line, Point

import geo
from osm_cut import areas, cut, day
from parkland import pull
from zoo import bar

CELL, LONG = 8000, 120 # metres; a long line is cut up, as the map puts it together by small squares
LINK, RAILS, WALL, STONE, HEDGE, BLOCK, STEEL, BOARDS, RAILING, CLIFF, TRACK, TRESTLE, FALL = 0, 1, 3, 4, 7, 8, 9, 10, 11, 12, 13, 14, 15 # numbers of zoo.ts
SMALL = ('miniature', 'narrow_gauge') # the trains that people ride in parks
WIDE = {'motorway': 9, 'trunk': 8, 'primary': 7, 'secondary': 6, 'tertiary': 5, 'motorway_link': 4, 'service': 3, 'track': 2.2, 'footway': 1.4, 'path': 1.2, 'cycleway': 1.6, 'steps': 1.4, 'bridleway': 1.4}

def kind(t, number, homes):
    """What is drawn for the tags of a barrier, or None."""
    if t.get('railway') in SMALL: return None if t.get('tunnel') not in (None, 'no') else TRESTLE if t.get('bridge') not in (None, 'no') else TRACK
    b, m = t.get('barrier'), {t.get('material', ''), t.get('fence_type', ''), t.get('wall', '')}
    if t.get('location') in ('underground', 'indoor') or t.get('indoor') == 'yes' or t.get('tunnel') not in (None, 'no') or str(t.get('layer', '0')).startswith('-') or t.get('bridge') not in (None, 'no'): return None
    if b in ('jersey_barrier', 'guard_rail', 'cable_barrier'): return BLOCK if b == 'jersey_barrier' else STEEL
    if t.get('natural') == 'cliff': return CLIFF
    k = bar(t)
    if k == RAILS and b == 'fence': return RAILS if 'split_rail' in m else BOARDS
    if k == LINK:
        if m & {'wood_panel', 'panel', 'vinyl'}: return BOARDS
        if m & {'railing', 'metal', 'metal_bars', 'steel', 'wrought_iron', 'bars'}: return RAILING
        if homes and not m & {'chain_link', 'wire', 'barbed_wire'} and number % 5 < 3: return BOARDS
    return k

def cuts(g, ways, tree, gates, gtree):
    """The openings of a line: round its gates, and where a way crosses it. One that only runs beside it opens nothing."""
    out = [gates[j].buffer(1.8) for j in gtree.query(g.buffer(1.2), 'intersects')]
    for j in tree.query(g, 'crosses'):
        w, r = ways[j]
        out += [Point(p).buffer(r) for p in shapely.get_coordinates(g.intersection(w))]
    return out

def fall(p, flow, pools, seen=(), wide=6.5):
    """The sill of a weir, or of a waterfall that is only mapped as a point, with the lower water on its right; None if no water runs there. `flow` are the waterways of OpenStreetMap, which run downstream; `seen` are
    the creeks as the map draws them (smoother, and some the other way round) with their width: a waterfall lies across one of those."""
    at = p if p.geom_type == 'Point' else p.interpolate(.5, normalized=True); w = min(flow, key=at.distance, default=None)
    if w is None or at.distance(w) > 25 + p.length / 2: return None
    def way(l): s = l.project(at); u, v = (np.array(l.interpolate(q).coords[0]) for q in (max(0, s - 3), min(l.length, s + 3))); return np.array(l.interpolate(s).coords[0]), (v - u) / (np.hypot(*(v - u)) or 1)
    c, d = way(w)
    if p.geom_type == 'Point':
        own = next((q for q in pools if q.covers(Point(c))), None); near = min(seen, key=lambda q: at.distance(q[0]), default=None)
        if own is None and near and at.distance(near[0]) < 15: c, e = way(near[0]); d = e if e @ d >= 0 else -e; wide = near[1] * .8
        n = np.array([-d[1], d[0]]); across = lambda r: Line([c + n * r, c - n * r]); p = across(wide / 2) # from the left bank to the right one
        if own is not None: # two areas of water often meet at a fall; it ends at a bank it all but touches
            near = [q for q in shapely.get_parts(across(60).intersection(shapely.union_all([q.buffer(.05) for q in pools]).buffer(-1.2))) if q.length]
            if near: a, b = shapely.get_coordinates(min(near, key=Point(c).distance))[[0, -1]]; e = (b - a) / math.dist(a, b) * 1.2; p = Line([a - e, b + e])
    q = shapely.get_coordinates(p); e = q[-1] - q[0]
    return Line(q) if e[1] * d[0] - e[0] * d[1] > 0 else Line(q[::-1])

def rounded(q):
    """As rounded() in web/src/live/waters.ts, which draws the creeks."""
    for k in range(2):
        out = [q[0]]
        for a, b, c in zip(q[:-2], q[1:-1], q[2:]):
            u, v = b - a, c - b; l, m = np.hypot(*u), np.hypot(*v); turn = u @ v / (l * m) if l and m else 1
            out += [b] if turn > (.94 if k else .985) or min(l, m) < 3 else [b + (a - b) * .27, b + (c - b) * .27]
        q = out + [q[-1]]
    return q

def creeks(folder):
    """The creeks that the map draws as lines, with their width, from the files of the city's `waters`."""
    out, files = [], [f for f in os.listdir(folder) if f.endswith('.json') and f != 'meta.json']
    for f in files:
        d = json.load(open(os.path.join(folder, f), encoding='utf8'))
        for s in [s for w in d['waters'] for s in w[5]] if f == 'named.json' else d:
            if not s[1]: q = np.cumsum(np.array(s[2:]).reshape(-1, 2), axis=0) * [1., -1.]; out.append((Line(rounded(list(q))), s[0]))
    return out

class Level:
    """How high the water of the map's tiles lies: it is flat, and lower than the ground that is drawn round it."""
    def __init__(self, tiles): self.dir, self.have = tiles, {}
    def at(self, x, n, reach=6):
        from relight import load
        k = math.floor(x / 1000), math.floor(n / 1000)
        if k not in self.have: f = f'{self.dir}/g/{k[0]}_{k[1]}.bin.gz'; S = load(f)[1] if os.path.exists(f) else {}; self.have[k] = (S['wp'][:, [0, 2, 1]] / 16 * [1, -1, 1] + [k[0] * 1000 + 500, k[1] * 1000 + 500, 0], S['wi'].reshape(-1, 3).astype(int)) if len(S.get('wi', ())) else None
        if self.have[k] is None: return None
        p, i = self.have[k]; t = p[i]; box = (t[:, :, 0].min(1) < x) & (t[:, :, 0].max(1) > x) & (t[:, :, 1].min(1) < n) & (t[:, :, 1].max(1) > n)
        for q in t[box]:
            if shapely.Polygon(q[:, :2]).covers(Point(x, n)): return float(q[:, 2].mean())
        d = np.hypot(p[:, 0] - x, p[:, 1] - n); return float(p[d.argmin(), 2]) if d.min() < reach else None

def pieces(g, open_, long=LONG):
    """What is left of a line without its openings, in lengths of `long` at most."""
    rest = g.difference(shapely.union_all(open_)) if open_ else g; out = []
    for q in shapely.get_parts(rest):
        if q.geom_type != 'LineString' or q.length < 1.2: continue
        n = math.ceil(q.length / long); out += [shapely.ops.substring(q, i / n, (i + 1) / n, normalized=True) for i in range(n)] if n > 1 else [q]
    return out

def row(k, high, g):
    """[kind, height in tenths of a metre or 0 for the usual, x, z, then the steps from point to point] in tenths of a metre, z to the south."""
    p = np.round(shapely.get_coordinates(g.simplify(.15)) * [10, -10]).astype(int); d = np.diff(p, axis=0); d = d[(d != 0).any(1)]
    return [k, round((high or 0) * 10), *map(int, p[0]), *map(int, d.ravel())] if len(d) else None

def main():

    a = sys.argv[1:]; balls = []
    if '--pitches' in a: i = a.index('--pitches'); balls = json.load(open(a[i + 1], encoding='utf8'))['pitches']; del a[i:i + 2]
    skip = set()
    if '--without' in a: i = a.index('--without'); skip = set(a[i + 1].split(',')); del a[i:i + 2]
    more = {}
    for k in ('waters', 'tiles'):
        if f'--{k}' in a: i = a.index(f'--{k}'); more[k] = a[i + 1]; del a[i:i + 2]
    pbf, parkland, out = a; b = geo.S, geo.W, geo.N, geo.E; loc = lambda p: Line(np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T)))
    own = [shapely.make_valid(geo.to_local(g)) for i, t, g in areas([pbf], b, ['tourism=zoo', 'tourism=theme_park', 'leisure=water_park', 'leisure=park', 'leisure=garden', 'tourism=attraction', 'landuse=farmyard'])[1] if i in skip or t.get('tourism') in ('zoo', 'theme_park') or t.get('leisure') == 'water_park']; assert len(own) >= len(skip)
    nodes, ways, _ = cut([pbf], b, ['barrier', 'natural=cliff', 'waterway', *(f'railway={r}' for r in SMALL), 'highway', 'landuse=residential', '@'])
    drawn = [Line([(r[i] / 10, -r[i + 1] / 10) for i in range(2, len(r) - 1, 2)]).buffer(.8) for r in json.load(open(parkland, encoding='utf8'))['bars']]; T0 = shapely.STRtree(drawn); T1 = shapely.STRtree(own)
    W, over, homes = [], [], []
    for _, p, t in ways.values():
        if t.get('landuse') == 'residential' and len(p) > 3 and p[0] == p[-1]: homes.append(shapely.make_valid(shapely.Polygon(loc(p).coords)))
        h = t.get('highway')
        if not h or len(p) < 2 or h in ('proposed', 'corridor', 'construction') or t.get('tunnel') not in (None, 'no') or t.get('area') == 'yes': continue
        if t.get('bridge') not in (None, 'no'): over.append(loc(p).buffer(WIDE.get(h, 4.5) + 3, cap_style='flat')); continue # nothing opens below it, and nothing of it stands on the ground
        W.append((loc(p), WIDE.get(h, 4.5)))
    ball = []
    for r in balls:
        x, n = r[1], -r[2]
        if r[0] < 2:
            ball.append(Point(x, n).buffer(13 if r[4] >= 50 else 10))
            if r[5] != 1 and r[4] >= 50 and len(r) > 10 and len(r[10]) > 5: ball.append(Line([(x + p, n - q) for p, q in zip(r[10][::2] + r[10][:1], r[10][1::2] + r[10][1:2])]).buffer(6))
    courts = [Point(r[1], -r[2]).buffer(max(r[4], r[5]) * .75) for r in balls if r[0] in (5, 6)]
    gates = [Point(*geo.fwd(lo, la)) for lo, la, t in nodes.values() if 'gate' in t.get('barrier', '') or t.get('barrier') in ('entrance', 'cycle_barrier')]
    TW, TO, TB, TC, TG, TH = (shapely.STRtree(q) for q in ([w for w, _ in W], over, ball, courts, gates, homes)); cells, length, left, newest = collections.defaultdict(list), collections.Counter(), collections.Counter(), 0
    flow = [loc(p) for _, p, t in ways.values() if t.get('waterway') in ('river', 'stream', 'canal', 'ditch', 'drain') and len(p) > 1]; TF = shapely.STRtree(flow); pools = [shapely.make_valid(geo.to_local(g)) for _, t, g in areas([pbf], b, ['natural=water'])[1]]; TP = shapely.STRtree(pools)
    seen = creeks(more['waters']) if 'waters' in more else []; TS = shapely.STRtree([l for l, _ in seen]); level = Level(more['tiles']) if 'tiles' in more else None
    sills = [(Point(*geo.fwd(lo, la)), t) for lo, la, t in nodes.values() if t.get('waterway') in ('weir', 'waterfall')] + [(loc(p), t) for _, p, t in ways.values() if t.get('waterway') == 'weir' and len(p) > 1 and p[0] != p[-1]]
    for g, t in sorted(sills, key=lambda q: q[0].bounds):
        mid = g if g.geom_type == 'Point' else g.interpolate(.5, normalized=True)
        if len(T1.query(mid, 'within')): left['in a zoo or theme park'] += 1; continue
        r = None; reach = mid.buffer(25 + g.length / 2); q = fall(g, [flow[j] for j in TF.query(reach, 'intersects')], [pools[j] for j in TP.query(reach, 'intersects')], [seen[j] for j in TS.query(reach, 'intersects')])
        if q and q.length > 1.5:
            high = pull(t, 'height', .3, 6) or (1.2 if t['waterway'] == 'waterfall' else .6); m = np.array(q.interpolate(.5, normalized=True).coords[0]); e = np.subtract(q.coords[-1], q.coords[0]) / math.dist(q.coords[0], q.coords[-1]); down = np.array([e[1], -e[0]]) * 3
            lo, up_ = (level.at(*(m + down * k)) for k in (1, -1)) if level else (None, None)
            if lo is not None and up_ is not None: high = min(6, max(high, up_ - lo + .15)) # the tiles have a step there already
            r = row(FALL, high, q)
            if r and lo is not None: r[1] += round(lo * 10) * 1000
        if r: cells[math.floor(r[2] / 10 / CELL), math.floor(r[3] / 10 / CELL)].append(r); length[FALL] += q.length; newest = max(newest, int(t['@']))
        else: left['a weir where no water runs'] += 1
    for i in sorted(ways):
        _, p, t = ways[i]
        if 'barrier' not in t and t.get('natural') != 'cliff' and t.get('railway') not in SMALL or len(p) < 2: continue
        g = loc(p)
        if g.length < 1.2: continue
        mid = g.interpolate(.5, normalized=True); k = kind(t, i, len(TH.query(mid, 'within')) > 0)
        if k is None: left['not drawn'] += 1; continue
        if len(TO.query(mid, 'within')): left['on or under a bridge'] += 1; continue
        if len(T1.query(mid, 'within')): left['in a zoo or theme park'] += 1; continue
        same = [drawn[j] for j in T0.query(g, 'intersects')]
        if same and g.intersection(shapely.union_all(same)).length > .4 * g.length: left['drawn with a park'] += 1; continue
        high = pull(t, 'height', .4, 8) or (3. if k == LINK and len(TC.query(g, 'intersects')) else 1.6 if k == LINK else 4. if t.get('wall') == 'noise_barrier' else 1.1 if k in (WALL, STONE) else 0)
        for q in [g] if k in (TRACK, TRESTLE) else pieces(g, cuts(g, W, TW, gates, TG) + [ball[j] for j in TB.query(g, 'intersects')] + [over[j] for j in TO.query(g, 'intersects')]):
            r = row(k, high, q)
            if r: cells[math.floor(r[2] / 10 / CELL), math.floor(r[3] / 10 / CELL)].append(r); length[k] += q.length
        newest = max(newest, int(t['@']))
    os.makedirs(out, exist_ok=True); size = 0
    for f in os.listdir(out):
        if f.endswith('.json'): os.remove(os.path.join(out, f)) # this tool's own, of an earlier run
    for (x, z), rows in sorted(cells.items()): s = json.dumps(rows, separators=(',', ':')); size += len(s); open(f'{out}/{x}_{z}.json', 'w', newline='\n').write(s)
    json.dump({'asOf': day(newest), 'cell': CELL, 'cells': [f'{x}_{z}' for x, z in sorted(cells)]}, open(f'{out}/index.json', 'w', newline='\n'), separators=(',', ':'))
    print(sum(map(len, cells.values())), 'pieces in', len(cells), 'files,', size // 1000, 'kB, biggest', max(len(json.dumps(r, separators=(',', ':'))) for r in cells.values()) // 1000, 'kB; km', {k: round(v / 1000, 1) for k, v in sorted(length.items())}, 'left out', dict(left), day(newest))

if __name__ == '__main__': main()
