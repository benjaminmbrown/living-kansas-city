"""Traffic signals, stop, yield and speed limit signs for the streets of a city, from OpenStreetMap: those that are mapped, and where they are
not, those one would expect there. Each keeps which of the two it is.

    CITY=<id> PYTHONPATH=tools/bake python tools/bake/signs.py OUT.bin DAY area.osm.pbf [another.osm.pbf ...]

DAY is the day of the extract, YYYY-MM-DD. Needs shapely, pyproj and Rust (see osm_cut.py). Data (c) OpenStreetMap contributors, ODbL 1.0.

What is assumed: where a pole stands and what it carries (one mast over each approach, on its far right corner); who stops where no sign is mapped:
a smaller street at a bigger one, the stem of a T unless both are short quiet streets, everyone where two busy streets meet without signals, and the shorter of two equal streets that
cross; and where along a street its speed limit, which is mapped, is posted. Driving is on the right. How long a signal is green is made up.

OUT is little-endian: 'LBS1', the day as uint32 (YYYYMMDD), the count, then two uint32 a sign. Low word: x (19 bits) and bits 0-12 of z; high word:
z's other 6 bits, heading (8), kind (3), assumed (1), value (8). x and z are quarter metres east and south of the city's middle, plus 262144. The heading is
the way the drivers it is for are going, 0 north, 64 east. Value: a limit in mph, or for a signal its street (bit 0), its place's own number (1-5), heads less one (6-7)."""
import collections, gc, json, math, os, struct, sys, time, zlib
import numpy as np, shapely, geo
from osm_cut import cut
B = json.load(open(f"cities/{os.environ['CITY']}/city.json", encoding='utf8'))['bounds']
CLASS = {'motorway': 0, 'trunk': 1, 'primary': 2, 'secondary': 3, 'tertiary': 4, 'residential': 5, 'unclassified': 5, 'living_street': 5, 'service': 6}
WIDTH = {0: 3.7, 1: 3.6, 2: 3.5, 3: 3.4, 4: 3.2, 5: 3.0, 6: 2.8}  # as bake.py draws them
SIGNAL, STOP, YIELD, LIMIT = 0, 1, 2, 3
ARM = 3.9  # how far from its pole a signal's first head hangs, as web/src/live/signs.ts draws it

def number(s, d):
    try: return max(1, min(6, int(float(s.split(';')[0]))))
    except Exception: return d
class Road:
    def __init__(s, i, nodes, t):
        hw = t['highway']; s.id = i; s.n = nodes; s.link = hw.endswith('_link'); s.c = CLASS[hw.replace('_link', '')]; ow = t.get('oneway'); s.ring = t.get('junction') in ('roundabout', 'circular')
        if ow == '-1': s.n = nodes[::-1]
        s.one = ow in ('yes', '1', '-1') or s.ring or s.c == 0 and ow != 'no'; s.name = t.get('name', ''); s.bridge = t.get('bridge', 'no') != 'no' or t.get('tunnel', 'no') != 'no'
        d = 1 if s.link else 2 if not s.one or s.c == 0 else 1 if s.c > 3 else 2; s.lanes = number(t.get('lanes', ''), d); w = s.lanes * WIDTH[s.c]
        if s.c == 5: w = max(w, 4.8 if s.one else 6.4) + (1.8 if s.one else 1.4)
        elif s.c in (2, 3, 4) and not s.link: w += 1.4
        elif s.c < 2: w += 2
        s.w = w; m = t.get('maxspeed', '').replace(' mph', ''); s.mph = int(m) if m.isdigit() and 5 <= int(m) <= 75 and int(m) % 5 == 0 else 0

def read(files):
    marks, roads, at = {}, {}, {}; nodes, ways, _ = cut(files, (B['south'], B['west'], B['north'], B['east']), ['highway', 'traffic_sign'])
    def place(i, lon, lat): at[i] = (lon, lat)
    for i, (lon, lat, t) in nodes.items():
        if t.get('highway') in ('traffic_signals', 'stop', 'give_way') or t.get('traffic_sign', '').startswith(('US:R1-1', 'US:R1-2', 'stop', 'maxspeed')): marks[i] = t; place(i, lon, lat)
    for i, (ids, line, t) in ways.items():
        if t.get('highway', '').replace('_link', '') not in CLASS or t.get('area') == 'yes' or len(ids) < 2: continue
        for n, (lon, lat) in zip(ids, line): place(n, lon, lat)
        roads[i] = Road(i, ids, t)
    e, k = geo.fwd(*np.array(list(at.values())).T)  # all at once: one by one takes longer than the rest together
    return marks, roads, dict(zip(at, zip(e.tolist(), (-k).tolist())))

def turn(a, b): return (a - b + 180) % 360 - 180
class Net:
    """The streets as legs between nodes: from[n] = [(next node, road, may one drive n -> next)]"""
    def __init__(s, roads, at):
        s.at = at; s.adj = collections.defaultdict(list)
        for r in roads.values():
            for a, b in zip(r.n, r.n[1:]):
                if a != b: s.adj[a].append((b, r, True)); s.adj[b].append((a, r, not r.one))
    def way(s, n, m, r, far=18):
        """The direction from n along a leg, in degrees from north, over its first metres; and how far it runs before anything else meets it."""
        x0, z0 = s.at[n]; p, q, gone = n, m, 0; end = None
        while True:
            x, z = s.at[q]; gone += math.dist(s.at[p], (x, z))
            if end is None and (math.hypot(x - x0, z - z0) >= far): end = (x, z)
            k = [a for a in s.adj[q] if a[0] != p]
            if len(s.adj[q]) != 2 or not k or gone > 400: break
            p, q = q, k[0][0]
        x, z = end or (x, z); return math.degrees(math.atan2(x - x0, z0 - z)) % 360, gone, len(s.adj[q]) == 1, q

def make(marks, roads, at):
    main = {i: r for i, r in roads.items() if r.c < 6}; net, out, tally = Net(main, at), [], collections.Counter(); onroad = collections.defaultdict(list)
    for r in main.values():
        for k, n in enumerate(r.n): onroad[n].append((r, k))
    def put(x, z, head, kind, guess, value, what): out.append((x, z, head % 360, kind, guess, value)); tally[what] += 1
    def beside(x, z, head, fore, right): a = math.radians(head); return x + math.sin(a) * fore + math.cos(a) * right, z - math.cos(a) * fore + math.sin(a) * right
    junction = {n for n, l in net.adj.items() if len(l) >= 3}; grid = collections.defaultdict(list)
    for n in junction: grid[int(at[n][0] // 40), int(at[n][1] // 40)].append(n)
    near = lambda p, far: sorted((math.dist(p, at[n]), n) for i in (-1, 0, 1) for j in (-1, 0, 1) for n in grid[int(p[0] // 40) + i, int(p[1] // 40) + j] if math.dist(p, at[n]) <= far)

    # signals: each mapped one goes to the crossing it is nearest to along its own street, and crossings a short leg apart are one place (a divided road)
    lit = {n for n, t in marks.items() if t.get('highway') == 'traffic_signals' and t.get('traffic_signals') not in ('emergency', 'ramp_meter') and n in onroad}; seed = {}
    for n in lit:
        if n in junction: seed[n] = n; continue
        best = None
        for m, r, _ in net.adj[n]:
            p, q, g = n, m, math.dist(at[n], at[m])
            while g < 45:
                if q in junction: best = min(best or (g, q), (g, q)); break
                k = [a[0] for a in net.adj[q] if a[0] != p]
                if not k: break
                g += math.dist(at[q], at[k[0]]); p, q = q, k[0]
        if best: seed[n] = best[1]
        else: tally['signals away from a crossing, left out'] += 1
    group = {n: n for n in set(seed.values())}
    def root(n):
        while group[n] != n: n = group[n]
        return n
    todo = list(group)
    while todo:  # grow over short legs to the other crossings of the same place
        n = todo.pop()
        for m, r, _ in net.adj[n]:
            p, q, g = n, m, math.dist(at[n], at[m])
            while g < 38 and q not in junction:
                k = [a[0] for a in net.adj[q] if a[0] != p]
                if not k: break
                g += math.dist(at[q], at[k[0]]); p, q = q, k[0]
            if g < 38 and q in junction and (r.c < 5 or q in group):
                if q not in group: group[q] = q; todo.append(q)
                a, b = root(n), root(q)
                if a != b: group[a] = b
    places = collections.defaultdict(set)
    for n in group: places[root(n)].add(n)
    signalled = set(group)
    for who, ns in sorted(places.items()):
        legs = []; inside = set(ns)
        for n in ns:
            for m, r, away in net.adj[n]:
                q, p, g = m, n, math.dist(at[n], at[m])
                while q not in junction and g < 38:
                    k = [a[0] for a in net.adj[q] if a[0] != p]
                    if not k: break
                    g += math.dist(at[q], at[k[0]]); p, q = q, k[0]
                if q in inside and q != n: continue  # from one half of the crossing to the other
                h = net.way(n, m, r)[0]; legs.append((n, r, (h + 180) % 360, not r.one or not away))
        if len(legs) < 3: tally['signals with fewer than three legs, left out'] += 1; continue
        top = min(legs, key=lambda l: (l[1].c, l[1].link, -l[1].lanes))[2]; own = zlib.crc32(str(who).encode()) % 32; cx = sum(at[n][0] for n in ns) / len(ns); cz = sum(at[n][1] for n in ns) / len(ns); tally['signal places'] += 1; done = []
        for n, r, head, comes in legs:
            if not comes or any(abs(turn(head, h)) < 25 and math.dist(at[n], at[k]) < 12 for h, k in done): continue
            done.append((head, n)); a = math.radians(head); across = 0 if abs(turn(head, top)) < 45 or abs(turn(head, top)) > 135 else 1
            wide = max([l[1].w for l in legs if 40 < abs(turn(l[2], head)) < 140] or [8]) / 2; x, z = at[n]
            fore = max((at[k][0] - x) * math.sin(a) - (at[k][1] - z) * math.cos(a) for k in ns) + wide + 2.5
            heads = max(1, min(4, r.lanes if r.one else math.ceil(r.lanes / 2))); px, pz = beside(x, z, head, fore, r.w / 2 + 1.6); put(px, pz, head, SIGNAL, 0, across | own << 1 | (heads - 1) << 6, 'signals')

    # signs mapped beside the road, where they stand: which road, and which way its drivers go. `direction` is the way the sign faces
    segs = [(at[a], at[b], r) for r in main.values() for a, b in zip(r.n, r.n[1:]) if a != b]; tree = shapely.STRtree([shapely.LineString(q[:2]) for q in segs]); standing = []; POINT = {k: i * 22.5 for i, k in enumerate('N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split())}
    def stand(n, kind, v):
        d = marks[n].get('direction', ''); d = float(d) if d.replace('.', '').isdigit() else POINT.get(d.upper()); p = at[n]; best = None
        for i in tree.query(shapely.Point(p), predicate='dwithin', distance=28):
            a, b, r = segs[i]; h = math.degrees(math.atan2(b[0] - a[0], a[1] - b[1])); l = math.dist(a, b); right = ((p[0] - a[0]) * (a[1] - b[1]) + (p[1] - a[1]) * (b[0] - a[0])) / l; off = tree.geometries[i].distance(shapely.Point(p))
            for w in ([h] if r.one else [h, h + 180]):
                if d is not None and abs(turn(w, d + 180)) > 50: continue
                if d is None and (right if w == h else -right) < 0: continue  # no direction: on the drivers' right
                if best is None or off < best[0]: best = (off, w, r, right if w == h else -right)
        if best is None: tally['roadside signs whose road is not clear, left out'] += 1; return None
        tally['roadside signs on the right of their drivers' if best[3] > 0 else 'roadside signs on their left'] += 1; return best[1] % 360

    # stop and yield signs that are mapped, each on the way that leads to the nearest crossing unless it says otherwise
    told = collections.defaultdict(list)
    for n, t in marks.items():
        kind = STOP if t.get('highway') == 'stop' or t.get('traffic_sign', '').startswith(('US:R1-1', 'stop')) else YIELD if t.get('highway') == 'give_way' or t.get('traffic_sign', '').startswith('US:R1-2') else None
        if kind is None: continue
        if n not in onroad:
            h = stand(n, kind, 0); c = near(at[n], 45)
            if h is not None:
                put(*at[n], h, kind, 0, 0, ('stop' if kind == STOP else 'yield') + ' mapped beside the road')
                if c: told[c[0][1]].append((h, kind, t.get('stop')))
            continue
        r, k = onroad[n][0]; c = near(at[n], 45); d = t.get('direction')
        if n in junction: tally['mapped on the crossing itself, taken as all-way' if t.get('stop') != 'minor' else 'mapped on the crossing, minor'] += 1; told[n].append((None, kind, t.get('stop'))); continue
        a, b = at[r.n[max(0, k - 1)]], at[r.n[min(len(r.n) - 1, k + 1)]]; h = math.degrees(math.atan2(b[0] - a[0], a[1] - b[1])) % 360
        ways = [h] if d == 'forward' or r.one else [h + 180] if d == 'backward' else [h, h + 180] if d == 'both' else []
        if not ways and c: to = at[c[0][1]]; g = math.degrees(math.atan2(to[0] - at[n][0], at[n][1] - to[1])); ways = [h if abs(turn(h, g)) < 90 else h + 180]
        for h in ways:
            px, pz = beside(*at[n], h, 0, r.w / 2 + 1.1); put(px, pz, h, kind, 0, 0, ('stop' if kind == STOP else 'yield') + ' mapped')
            if c: told[c[0][1]].append((h % 360, kind, t.get('stop')))

    # and those one would expect
    long = collections.Counter()
    for r in main.values():
        if r.name: long[r.name] += sum(math.dist(at[a], at[b]) for a, b in zip(r.n, r.n[1:]))
    def expect(n):
        """Who stops at a crossing without signals: [(road, heading, kind)]"""
        legs = [(r, (h + 180) % 360, not r.one or not away, run, dead) for m, r, away in net.adj[n] for h, run, dead, _ in [net.way(n, m, r)]]
        if any(l[0].bridge for l in legs) or any(l[0].c < 2 and not l[0].link for l in legs): return []  # motorways merge
        if any(l[0].ring for l in legs): return [(r, h, YIELD) for r, h, comes, _, _ in legs if comes and not r.ring]
        opposite = lambda i: any(j != i and abs(turn(legs[i][1], l[1])) > 148 for j, l in enumerate(legs)); rank = [l[0].c + (.5 if l[0].link else 0) for l in legs]; best = min(rank); res = []
        thru = [i for i in range(len(legs)) if opposite(i)]; side = [i for i in range(len(legs)) if i not in thru]
        if len(legs) == 3 and len(thru) < 2: side = []  # a fork, or a bend with a street off it: who gives way is anyone's guess
        if len(legs) == 3 and side:
            i = side[0]; r, h, comes, run, dead = legs[i]
            if min(abs(turn(h, l[1])) for j, l in enumerate(legs) if j != i) < 32: return []  # it merges or splits off
            if comes and not (dead and run < 130 and r.c == 5) and rank[i] >= min(rank[j] for j in thru) and (best < 5 or r.link or max(long[legs[j][0].name] for j in thru) > 900): res.append((r, h, YIELD if r.link and r.one and run < 60 else STOP))
            return res
        if len(legs) >= 4:
            low = [i for i in range(len(legs)) if rank[i] > best]
            if not low:
                if best < 5: low = list(range(len(legs)))  # two busy streets: everyone stops
                else:  # equal ones: the shorter by name gives way
                    a = [i for i in range(len(legs)) if min(abs(turn(legs[i][1], legs[0][1])), 180 - abs(turn(legs[i][1], legs[0][1]))) < 45]; b = [i for i in range(len(legs)) if i not in a]
                    size = lambda s: max([long[legs[i][0].name] for i in s] or [0]); low = a if size(a) < size(b) else b
            return [(legs[i][0], legs[i][1], STOP) for i in low if legs[i][2]]
        return res
    hit = miss = extra = 0
    for n in sorted(junction - signalled):
        want = expect(n); known = told.get(n)
        if known:  # what the rule would have said there, to see how good it is
            if all(h is not None for h, _, _ in known):
                got = [h for _, h, _ in want]
                for h, _, _ in known: ok = any(abs(turn(h, g)) < 40 for g in got); hit += ok; miss += not ok
                extra += sum(not any(abs(turn(g, h)) < 40 for h, _, _ in known) for g in got); continue
            minor = known[0][2] == 'minor'; want = want if minor else [(r, (net.way(n, m, r)[0] + 180) % 360, STOP) for m, r, away in net.adj[n] if not r.one or not away]
        if not known and near(at[n], 24)[1:] and any(q in signalled for _, q in near(at[n], 24)): continue
        for r, h, kind in want:
            wide = max([q.w for m, q, _ in net.adj[n] if 40 < abs(turn(net.way(n, m, q)[0] + 180, h)) < 140] or [6]) / 2
            px, pz = beside(*at[n], h, -(wide + 3), r.w / 2 + 1.1); put(px, pz, h, kind, 0 if known else 1, 0, ('stop' if kind == STOP else 'yield') + (' mapped' if known else ' assumed'))
    tally.update({'rule: mapped signs it finds': hit, 'rule: mapped signs it misses': miss, 'rule: signs it adds at crossings with a mapped one': extra})

    # speed limits: mapped signs where they stand, and the mapped limits of the bigger streets about every kilometre
    taken = collections.defaultdict(list)
    def limit(x, z, h, v, guess, what):
        key = (int(x // 900), int(z // 900)); same = [q for i in (-1, 0, 1) for j in (-1, 0, 1) for q in taken[key[0] + i, key[1] + j]]
        if guess and any(math.dist((x, z), q[:2]) < 900 and abs(turn(h, q[2])) < 40 and q[3] == v and abs((q[0] - x) * math.cos(math.radians(h)) + (q[1] - z) * math.sin(math.radians(h))) < 40 for q in same): return
        taken[key].append((x, z, h, v)); put(x, z, h, LIMIT, guess, v, what)
    for n, t in marks.items():
        v = t.get('maxspeed', '').replace(' mph', '')
        if not t.get('traffic_sign', '').startswith('maxspeed') or t['traffic_sign'].startswith('maxspeed:advisory') or not v.isdigit() or int(v) % 5: continue
        if n not in onroad: standing.append((n, LIMIT, int(v))); continue
        r, k = onroad[n][0]; a, b = at[r.n[max(0, k - 1)]], at[r.n[min(len(r.n) - 1, k + 1)]]; h = math.degrees(math.atan2(b[0] - a[0], a[1] - b[1]))
        if t.get('direction') == 'backward' and not r.one: h += 180
        limit(*beside(*at[n], h, 0, r.w / 2 + 1.4), h % 360, int(v), 0, 'limits mapped')
    for n, kind, v in standing:
        h = stand(n, kind, v)
        if h is not None: limit(*at[n], h, v, 0, 'limits mapped beside the road')
    for r in main.values():
        if not r.mph or r.c > 4 or r.link or r.bridge or r.ring: continue
        run = sum(math.dist(at[a], at[b]) for a, b in zip(r.n, r.n[1:]))
        if run < 150: continue
        for back in ([False] if r.one else [False, True]):
            ns = r.n[::-1] if back else r.n; g = 0
            for a, b in zip(ns, ns[1:]):
                l = math.dist(at[a], at[b])
                if g + l >= 70: u = max(0, 70 - g); h = math.degrees(math.atan2(at[b][0] - at[a][0], at[a][1] - at[b][1])); limit(*beside(*at[a], h, u, r.w / 2 + 1.4), h % 360, r.mph, 1, 'limits placed along their street'); break
                g += l

    # none stands on a road or a driveway, as streets are drawn here: step back from the crossing, or else further to the right (a signal: on past the crossing), until clear
    every = [(at[a], at[b], r) for r in roads.values() if not r.bridge for a, b in zip(r.n, r.n[1:]) if a != b]; paved = shapely.buffer(shapely.linestrings([[a, b] for a, b, _ in every]), [r.w / 2 + .5 for _, _, r in every], quad_segs=2); shapely.prepare(paved); tree = shapely.STRtree(paved)
    place = [(s[0], s[1]) for s in out]; todo = list(range(len(out)))
    for fore, right in [(0, 0), (-2, 0), (-4, 0), (-6, 0), (0, 1.5), (-3, 1.5), (0, 3), (-6, 3), (0, 5), (-6, 5), (-10, 2)]:
        spot = [beside(out[i][0], out[i][1], out[i][2], -fore / 2 if out[i][3] == SIGNAL else fore, right) for i in todo]; hit = set(tree.query(shapely.points(spot), predicate='intersects')[0].tolist())
        for k, i in enumerate(todo):
            if k not in hit: place[i] = spot[k]
        todo = [i for k, i in enumerate(todo) if k in hit]
    # a signal's first lamp hangs over a street or its edge. Past a wide or drawn-out crossing it can end up far out in the grass: come back towards its drivers until it does not
    streets = shapely.STRtree(shapely.buffer(shapely.linestrings([[a, b] for a, b, r in every if r.c < 6]), [r.w / 2 for _, _, r in every if r.c < 6], quad_segs=2))
    def over(p, far): return len(streets.query(shapely.Point(p), predicate='dwithin', distance=far)) > 0
    for i, o in enumerate(out):
        if o[3] != SIGNAL or over(beside(*place[i], o[2], 0, -ARM), 3): continue
        tally['signals with their lamp off the street'] += 1
        for fore, right in ((-2 * k, r) for k in range(1, 24) for r in (0, 1.5, 3)):
            p = beside(o[0], o[1], o[2], fore, right)
            if over(beside(*p, o[2], 0, -ARM), .5) and not len(tree.query(shapely.Point(p), predicate='intersects')): place[i] = p; tally['of those, brought back over it'] += 1; break
    lost = {i for i in todo if out[i][4]}; tally['assumed signs with no clear spot, left out'] = len(lost); tally['mapped ones still on a road, kept'] = len(todo) - len(lost)
    return [(*p, *s[2:]) for i, (p, s) in enumerate(zip(place, out)) if i not in lost], tally

def pack(signs, day):
    d = [struct.pack('<4sII', b'LBS1', int(day.replace('-', '')), len(signs))]
    for x, z, h, kind, guess, v in sorted(signs, key=lambda s: (int(s[0] // 250), int(s[1] // 250), s[3], s[0])):
        x = round(x * 4) + 262144; z = round(z * 4) + 262144; assert 0 <= x < 1 << 19 and 0 <= z < 1 << 19
        d.append(struct.pack('<II', x | (z & 8191) << 19, z >> 13 | round(h / 360 * 256) % 256 << 6 | kind << 14 | guess << 17 | v << 18))
    return b''.join(d)

if __name__ == '__main__':
    gc.disable()  # millions of small things are made and all are kept: looking for ones to drop only takes time
    t0 = time.time(); data = read(sys.argv[3:]); print('read in', round(time.time() - t0), 's'); signs, tally = make(*data)
    signs = [s for s in signs if abs(s[0]) < 65000 and abs(s[1]) < 65000]; open(sys.argv[1], 'wb').write(pack(signs, sys.argv[2])); print(len(signs), 'signs')
    for k, v in sorted(tally.items()): print(f'{v:7}  {k}')
