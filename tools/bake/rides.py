"""A theme park in detail: its roller coasters in three dimensions, railway, water slides, other rides, fences and walls.

    CITY=<id> python tools/bake/rides.py PARK area.osm.pbf OUT.json CARDS.json [--also ID] [--heights DIR] [--surveyed YEAR] [--tiles DIR] [--look 'NAME=FRAME#TRACK#POSTS,..'] [--guess NAME=METRES,NAME=METRES]

PARK is the OpenStreetMap area of the park (w1 for a way, r2 for a relation), --also one next to it, such as its water park. OUT is for "rides" of city.json (web/src/live/rides.ts), CARDS for a city's own adapter.
Where things are, and their names, is OpenStreetMap's. How high a track is comes from a laser survey's height maps (--heights, see coasters.py); --guess names those younger than the survey, with the height
to make their hills up to. What the map does not say is told by hand: --look gives a coaster's frame (wood, truss for a lattice of steel, posts,
under for posts with the train below the track) and its colors. --tiles are the finished tiles: a ride that has a building there already is not drawn again.
Needs cargo in PATH, as osm_cut.py does.
"""
import collections, json, math, os, sys
from pathlib import Path
import numpy as np, shapely
from shapely import LineString as Line, Point, Polygon

import geo
from coasters import Survey, chains, fit, guess, mend, samples
from osm_cut import areas, cut, day
from zoo import bar

# what a ride is drawn as: kinds of web/src/live/rides.ts
SHAPES = {'big_wheel': 1, 'carousel': 2, 'chair_swing': 3, 'swing_carousel': 3, 'teacup': 4, 'drop_tower': 5, 'miniture_drop_tower': 6, 'miniature_drop_tower': 6}
FRAMES = ['posts', 'wood', 'truss', 'under']
TYPES = {'roller_coaster': 'Roller coaster', 'water_slide': 'Water slide', 'lazy_river': 'Lazy river', 'log_flume': 'Water ride', 'log_ride': 'Water ride', 'river_rafting': 'Water ride', 'train_ride': 'Railroad', 'big_wheel': 'Ferris wheel', 'carousel': 'Carousel', 'animal': 'Animals'}

def main():
    a = sys.argv[1:]; opt = {}
    for k in ('also', 'heights', 'surveyed', 'look', 'tiles', 'guess'):
        if f'--{k}' in a: i = a.index(f'--{k}'); opt[k] = a[i + 1]; del a[i:i + 2]
    pbf, out, cards = a[1:]; ids = [a[0]] + ([opt['also']] if 'also' in opt else []); pairs = lambda k: dict(q.split('=') for q in opt.get(k, '').split(',') if q)
    looks = {k: v.split('#') for k, v in pairs('look').items()}; made = {k: float(v) for k, v in pairs('guess').items()}
    one = {i: (t, shapely.make_valid(g)) for i, t, g in areas([pbf], (geo.S, geo.W, geo.N, geo.E), ['tourism=theme_park', 'leisure=water_park'])[1]}; name = one[ids[0]][0]['name']; box = shapely.total_bounds([one[i][1] for i in ids])
    nodes, ways, _ = cut([pbf], (box[1] - .001, box[0] - .001, box[3] + .001, box[2] + .001), ['roller_coaster', 'attraction', 'tourism', 'railway', 'barrier', 'highway', 'building', 'amenity', 'shop', 'leisure', 'waterway', '@'])
    loc = lambda p: np.column_stack(geo.fwd(*np.array([q[:2] for q in p], float).T)); park = shapely.union_all([geo.to_local(one[i][1]).buffer(6) for i in ids]); shapely.prepare(park)
    G = {k: loc(p) for k, (_, p, _) in ways.items() if len(p) > 1}; G = {k: g for k, g in G.items() if park.contains(Line(g).interpolate(.5, normalized=True))}; T = {k: ways[k][2] for k in G}; closed = lambda k: len(G[k]) > 3 and np.allclose(G[k][0], G[k][-1])
    newest = max(int(t['@']) for t in T.values() if t.get('@')); survey = Survey(opt['heights']) if 'heights' in opt else None; ten = lambda g: [round(float(v) * 10) for x, n in g for v in (x, -n)]
    # ---- coasters
    track = {k: ways[k] for k in G if T[k].get('roller_coaster') == 'track' and T[k].get('roller_coaster:track') != 'maintenance'}; stations = {k: Polygon(G[k]) for k in G if T[k].get('roller_coaster') == 'station' and closed(k)}
    lines = [(c, [q for i, (k, back) in enumerate(c) for q in (G[k][::-1] if back else G[k])[1 if i else 0:]]) for c in chains(track)]; old = {id(c): Line(g).length for c, g in lines}; lines = [(c, mend(g)) for c, g in lines]; coasters, about = [], {}
    for c, g in lines:
        L = Line(g); P = samples(L)
        if L.length < 60 or not stations: continue
        s = min(stations, key=lambda s: stations[s].distance(L)); n = T[s]['name']; ring = bool(np.hypot(*(g[0] - g[-1])) < 1); ends = L.length - 1; d = np.hypot(*(P[-1] - P[0]))
        roofed = shapely.contains(stations[s].buffer(1), shapely.points(P)); roofed |= np.arange(len(P)) * L.length / (len(P) - 1) > old[id(c)] + 1; others = shapely.union_all([Line(h) for o, h in lines if o is not c])
        if n in made: i = int(np.flatnonzero(roofed).mean()) if roofed.any() else 0; y = np.roll(guess(L.length, (18, 95), made[n]), i)[:len(P)]; share = 0
        elif survey: y, share = fit(P, survey, roofed, others)
        else: continue
        if ring: w = np.linspace(0, 1, 12)[:, None]; y = np.array(y); m = (y[0] + y[-1]) / 2; k = np.linspace(1, 0, 12); y[:12] += (m - y[0]) * k; y[-12:] += (m - y[-1]) * k[::-1]
        run = np.flatnonzero(shapely.contains(stations[s].buffer(1), shapely.points(P))).tolist(); coasters.append({'n': n, 'ring': int(ring), 'look': FRAMES.index(looks.get(n, ['posts'])[0]), 'paint': ['#' + q for q in looks[n][1:]] if n in looks else [], 'made': int(n in made), 'st': [run[0], run[-1]] if run else [0, 20], 'p': [round(float(v) * 10) for (x, m), h in zip(P, y) for v in (x, -m, h)]})
        about[s] = {'length': round(L.length), **({'height': round(float(max(y)), 1), 'share': round(share, 2)} if n not in made else {'made': 1}), 'edited': max(int(T[k]['@']) for k, _ in c)}; print(n, round(L.length), 'm', 'to', round(float(max(y)), 1), 'm', 'closed' if ring else f'open by {d:.0f} m', 'agrees', round(share, 2))
    # ---- the railway once round
    links = {k: ways[k] for k in G if T[k].get('railway') == 'narrow_gauge' and not T[k].get('service')}; rail = []
    if links: c = max(chains(links), key=lambda c: sum(Line(G[k]).length for k, _ in c)); rail = [[round(float(x), 1), round(-float(m), 1), 1 if T[k].get('tunnel') else 2 if T[k].get('bridge') else 0] for k, back in c for x, m in (G[k][::-1] if back else G[k])[:-1]]; q = [G[c[0][0]][-1 if c[0][1] else 0], G[c[-1][0]][0 if c[-1][1] else -1]]; print('railway', len(c), 'ways', len(rail), 'points, open by', round(float(np.hypot(*(q[0] - q[1])))), 'm')
    # ---- slides and flumes: height over the ground from the survey, always falling
    slides = []
    for k in sorted(G):
        t = T[k]; kind = {'water_slide': 0, 'log_flume': 1}.get(t.get('attraction'))
        if kind is None or closed(k): continue
        L = Line(G[k]); P = samples(L, 1.5)
        if L.length < 6: continue
        y = fit(P, survey, np.zeros(len(P), bool), None, 40, 1.4)[0] if survey else np.linspace(8, 1, len(P)); y = np.maximum(y, .6); slides.append([kind, round(float(max(y)) * 10), *[round(float(v) * 10) for (x, m), h in zip(P, y) for v in (x, -m, h)]])
    # ---- the other rides, by what the map calls them
    flat, housed = [], []; homes = None
    if 'tiles' in opt: from parkland import Houses; homes = Houses(opt['tiles'])
    for k in sorted(G):
        t = T[k]; w = t.get('attraction')
        if not closed(k) or 'building' in t and w not in SHAPES or t.get('roller_coaster') or w not in SHAPES and w != 'amusement_ride': continue
        g = Polygon(G[k]).buffer(0); r = math.sqrt(g.area / math.pi)
        if homes and sum(q.intersection(g).area for q, _ in homes.on(g)) > .25 * g.area: housed.append(t.get('name')); continue
        c = g.centroid; q = shapely.get_coordinates(g.minimum_rotated_rectangle)[:3]; e = [q[1] - q[0], q[2] - q[1]]; e = max(e, key=lambda v: math.hypot(*v)); r = math.hypot(*e) / 2 if w == 'big_wheel' else r; h = float(t['height']) if t.get('height', '').replace('.', '').isdigit() else 0; flat.append([5 if h > 30 else SHAPES.get(w, 0), round(c.x * 10), round(-c.y * 10), round(r * 10), round(h * 10), k % 9973, round(math.degrees(math.atan2(-e[1], e[0])))])
    looks, roofs = [], [] # stations that are houses in the tiles become roofs on posts, as those of parkland.py
    for s, g in stations.items():
        if not homes: break
        on = max(homes.on(g), key=lambda o: o[0].intersection(g).area, default=None)
        if on is None or on[0].geom_type != 'Polygon' or on[0].area > 1.8 * g.area or on[0].intersection(g).area < .4 * g.area: continue
        c = shapely.get_coordinates(on[0].buffer(.4, join_style='mitre').simplify(.1).exterior)[:-1]; looks.append({'ring': np.round(np.column_stack([c[:, 0], -c[:, 1]]), 1).ravel().tolist(), 'style': 8, 'open': 4.6, 'pitch': 1}); roofs.append([46, round(on[1] * 100), 0, 0, *ten(shapely.get_coordinates(on[0].minimum_rotated_rectangle.exterior)[:4])])
    bars = [[bar(T[k]), *ten(G[k])] for k in sorted(G) if bar(T[k]) is not None]
    # ---- cards
    rows, seen = [], set()
    def row(k, t, at, path):
        n = (t.get('name') or '').strip(); w = t.get('attraction'); kind = TYPES.get(w) or ('Roller coaster' if t.get('roller_coaster') == 'station' else 'Ride' if t.get('tourism') == 'attraction' or w else 'Food' if t.get('amenity') in ('restaurant', 'fast_food', 'cafe', 'bar', 'ice_cream') else 'Shop' if t.get('shop') else 'Theater' if t.get('amenity') == 'theatre' else None)
        if not n or len(n) > 60 or not kind or n in seen and kind != 'Ride' or k in ids: return
        seen.add(n); inches = t.get('minimum_height_requirement', ''); m = {'"': .0254, 'm': 1}.get(inches[-1:] or '-'); v = inches[:-1].strip(); tall = float(v) * m if m and v.replace('.', '').isdigit() else None
        rows.append({'id': k, 'name': n, 'type': kind, 'lat': round(at[1], 6), 'lon': round(at[0], 6), **({'rider': round(tall / .0254)} if tall else {}), **({} if not k.startswith('w') or int(k[1:]) not in about else {q: v for q, v in about[int(k[1:])].items() if q != 'edited'}), 'edited': day(int(t['@'])), **({'path': [[round(q[1], 6), round(q[0], 6)] for q in path]} if path else {})})
    for k in sorted(G, key=lambda k: (T[k].get('tourism') != 'attraction', k)): p = ways[k][1]; q = p[:-1] if closed(k) else p; row(f'w{k}', T[k], (sum(e[0] for e in q) / len(q), sum(e[1] for e in q) / len(q)) if closed(k) else p[len(p) // 2][:2], p)
    for k, (x, y, t) in sorted(nodes.items()):
        if park.contains(Point(*geo.fwd(x, y))): row(f'n{k}', t, (x, y), None)
    for c, g in lines: # a coaster's card lights its whole track
        L = Line(g); s = min(stations, key=lambda s: stations[s].distance(L)); r = next((r for r in rows if r['id'] == f'w{s}'), None)
        if r and L.length > 60: r['path'] = [[round(q[1], 6), round(q[0], 6)] for i, (k, back) in enumerate(c) for q in (ways[k][1][::-1] if back else ways[k][1])[1 if i else 0:]]
    J = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':')); town = os.environ.get('PARK_TOWN', ''); Path(out).parent.mkdir(parents=True, exist_ok=True); show = lambda l: ',\n'.join(map(J, l))
    Path(out).write_text('{"asOf":%s,"coasters":[%s],\n"rail":%s,\n"slides":[%s],\n"flat":[%s],\n"looks":%s,"roofs":%s,\n"bars":[%s]}\n' % (J(day(newest)), show(coasters), J(rail), show(slides), show(flat), J(looks), J(roofs), show(bars)), encoding='utf8', newline='\n')
    Path(cards).write_text('{"asOf":%s,"at":%s,"surveyed":%s,"from":"OpenStreetMap contributors (https://www.openstreetmap.org/copyright)","licence":"ODbL-1.0","places":[\n%s\n]}\n' % (J(day(newest)), J(f'{name}, {town}'), J(opt.get('surveyed')), show(rows)), encoding='utf8', newline='\n')
    print(len(rows), 'cards', collections.Counter(r['type'] for r in rows), len(coasters), 'coasters', len(roofs), 'open stations', len(slides), 'slides', len(flat), 'rides', housed, 'are buildings', collections.Counter(f[0] for f in flat), len(bars), 'fences', os.path.getsize(out) // 1024, 'KB'); print([(r['name'], r['type'], r.get('rider'), r.get('height'), r['edited']) for r in rows])

if __name__ == '__main__': main()
