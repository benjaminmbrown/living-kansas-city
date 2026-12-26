"""Which street lights stand where, and of which kind (shared/lamps.json).

Lamps mapped in OpenStreetMap are always kept, and get a kind from the road or ground they stand by. Where nobody has mapped them they are
filled in by rule: along streets, only at corners, or not at all, by the place's own practice, the class of road and how built up it is.
Nothing is drawn by lot lamp by lamp: whether a street is lit, and whether its lamps are of the older kind, is settled for a street or a
stretch of about a kilometre at once, the way cities do it, and comes out the same at every bake.

The rules are the optional "lamps" of bake.json (docs/NEW_CITY.md). A city without them keeps the older, plainer lamps.
"""
import collections, json, math, os, zlib
import numpy as np, shapely
from shapely import STRtree

TYPES = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../shared/lamps.json'), encoding='utf8'))['types']
KIND = {t['id']: i for i, t in enumerate(TYPES)}
# how a road's own surface glows, kept in the two upper bits of its info: as ever, not lit along its length, neutral white, sodium
WARM, DARK, WHITE, SODIUM = 0, 1, 2, 3
CLASS = {0: 'highway', 1: 'highway', 2: 'main', 3: 'main', 4: 'collector', 5: 'local'}
USUAL = {'highway': {'type': 'highway-4000', 'every': 60}, 'main': {'type': 'avenue-4000', 'every': 45}, 'collector': {'type': 'street-4000', 'every': 50}, 'local': {'type': 'street-3000', 'every': 60}}


def chance(*key):
    """0 to 1, always the same for the same key."""
    return zlib.crc32('|'.join(map(str, key)).encode()) / 2 ** 32


def surface(kind):
    k = TYPES[kind]['kelvin']; return SODIUM if k < 2500 else WHITE if k >= 3500 else WARM


class Built:
    """How many buildings stand around a point, in a square of 600 m, or wider with r: 1400 m for 3."""
    def __init__(self, xy, cell=200):
        self.cell, self.n = cell, collections.Counter(map(tuple, np.floor(np.asarray(xy, float).reshape(-1, 2) / cell).astype(int).tolist()))
    def at(self, x, y, r=1):
        i, j = int(x // self.cell), int(y // self.cell); return sum(self.n[(i + a, j + b)] for a in range(-r, r + 1) for b in range(-r, r + 1))


def rule_at(rules, places, x, y):
    """The place's rules laid over the city's, over the usual."""
    out = {k: {**USUAL[k], **rules.get(k, {})} for k in USUAL}; pt = shapely.points(x, y)
    for i in places[0].query(pt, predicate='within') if places else []:
        p = places[1][i]
        for r in rules.get('places', []):
            if ('names' not in r or p.get('name') in r['names']) and ('state' not in r or p.get('state') == r['state']):
                for k in USUAL: out[k] = {**out[k], **r.get(k, {})}
        return out, True
    # between towns the state still says who looks after the road: that of the nearest place
    if places:
        i = places[0].query_nearest(pt, all_matches=False)
        for r in rules.get('places', []) if len(i) else []:
            if 'names' not in r and r.get('state') == places[1][i[0]].get('state'):
                for k in USUAL: out[k] = {**out[k], **r.get(k, {})}
    return out, False


def kind_of(rule, road, x, y):
    old = rule.get('old', 0)
    if old and chance('old', road, int(x // 1000), int(y // 1000)) < old: return KIND[rule.get('oldType', 'sodium-highway' if road == 'highway' else 'sodium')]
    return KIND[rule['type']]


def meetings(roads):
    """Says whether two freeways meet within 350 m of a point: the junctions large enough to be lit from tall masts."""
    H = [r for r in roads if r[1] == 0]; main = [r[0] for r in H if not r[4] and r[0].length > 5]; ramp = [r[0] for r in H if r[4]]
    if not main or not ramp: return lambda x, y: False
    a = np.array([(g.coords[-1][0] - g.coords[0][0], g.coords[-1][1] - g.coords[0][1]) for g in main]); way = np.arctan2(a[:, 1], a[:, 0]); mt, rt, ramps, memo = STRtree(main), STRtree(ramp), np.array(ramp), {}
    def at(x, y):
        k = (round(x / 40), round(y / 40))
        if k not in memo:
            p = shapely.points(x, y); w = way[mt.query(p, predicate='dwithin', distance=350)]
            turned = bool(len(w)) and float(np.abs(np.sin(w[:, None] - w[None, :])).max()) > math.sin(math.radians(40))
            memo[k] = turned and float(shapely.length(shapely.intersection(ramps[rt.query(p, predicate='dwithin', distance=350)], p.buffer(350))).sum()) > 1500
        return memo[k]
    return at


def beside(g, s, off):
    a, b = g.interpolate(max(0., s - 1)), g.interpolate(min(g.length, s + 1)); p = g.interpolate(s); d = math.hypot(b.x - a.x, b.y - a.y) or 1.
    return p.x - (b.y - a.y) / d * off, p.y + (b.x - a.x) / d * off


def place(roads, mapped, built, areas, rules, places=None):
    """roads: (line, class, width, on a bridge, is a link, name, lit); areas: (polygon, class). Gives lamps as (x, y, kind) and each road's surface."""
    R = roads; lines = [r[0] for r in R]; cls = np.array([r[1] for r in R]); use = np.flatnonzero(cls <= 5); tree = STRtree([lines[i] for i in use])
    M = np.asarray(mapped, float).reshape(-1, 2); mt = STRtree(shapely.points(M)) if len(M) else None; near = lambda x, y, d: len(mt.query(shapely.points(x, y), predicate='dwithin', distance=d)) if mt else 0
    grand = meetings(R); out = []; per = collections.Counter(); kinds = collections.defaultdict(collections.Counter)
    # ---- the ones that are mapped
    if len(M):
        a, b = tree.query_nearest(shapely.points(M), max_distance=60, all_matches=False); road = dict(zip(a.tolist(), use[b].tolist())); at = STRtree([p for p, _ in areas]) if areas else None
        alone = np.bincount(mt.query(shapely.points(M), predicate='dwithin', distance=45)[0], minlength=len(M)) <= 2
        masts = []; hw = [i for i in use if cls[i] <= 1]; ht = STRtree([lines[i] for i in hw]) if hw else None
        for i, (x, y) in enumerate(M):
            k = road.get(i); d = lines[k].distance(shapely.Point(x, y)) if k is not None else 99.
            if ht and alone[i] and d > R[k][2] / 2 + 6 if k is not None else False:
                q = [hw[j] for j in ht.query(shapely.points(x, y), predicate='dwithin', distance=110)]
                if len(q) >= 3 and grand(x, y) and d > 9 and d > R[k][2] / 2 + 8 and all(math.hypot(x - a, y - b) > 90 for a, b in masts): masts.append((x, y)); out.append((x, y, KIND['high-mast'])); continue
            if k is None or d > R[k][2] / 2 + 14:
                c = {areas[j][1] for j in at.query(shapely.points(x, y), predicate='within')} if at else set()
                out.append((x, y, KIND['area' if c & {'parking', 'commercial', 'industrial', 'campus', 'apron'} else 'post-top'])); continue
            r, _ = rule_at(rules, places, x, y); t = kind_of(r[CLASS[cls[k]]], CLASS[cls[k]], x, y); out.append((x, y, t)); per[k] += 1; kinds[k][t] += 1
    # ---- the gaps
    light = np.zeros(len(R), int); ends = collections.Counter()
    for i in use:
        if cls[i] >= 3 or not R[i][4]:
            for e in (lines[i].coords[0], lines[i].coords[-1]): ends[(round(e[0]), round(e[1]))] += 1
    masts = [(x, y) for x, y, k in out if k == KIND['high-mast']]; corners = set()
    for i in use:
        g, c, w, br, link, name, lit = R[i]; L = g.length; name = name or f'way{round(g.centroid.x / 400)},{round(g.centroid.y / 400)}'; m = g.interpolate(.5, normalized=True); road = CLASS[c]; r, town = rule_at(rules, places, m.x, m.y); r = r[road]; n = built.at(m.x, m.y, 3) if c <= 1 else built.at(m.x, m.y); t = kind_of(r, road, m.x, m.y)
        said = lit not in ('', 'no'); have = per[i] * r['every'] / max(L, 1.)
        if have >= .35 or (said and L < 30): light[i] = surface(kinds[i].most_common(1)[0][0] if kinds[i] else t); continue
        light[i] = DARK
        if lit == 'no': continue
        if c <= 1 and grand(m.x, m.y): # where two freeways meet, tall masts light everything at once
            light[i] = surface(KIND['high-mast'])
            if link and near(m.x, m.y, 200) < 3 and all((m.x - a) ** 2 + (m.y - b) ** 2 > 170 ** 2 for a, b in masts): x, y = beside(g, L / 2, w / 2 + 14); masts.append((x, y)); out.append((x, y, KIND['high-mast']))
            continue
        if L < 15: continue
        if not said:
            # somebody has mapped the lamps around here and found none on this one
            if c > 1 and near(m.x, m.y, 500) >= 25: continue
            if n < (60 if c == 5 else 25 if c > 1 else 200): # freeways keep clear of houses, so for them a wider look around
                # the country: dark, but for some of the crossings of larger roads, and for ramps
                if c in (2, 3) and town and not link:
                    e = g.coords[0]; k = (round(e[0]), round(e[1]))
                    if ends[k] > 2 and k not in corners and chance('crossing', *k) < r.get('crossings', .4) and not near(*e, 60): corners.add(k); out.append((*beside(g, min(6., L / 2), w / 2 + 2), t))
                elif c <= 1 and link and chance('ramp', round(m.x / 600), round(m.y / 600)) < r.get('ramps', .6) and not near(m.x, m.y, 80): out.append((*beside(g, L / 2, w / 2 + 3), t))
                continue
            if r.get('pattern') == 'none' or chance('street', name, round(m.x / 2000), round(m.y / 2000)) > r.get('share', 1): continue
        if r.get('pattern') == 'corners' and not said:
            for e, s in ((g.coords[0], min(4., L / 2)), (g.coords[-1], max(L - 4., L / 2))):
                k = (round(e[0]), round(e[1]))
                if ends[k] > 2 and k not in corners and not near(*e, 40): corners.add(k); out.append((*beside(g, s, w / 2 + 1.5), t))
            continue
        step = r['every'] * (1.4 if c == 5 and n < 120 else 1); at_, lit_ = 0, 0
        for j, s in enumerate(np.arange(step * (.3 + .4 * chance(name)), L, step)):
            x, y = beside(g, float(s), (w / 2 + (3 if c <= 1 else 1.5)) * (1 if c == 5 or j % 2 else -1))
            # a long road can start in town and end among fields
            at_ += 1; p = g.interpolate(float(s)); town_ = said or (built.at(p.x, p.y, 3) >= 200 if c <= 1 else built.at(p.x, p.y) >= (50 if c == 5 else 25)); lit_ += town_
            if town_ and not near(x, y, 45): out.append((x, y, t))
        if at_ and lit_ > at_ / 2: light[i] = surface(t)
    return np.array(out, float).reshape(-1, 3), light


def yards(buildings, built, mapped_near, share=.4):
    """A light on a pole at some of the farmsteads: two or more buildings close together with little else around. Which ones is a guess."""
    cells = collections.defaultdict(list)
    for x, y in buildings: cells[(int(x // 120), int(y // 120))].append((x, y))
    out = []
    for k, v in sorted(cells.items()):
        if len(v) < 2 or chance('yard', *k) >= share: continue
        (x, y), (a, b) = sorted(v)[:2]; x, y = (x + a) / 2, (y + b) / 2
        if built.at(x, y) < 12 and not mapped_near(x, y): out.append((x, y, KIND['yard']))
    return out
