"""The open tanks, basins and lagoons of water and sewage works, for web/src/live/works.ts.

    CITY=<id> python tools/bake/works.py region.osm.pbf

Reads what OpenStreetMap calls water=wastewater, a clarifier, or a settling, aeration or wastewater basin, and writes cities/<id>/static/works/index.json: { asOf, works: [[kind, x, z, x, z, ..], ..] },
metres in the scene, the kind 0 for a basin, 1 for a round tank, 2 for a lagoon. The kind is told from the shape: nearly a circle is a tank, a large one is a lagoon, unless it is a plain rectangle. Needs cargo in PATH, as osm_cut.py does.
"""
import collections, datetime, json, math, os, sys
import shapely
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)

KEYS = ['water=wastewater', 'man_made=clarifier', 'man_made=wastewater_basin', 'man_made=settling_basin', 'basin=aeration', 'basin=waste_water', 'basin=settling']
LAGOON, SMALL = 2200, 12 # square metres

def kind(g, tags):
    """What an outline is, or None if it is too small or broken to draw."""
    if not g.is_valid or g.area < SMALL: return None
    roundness = 4 * math.pi * g.area / g.length ** 2; box = shapely.minimum_rotated_rectangle(g); c = [math.dist(a, b) for a, b in zip(box.exterior.coords, box.exterior.coords[1:])]
    if tags.get('man_made') == 'clarifier' and roundness > .8 or roundness > .87 and max(c[:2]) / min(c[:2]) < 1.12 and len(g.exterior.coords) > 7 and g.area < 4000: return 1
    boxy = len(g.exterior.coords) < 7 and g.area > .97 * box.area and g.area < 6000 # concrete has square corners; earth banks are seldom so true
    return 2 if g.area > LAGOON and not boxy and tags.get('basin') != 'aeration' else 0

if __name__ == '__main__':
    from geo import fwd
    from osm_cut import cut
    city = os.environ['CITY']; root = os.path.join(HERE, '..', '..', 'cities', city); b = json.load(open(f'{root}/city.json', encoding='utf8'))['bounds']; ways = cut(sys.argv[1:], (b['south'], b['west'], b['north'], b['east']), KEYS)[1]; got, left = [], 0
    for _, at, t in ways.values():
        if len(at) < 4 or at[0] != at[-1]: left += 1; continue
        g = shapely.Polygon([(float(x), -float(n)) for x, n in (fwd(*p) for p in at)]).simplify(.15); k = kind(g, t)
        if k is None: left += 1; continue
        got.append([k] + [round(v, 1) for p in g.exterior.coords[:-1] for v in p])
    # one inside another is a part the outer one is drawn with already
    P = [shapely.Polygon(list(zip(w[1::2], w[2::2]))) for w in got]; got = [w for i, w in enumerate(got) if not any(j != i and P[j].area > P[i].area and P[j].contains(P[i].centroid) and got[j][0] != 2 for j in range(len(P)))]
    os.makedirs(f'{root}/static/works', exist_ok=True); s = json.dumps({'asOf': datetime.date.today().isoformat(), 'works': got}, separators=(',', ':')); open(f'{root}/static/works/index.json', 'w').write(s)
    print(len(got), 'drawn', dict(collections.Counter(w[0] for w in got)), left, 'left out,', len(s), 'bytes')
