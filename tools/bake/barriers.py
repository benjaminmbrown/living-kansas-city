"""Fences, walls, hedges, guard rails, concrete barriers, cliffs and the tracks of park trains of a whole city, for "barriers" of city.json (web/src/live/barriers.ts).

    CITY=<id> python tools/bake/barriers.py area.osm.pbf PARKLAND.json OUT_DIR [--pitches FILE] [--without ID,ID]

Those of parks are in the file of parkland.py, PARKLAND.json, and are left out here, as are zoos and theme parks, and the backstops and outfield fences that the map draws itself (FILE is what pitches.py wrote). --without is as for parkland.py.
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
LINK, RAILS, WALL, STONE, HEDGE, BLOCK, STEEL, BOARDS, RAILING, CLIFF, TRACK, TRESTLE = 0, 1, 3, 4, 7, 8, 9, 10, 11, 12, 13, 14 # numbers of zoo.ts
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
    pbf, parkland, out = a; b = geo.S, geo.W, geo.N, geo.E; loc = lambda p: Line(np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T)))
    own = [shapely.make_valid(geo.to_local(g)) for i, t, g in areas([pbf], b, ['tourism=zoo', 'tourism=theme_park', 'leisure=water_park', 'leisure=park', 'leisure=garden', 'tourism=attraction', 'landuse=farmyard'])[1] if i in skip or t.get('tourism') in ('zoo', 'theme_park') or t.get('leisure') == 'water_park']; assert len(own) >= len(skip)
    nodes, ways, _ = cut([pbf], b, ['barrier', 'natural=cliff', *(f'railway={r}' for r in SMALL), 'highway', 'landuse=residential', '@'])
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
