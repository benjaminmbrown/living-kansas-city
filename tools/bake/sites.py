"""Building sites from OpenStreetMap extracts, and where made-up machines and crews can stand on them.
  CITY=<city> python tools/bake/sites.py OUTLINES.json SPOTS.json area.osm.pbf [another.osm.pbf ...] [--trees DIR] [--more MORE.json]
OUTLINES.json is for the "outlines" of city.json (a card for each site), SPOTS.json for its "sites" (web/src/live/sites.ts). TREES is a folder of
trees as cities/kansas-city/bake/trees.py writes them, so that nothing stands under one. MORE lists sites that are not on the map yet, each with an id of x and a number, a name,
a kind, a ring of [lat, lon], the rows of its card and the pages they come from; tools/bake/cleared.py takes the trees off those. Run it again after a new extract.
Only the sites are real: ground drawn as landuse=construction. Nobody marks a site as finished for sure, so one is left out when nobody has touched it on the
map for 18 months, or when buildings already cover a quarter of it. What stands on a site is made up. However large the site, there are one to three places of
work with a handful of machines each. They keep clear of buildings, streets, tracks, water and trees."""
import datetime, json, math, os, random, sys
from pathlib import Path
import numpy as np, shapely
from shapely.geometry import LineString, Point

import geo
from osm_cut import areas, cut, day

ROOT = Path(__file__).resolve().parents[2]
MONTHS, BUILT, LEAST = 18, 0.25, 3000            # months untouched, share under buildings, square metres
DIGGER, DOZER, LOADER, HAULER, PICKUP, PILE, CREW, OFFICE, FRAME, TOILET = range(10); MIXER, CRANE, GRADER = 33, 34, 35
ROOM = {DIGGER: 10, PICKUP: 3.5, PILE: 6, CREW: 1.5, OFFICE: 6.5, FRAME: 10, TOILET: 1.5, MIXER: 5.5, CRANE: 7}   # metres clear around the middle of each
WIDE = {'motorway': 13, 'trunk': 13, 'primary': 11, 'secondary': 10, 'tertiary': 8, 'residential': 6, 'unclassified': 6, 'service': 4, 'living_street': 5, 'construction': 6}
WHAT = {'residential': 'Homes', 'apartments': 'Apartments', 'industrial': 'Industrial buildings', 'commercial': 'Commercial buildings', 'retail': 'Stores', 'park': 'A park', 'school': 'A school'}


def size(m2):
    a = m2 / 4046.86
    return 'Under an acre' if a < 1 else f'About {round(a):,} acre{"" if round(a) == 1 else "s"}'


def said(t):
    d = datetime.datetime.fromtimestamp(t, datetime.timezone.utc)
    return f'{d:%B} {d.day}, {d.year}'


def pack(line, step):
    """[lat, lon, then steps] in hundred-thousandths of a degree, as districts.ts reads it."""
    p = [(round(y * 1e5), round(x * 1e5)) for y, x in LineString(line).simplify(step / 111017).coords]; out = [*p[0]]
    for a, b in zip(p, p[1:]): out += [b[0] - a[0], b[1] - a[1]]
    return out


class Free:
    """The ground of a site on which something can stand."""
    def __init__(self, g, rng):
        self.g, self.rng = g, rng; shapely.prepare(self.g); self.edge = g.boundary; shapely.prepare(self.edge); self.taken = []; self.box = g.bounds
    def ok(self, x, n, room):
        if any(math.hypot(x - a, n - b) < room + r for a, b, r in self.taken): return False
        p = Point(x, n); return self.g.contains(p) and not shapely.dwithin(self.edge, p, room)
    def spot(self, room, mid, far, tries=60):
        """Somewhere within `far` of `mid`, the nearest of a few that fit."""
        for _ in range(tries):
            a, d = self.rng.random() * math.tau, far * math.sqrt(self.rng.random()); x, n = mid[0] + math.sin(a) * d, mid[1] + math.cos(a) * d
            if self.ok(x, n, room): self.taken.append((x, n, room)); return x, n, self.rng.random() * 360
    def run(self, mid, far, lo=22, hi=55, tries=80):
        """A straight way to drive up and down: its middle, heading and length."""
        for _ in range(tries):
            a, d = self.rng.random() * math.tau, far * math.sqrt(self.rng.random()); x, n = mid[0] + math.sin(a) * d, mid[1] + math.cos(a) * d; L = self.rng.uniform(lo, hi); h = self.rng.random() * 360; r = math.radians(h); u = (math.sin(r), math.cos(r))
            steps = [(x + u[0] * k, n + u[1] * k) for k in np.arange(-L / 2, L / 2 + 0.1, 5)]
            if all(self.ok(*s, 4) for s in steps): self.taken += [(*s, 4) for s in steps]; return x, n, h, L


def work(free, kind, streets, area, rng, want=None):
    """[what, x, north, heading, length] of everything on one site."""
    out = []; x0, n0, x1, n1 = free.box
    def put(k, p, L=0):
        if p: out.append([k, p[0], p[1], p[2], p[3] if len(p) > 3 else L])
        return p
    want = want or (1 if area < 15000 else 2 if area < 120000 else 3); mids = []
    for _ in range(4000 if want > 3 else 400):
        if len(mids) == want: break
        x, n = rng.uniform(x0, x1), rng.uniform(n0, n1)
        if free.ok(x, n, 13) and all(math.hypot(x - a, n - b) > (75 if want > 3 else 90) for a, b in mids): mids.append((x, n))
    if kind == 'residential':            # houses going up beside the streets that are already there
        n = 0
        for _ in range(120):
            if n == 4 or not streets: break
            s = rng.choice(streets); d = rng.random() * s.length; p, q = s.interpolate(d), s.interpolate(min(s.length, d + 2)); L = math.hypot(q.x - p.x, q.y - p.y)
            if L < 1: continue
            u = ((q.x - p.x) / L, (q.y - p.y) / L); side = rng.choice((-1, 1)); x, y = p.x - u[1] * side * 19, p.y + u[0] * side * 19
            if free.ok(x, y, ROOM[FRAME]): free.taken.append((x, y, ROOM[FRAME])); put(FRAME, (x, y, math.degrees(math.atan2(p.x - x, p.y - y)) % 360)); n += 1; put(CREW, free.spot(1.5, (x, y), 18)); put(PICKUP, free.spot(3.5, (x, y), 24))
    for j, m in enumerate(mids):
        dig = put(DIGGER, free.spot(ROOM[DIGGER], m, 12))
        if dig: put(PILE, free.spot(ROOM[PILE], dig, 24))
        put(rng.choice((DOZER, LOADER)) if j else DOZER, free.run(m, 60))
        if area > 15000: put(HAULER, free.run(m, 90, 40, 110))
        if area > 40000: put(LOADER, free.run(m, 90))
        for _ in range(rng.randint(2, 4)): put(CREW, free.spot(ROOM[CREW], m, 30))
        for _ in range(rng.randint(1, 3)): put(PICKUP, free.spot(ROOM[PICKUP], m, 45))
        if j == 0:
            put(TOILET, free.spot(ROOM[TOILET], m, 45))
            if area > 10000: put(OFFICE, free.spot(ROOM[OFFICE], m, 60))
    for j, m in enumerate(mids):                                               # last, so that all else stays where it was
        if j == 0 or area > 120000: put(MIXER, free.spot(ROOM[MIXER], m, 45))
        if area > 25000 and j == len(mids) - 1: put(GRADER, free.run(m, 110, 35, 90))
        if j == 0 and kind != 'residential' and area > 12000 or j % 4 == 2 and area > 120000: put(CRANE, free.spot(ROOM[CRANE], m, 60))
    return out


def shade(trees, g):
    """The ground under the trees near a site, from the squares they were found in."""
    if not trees: return []
    x0, n0, x1, n1 = g.buffer(6).bounds; out = []
    for tx in range(math.floor(x0 / geo.TILE), math.floor(x1 / geo.TILE) + 1):
        for ty in range(math.floor(n0 / geo.TILE), math.floor(n1 / geo.TILE) + 1):
            f = trees / f'{tx}_{ty}.npy'
            if not f.exists(): continue
            a = np.load(f).astype(float) / 10; a[:, 0] += tx * geo.TILE; a[:, 1] += ty * geo.TILE; a = a[(a[:, 0] > x0) & (a[:, 0] < x1) & (a[:, 1] > n0) & (a[:, 1] < n1)]; out += list(shapely.buffer(shapely.points(a[:, :2]), np.maximum(a[:, 3], 2.5), quad_segs=2))
    return out


def main():
    args = sys.argv[1:]; trees = None; more = []
    if '--more' in args: i = args.index('--more'); more = json.loads(Path(args[i + 1]).read_text(encoding='utf-8')); del args[i:i + 2]
    if '--trees' in args: i = args.index('--trees'); trees = Path(args[i + 1]); del args[i:i + 2]
    outlines, spots, *files = args; box = (geo.S, geo.W, geo.N, geo.E); _, shapes = areas(files, box, ['landuse=construction', 'building', 'natural=water', 'water', 'landuse=reservoir', 'admin_level=8', 'admin_level=4'], edited=True)
    _, ways, _ = cut(files, box, ['highway', 'railway=rail', 'waterway=stream', 'waterway=river', '@']); newest = max(int(t['@']) for _, _, t in ways.values() if t.get('@')); old = newest - MONTHS * 30.44 * 86400
    local = lambda g: shapely.make_valid(geo.to_local(g)); here = [s for s in shapes if s[1].get('landuse') == 'construction' and not s[1].get('building')]; here += [(m['id'], {'construction': m['kind'], 'name': m['name'], 'more': m}, shapely.Polygon([(b, a) for a, b in m['ring']])) for m in more]; found = [(i, t, local(g)) for i, t, g in here]
    around = shapely.union_all([shapely.box(a - 0.001, b - 0.001, c + 0.001, d + 0.001) for a, b, c, d in (g.bounds for _, _, g in here)]); shapely.prepare(around)  # the rest of the city is no concern
    other = [g for _, t, g in shapes if t.get('building') or t.get('natural') == 'water' or t.get('water') or t.get('landuse') == 'reservoir']; sg = [local(g) for g, k in zip(other, shapely.intersects(around, np.array(other))) if k]
    roads = []
    for _, line, t in ways.values():
        k = t.get('highway'); w = 7 if t.get('railway') or t.get('waterway') else WIDE.get((k or '').removesuffix('_link'), 2 if k else 0)
        if w and len(line) > 1 and t.get('tunnel') != 'yes' and around.intersects(LineString([q[:2] for q in line])): x, n = geo.fwd(*np.array([q[:2] for q in line], dtype=float).T); roads.append((LineString(np.column_stack([x, n])), w + 3, k))
    rg = [r[0] for r in roads]; st, rt = shapely.STRtree(sg), shapely.STRtree(rg)
    adm = lambda k: [(t['name'], geo.to_local(g)) for _, t, g in shapes if t.get('admin_level') == k and t.get('name') and t.get('boundary') == 'administrative']; towns, states = adm('8'), adm('4')
    cards, rows, left, what = [], [], {'untouched for long': 0, 'mostly built': 0, 'small': 0}, {}
    for i, t, g in sorted(found, key=lambda s: s[2].area):
        own = t.get('more')
        if not own and int(t.get('@', 0)) < old: left['untouched for long'] += 1; continue
        if g.area < LEAST: left['small'] += 1; continue
        near = [sg[k] for k in st.query(g, 'dwithin', 8)]; built = shapely.union_all([q for q in near if q.geom_type.endswith('Polygon')]).intersection(g).area / g.area if near else 0
        if built > BUILT: left['mostly built'] += 1; continue
        lines = [roads[k] for k in rt.query(g, 'dwithin', 20)]; clear = g.buffer(-4).difference(shapely.union_all([q.buffer(5) for q in near] + [q.buffer(w) for q, w, _ in lines] + ([] if own else shade(trees, g))))
        rng = random.Random(i); streets = [q for l, _, k in lines if k in ('residential', 'living_street', 'unclassified', 'construction') for q in getattr(l.intersection(g), 'geoms', [l.intersection(g)]) if q.geom_type == 'LineString' and q.length > 30]
        kind = t.get('construction') or ''; stuff = work(Free(clear, rng), kind, streets, g.area, rng, own and own.get('groups')) if clear.area > 400 else []; mid = g.representative_point(); name = t.get('name')
        if stuff: rows.append([round(mid.x), round(-mid.y), int(i[1:]) % 9973, [round(v) for k, x, n, h, L in stuff for v in (k, (x - mid.x) * 10, (mid.y - n) * 10, h, L * 10)]])
        for q in stuff: what[q[0]] = what.get(q[0], 0) + 1
        town = next((m for m, q in towns if q.contains(mid)), None); state = next((m for m, q in states if q.contains(mid)), None)
        info = [['City', ', '.join(x for x in (town or ('Outside city limits' if state else None), state) if x)], *([] if own else [['To be built', WHAT.get(kind, 'Not recorded on the map')]]), ['Size', size(g.area)], *(own['rows'] if own else [['Site last edited on the map', said(int(t['@']))]]), ['Crews and machines', 'Simulated: nobody reports what is on the site' if stuff else None]]
        polys = [p for p in getattr(g, 'geoms', [g]) if p.geom_type == 'Polygon']; ll = lambda r: [geo.inv(x, n)[::-1] for x, n in r.coords]
        cards.append({'id': f'site-{i}', 'name': name or 'Building site', 'sub': 'building site', **({} if name else {'unnamed': True}), 'rows': [r for r in info if r[1]], 'rings': [pack(ll(r), 1.5) for q in polys for r in (q.exterior, *q.interiors) if len(r.coords) > 3]})
    top = '"asOf":' + json.dumps(day(newest)); put = lambda f, k, l: (Path(f).parent.mkdir(parents=True, exist_ok=True), Path(f).write_text('{' + top + f',"{k}":[' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in l) + ']}\n', encoding='utf-8', newline='\n'))
    put(outlines, 'districts', cards); put(spots, 'sites', rows)
    print(len(cards), 'sites of', len(found), '; left out', left, ';', len(rows), 'with work on them;', {dict(enumerate('digger dozer loader hauler pickup pile crew office frame toilet'.split())).get(k, {MIXER: 'mixer', CRANE: 'crane', GRADER: 'grader'}.get(k)): n for k, n in sorted(what.items())}, ';', os.path.getsize(outlines) // 1024, '+', os.path.getsize(spots) // 1024, 'KB')


if __name__ == '__main__': main()
