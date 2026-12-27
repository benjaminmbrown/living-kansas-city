"""Rounds for made-up garbage trucks on the real streets where people live.
  CITY=<city> python tools/bake/rounds.py FOLDER area.osm.pbf [another.osm.pbf ...]
FOLDER is for "waste.rounds" of city.json (web/src/live/rounds.ts): index.json, and a file for each square of 10 km with a truck in it. Which streets are served, when and by whom is not known and is
made up. A truck has a few streets that hang together, goes along each of them once each way, as one with an arm on its right side must, turns round only at a dead end, and so comes back to where it began.
It stops at the houses on its right that are on the map. A round is [x, z of its start, path: how it goes on from there, stops: metres from one to the next], all in tenths of a metre."""
import collections, json, math, os, random, shutil, sys
from pathlib import Path
import numpy as np, shapely
from shapely.geometry import LineString
from shapely.ops import substring

import geo
from osm_cut import cut, day

SPACE, LONG, SIDE = 1500, 2100, 1.7      # metres: between two trucks at least, of streets for each, and to the right of the middle of the street
CELL, TIP = 10000, 5.2                   # metres: of a square, and round which it turns at a dead end
unit = lambda v: v / (np.hypot(*v) or 1)


def network(ways):
    """Streets between corners: (corner, corner, points)."""
    uses = collections.Counter(); lines = []
    for ids, p, t in ways:
        for k, i in enumerate(ids): uses[i] += 1 if k in (0, len(ids) - 1) else 2
        lines.append((ids, p))
    out = []
    for ids, p in lines:
        a = 0
        for k in range(1, len(ids)):
            if k == len(ids) - 1 or uses[ids[k]] > 2: out.append((ids[a], ids[k], np.array(p[a:k + 1]))); a = k
    # a corner that only two pieces share is no corner
    at = collections.defaultdict(list); live = dict(enumerate(out))
    for k, (a, b, _) in live.items(): at[a].append(k); at[b].append(k)
    for n in list(at):
        l = at[n]
        if len(l) != 2 or l[0] == l[1]: continue
        i, j = l; a, b, p = live[i]; c, d, q = live[j]
        if a == n: a, p = b, p[::-1]
        if d == n: d, q = c, q[::-1]
        elif c != n: continue
        if a == d: continue
        live[i] = (a, d, np.vstack([p, q[1:]])); del live[j]; at[d] = [i if k == j else k for k in at[d]]; at[n] = []
    return list(live.values())

def gather(seed, at, streets, taken):
    """Streets near one, nearest first, until there are enough."""
    got, queue, seen, L = [], collections.deque([seed]), {seed}, 0
    while queue and L < LONG:
        k = queue.popleft(); got.append(k); L += streets[k][3]
        for n in streets[k][:2]:
            for j in at[n]:
                if j not in seen and j not in taken: seen.add(j); queue.append(j)
    return got, L

def circuit(got, streets):
    """Every street once each way, and round only where there is no other way: (street, forwards)."""
    out = collections.defaultdict(list)
    for k in got: a, b = streets[k][:2]; out[a].append((k, True)); out[b].append((k, False))
    def head(k, fwd, end): p = streets[k][2] if fwd else streets[k][2][::-1]; return unit(p[-1] - p[-2]) if end else unit(p[1] - p[0])
    # which street follows which at each corner: pair them so that none goes straight back, then join the loops this makes
    after = {}
    for n, l in out.items():
        ins = [(k, not f) for k, f in l]
        if len(l) == 1: after[ins[0]] = l[0]; continue
        m = len(l); h = [math.atan2(*head(k, f, False)) for k, f in l]; order = sorted(range(m), key=lambda i: h[i])
        for a, i in enumerate(order): after[ins[i]] = l[order[(a + 1) % m]]          # always the next street round the corner
    loop = {}
    def paint():
        loop.clear()
        for s in after:
            if s in loop: continue
            c, x = len(set(loop.values())), s
            while x not in loop: loop[x] = c; x = after[x]
    paint()
    for n, l in out.items():
        ins = [(k, not f) for k, f in l]
        for i in range(len(ins)):
            for j in range(i):
                a, b = ins[i], ins[j]
                if loop[a] != loop[b] and (after[a][0] != b[0] and after[b][0] != a[0] or len(ins) == 2): after[a], after[b] = after[b], after[a]; paint()
    first = (got[0], True); x, way = first, []
    while True:
        way.append(x); x = after[x]
        if x == first: return way

def path(way, streets):
    """The line a truck drives, on the right side of the street, with its corners cut round."""
    legs = []
    for k, f in way:
        p = streets[k][2] if f else streets[k][2][::-1]; g = LineString(p).simplify(.3); o = g.offset_curve(-SIDE, join_style='round')
        if o.is_empty or o.geom_type != 'LineString' or o.length < 3: o = g
        legs.append((k, o, unit(p[-1] - p[-2]), unit(p[1] - p[0]), p[-1]))
    out, n = [], len(legs); cuts = []
    for i in range(n):
        a, b = legs[i], legs[(i + 1) % n]; c = float(a[2] @ b[3]); cuts.append(0 if a[0] == b[0] and c < -.9 else 1.2 if c > .92 else 7)
    for i in range(n):
        k, o, end, start, tip = legs[i]; L = o.length; a, b = min(cuts[i - 1] or 8, L * .42), min(cuts[i] or 8, L * .42); out += list(substring(o, a, L - b).coords); nx = legs[(i + 1) % n]
        if not cuts[i]:                                                                 # round the end of a dead end
            r = np.array([end[1], -end[0]]); c = tip - end * 2.5
            out += [tuple(c + end * u * TIP + r * v * TIP) for u, v in ((-.75, .7), (0, 1), (.5, .87), (.87, .5), (1, 0), (.87, -.5), (.5, -.87), (0, -1), (-.75, -.7))]
        else:
            m = nx[1].length; q = np.array(nx[1].interpolate(min(cuts[i], m * .42)).coords[0]); p = np.array(out[-1]); d = math.dist(p, q); c1, c2 = p + end * d * .4, q - nx[3] * d * .4
            out += [tuple((1 - t) ** 3 * p + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t * t * c2 + t ** 3 * q) for t in (.25, .5, .75)]
    out.append(out[0]); return LineString(out).simplify(.12)

def stops(line, tree, homes):
    """Metres along the way of the houses on its right, one at a time and none in a bend."""
    near = {int(i) for i in tree.query(line, 'dwithin', 42)}; found = []; c = np.array(line.coords); step = np.diff(c, axis=0); long = np.hypot(*step.T); s0 = np.r_[0, np.cumsum(long)]; ok = long > 5
    if not ok.any(): return []
    a, d, l = c[:-1][ok], step[ok] / long[ok, None], long[ok]; base = s0[:-1][ok]
    for i in near:
        h = homes[i]; w = h - a; u = (w * d).sum(1); r = w[:, 0] * d[:, 1] - w[:, 1] * d[:, 0]; q = np.where((u > 1.5) & (u < l - 1.5) & (r > 9) & (r < 42), r, 1e9); j = int(q.argmin())
        if q[j] < 1e8: found.append(float(base[j] + u[j]))
    out = []
    for s in sorted(found):
        if not out or s - out[-1] > 8.5: out.append(s)
    return out


def main():
    folder, *files = sys.argv[1:]; box = (geo.S, geo.W, geo.N, geo.E); rng = random.Random(7); _, ways, _ = cut(files, box, ['highway=residential', 'highway=living_street', '@'])
    xy = lambda p: np.column_stack(geo.fwd(*np.array([q[:2] for q in p], dtype=float).T)); keep = [(i, xy(p), t) for i, p, t in ways.values() if len(p) > 1 and len(i) == len(p) and t.get('highway') in ('residential', 'living_street') and t.get('access') not in ('private', 'no') and t.get('oneway') != 'yes' and t.get('surface') not in ('dirt', 'gravel', 'unpaved', 'ground')]
    stamp = max(int(t['@']) for *_, t in keep if t.get('@')); _, built, _ = cut(files, box, ['building']); homes = np.array([xy(p).mean(0) for _, p, t in built.values() if len(p) > 3 and t.get('building') in ('yes', 'house', 'detached', 'residential', 'semidetached_house', 'terrace') and not any(t.get(k) for k in ('shop', 'amenity', 'office'))])
    tree = shapely.STRtree(shapely.points(homes)); streets = [(a, b, p, float(np.hypot(*np.diff(p, axis=0).T).sum())) for a, b, p in network(keep)]; at = collections.defaultdict(list)
    for k, (a, b, *_) in enumerate(streets): at[a].append(k); a != b and at[b].append(k)
    streets_ok = [k for k, s in enumerate(streets) if s[0] != s[1] and s[3] > 60]; order = rng.sample(streets_ok, len(streets_ok)); taken, starts, cells, total, halts = set(), collections.defaultdict(list), collections.defaultdict(list), 0, 0
    for k in order:
        m = streets[k][2][0]; a, b = int(m[0] // SPACE), int(m[1] // SPACE)
        if k in taken or any(math.dist(m, q) < SPACE for i in (-1, 0, 1) for j in (-1, 0, 1) for q in starts[a + i, b + j]): continue
        got, L = gather(k, at, streets, taken); got = [q for q in got if streets[q][0] != streets[q][1]]
        if L < 900: continue
        line = path(circuit(got, streets), streets); s = stops(line, tree, homes)
        if len(s) < 45 or len(s) < line.length / 60: continue                          # too few houses for a truck to come
        taken |= set(got); starts[a, b].append(m); c = np.round(np.array(line.coords) * [10, -10]).astype(int); total += line.length; halts += len(s); d = np.round(np.array(s) * 10).astype(int)
        cells[int(m[0] // CELL), int(-m[1] // CELL)].append([int(c[0][0]), int(c[0][1]), np.diff(c, axis=0).ravel().tolist(), np.diff(d, prepend=0).tolist()])
    out = Path(folder); out.mkdir(parents=True, exist_ok=True); [f.unlink() for f in out.glob('*_*.json')]; size = 0
    for (a, b), l in cells.items(): f = out / f'{a}_{b}.json'; f.write_text('[' + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in l) + ']\n', encoding='utf-8', newline='\n'); size += f.stat().st_size
    (out / 'index.json').write_text(json.dumps({'asOf': day(stamp), 'cell': CELL, 'cells': sorted(f'{a}_{b}' for a, b in cells)}, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    print(len(homes), 'houses,', len(streets), 'streets;', sum(map(len, cells.values())), 'trucks,', round(total / 1000), 'km,', halts, 'stops,', len(cells), 'files,', size // 1024, 'KB')


if __name__ == '__main__': main()
