"""OSM PBF -> pickled layers in local metres for the city. Several times faster where Rust is installed (osm_cut.py); pyosmium reads it otherwise."""
import gc, shutil, sys, pickle, shapely, numpy as np, time
sys.path.insert(0, __file__.rsplit('/', 1)[0])
from geo import *
pbf, out = sys.argv[1], sys.argv[2]
PAD = 0.015
L = {k: [] for k in ('road', 'rail', 'area', 'water', 'waterway', 'pier', 'tree', 'lamp', 'place', 'poi', 'runway', 'barrier', 'named_building', 'osm_building', 'part')}
ROAD = {'motorway':0,'motorway_link':0,'trunk':1,'trunk_link':1,'primary':2,'primary_link':2,'secondary':3,'secondary_link':3,'tertiary':4,'tertiary_link':4,
        'residential':5,'unclassified':5,'living_street':5,'service':6,'pedestrian':7,'footway':8,'cycleway':8,'path':8,'steps':8,'busway':4,'track':9}
AREA = {('leisure','park'):'park',('leisure','garden'):'park',('leisure','golf_course'):'golf',('leisure','pitch'):'pitch',('leisure','track'):'track',('leisure','playground'):'playground',
 ('leisure','nature_reserve'):'reserve',('leisure','dog_park'):'park',('leisure','swimming_pool'):'pool',('leisure','marina'):None,('leisure','stadium'):'campus',
 ('landuse','grass'):'grass',('landuse','recreation_ground'):'park',('landuse','village_green'):'park',('landuse','meadow'):'grass',('landuse','forest'):'wood',('landuse','cemetery'):'cemetery',
 ('landuse','residential'):'residential',('landuse','commercial'):'commercial',('landuse','retail'):'commercial',('landuse','industrial'):'industrial',('landuse','railway'):'railyard',('landuse','construction'):'construction',('landuse','brownfield'):'construction',
 ('landuse','farmland'):'grass',('landuse','pasture'):'grass',('landuse','orchard'):'wood',('landuse','peat_cutting'):'wetland',('landuse','quarry'):'rock',('landuse','religious'):'campus',('landuse','education'):'campus',
 ('natural','wood'):'wood',('natural','scrub'):'scrub',('natural','grassland'):'grass',('natural','heath'):'scrub',('natural','moor'):'scrub',('natural','fell'):'scrub',('natural','wetland'):'wetland',('natural','mud'):'wetland',('natural','beach'):'beach',('natural','sand'):'beach',('natural','bare_rock'):'rock',('natural','scree'):'rock',('natural','shingle'):'beach',
 ('amenity','parking'):'parking',('amenity','university'):'campus',('amenity','college'):'campus',('amenity','school'):'campus',('amenity','hospital'):'campus',('amenity','grave_yard'):'cemetery',
 ('aeroway','aerodrome'):'aerodrome',('aeroway','apron'):'apron',('place','square'):'plaza',('highway','pedestrian'):'plaza',('highway','footway'):'plaza',('area:highway','*'):None}
POI = {'tourism':{'museum','attraction','gallery','viewpoint','hotel','artwork','zoo','aquarium','theme_park'},'amenity':{'theatre','library','university','college','hospital','place_of_worship','townhall','courthouse','concert_hall','arts_centre','cinema','marketplace','ferry_terminal','bus_station','school','fire_station','police','fountain','music_venue','stadium'},
 'leisure':{'stadium','park','marina','nature_reserve','garden','golf_course','sports_centre'},'historic':{'monument','memorial','castle','fort','ship','building','battlefield','abbey','ruins','tower'},'railway':{'station'},'man_made':{'lighthouse','bridge','tower','obelisk','windmill'},'aeroway':{'terminal','aerodrome'},'office':{'government'},'natural':{'peak','bay','cape','beach'}}
def inb(lon, lat): return W - PAD < lon < E + PAD and S - PAD < lat < N + PAD
LINES = ['highway', 'railway', 'waterway', 'aeroway', 'man_made=breakwater', 'barrier=city_wall', 'barrier=wall']
AREAS = [*(f'{k}={v}' for (k, v), c in AREA.items() if c), *(f'{k}={v}' for k, vs in POI.items() for v in sorted(vs)), 'natural=water', 'waterway=riverbank', 'waterway=dock',
         'landuse=reservoir', 'landuse=basin', 'man_made=breakwater', 'man_made=quay', 'man_made=pier', 'man_made=groyne', 'building', 'building:part']
def with_rust():
    """Everything the layers are made of: (kind, id, tags, shape in lon and lat, the same in local metres if that is done). Kinds are n for a point, w for a line, a for an area; the id of an area is pyosmium's."""
    from osm_cut import cut, outlines
    gc.disable()  # millions of small lists that all stay
    nodes, ways, rels = cut([pbf], (S - PAD, W - PAD, N + PAD, E + PAD), ['natural=tree', 'place', *LINES, *AREAS, *('r/' + k for k in AREAS), '+'])
    for i, (lon, lat, t) in nodes.items(): yield 'n', i, t, (lon, lat), None
    def both(kind, q):  # all at once is many times faster than one by one
        g = np.array([x[2] for x in q], object); return ((kind, i, t, a, b) for (i, t, a), b in zip(q, to_local(g) if len(q) else g))
    lines = []
    for i, (_, p, t) in ways.items():
        if not any(k in t for k in ('highway', 'railway', 'waterway', 'aeroway', 'man_made', 'barrier')): continue
        p = [q for k, q in enumerate(p) if not k or q != p[k - 1]]
        if len(p) > 1: lines.append((i, t, shapely.LineString(p)))
    yield from both('w', lines)
    yield from both('a', [(int(i[1:]) * 2 + (i[0] == 'r'), t, g if g.geom_type == 'MultiPolygon' else shapely.MultiPolygon([g])) for i, t, g in outlines(ways, rels, AREAS)])
def with_pyosmium():
    import osmium
    fab = osmium.geom.WKBFactory(); n = 0; first = {k.partition('=')[0] for k in AREAS}
    for o in osmium.FileProcessor(pbf).with_locations().with_areas():
        n += 1
        if n % 5000000 == 0: print(n, round(time.time() - t0), {k: len(v) for k, v in L.items()}, flush=True)
        if not o.tags: continue
        try:
            if o.is_node(): yield 'n', o.id, o.tags, (o.location.lon, o.location.lat), None
            elif o.is_way():
                if any(o.tags.get(k) for k in ('highway', 'railway', 'waterway', 'aeroway', 'man_made', 'barrier')): yield 'w', o.id, o.tags, shapely.from_wkb(fab.create_linestring(o)), None
            elif o.is_area() and any(k in o.tags for k in first): yield 'a', o.id, o.tags, shapely.from_wkb(fab.create_multipolygon(o)), None
        except (RuntimeError, osmium.InvalidLocationError): continue  # a broken outline
t0 = time.time()
for kind, oid, t, g, local in (with_rust if shutil.which('cargo') and '--pyosmium' not in sys.argv else with_pyosmium)():
    if kind == 'n':
        if not inb(*g): continue
        x, y = fwd(*g); x, y = float(x), float(y)
        if t.get('natural') == 'tree': L['tree'].append((x, y, t.get('leaf_type', ''), t.get('height', '')))
        if t.get('highway') == 'street_lamp': L['lamp'].append((x, y))
        if 'place' in t and 'name' in t: L['place'].append((x, y, t['place'], t['name'], t.get('population', '')))
        if 'name' in t:
            for k, vs in POI.items():
                if t.get(k) in vs: L['poi'].append((x, y, k, t[k], t['name'], t.get('wikidata', ''), 0.0, 'n%d' % oid)); break
        if t.get('man_made') == 'lighthouse' and 'name' not in t: L['poi'].append((x, y, 'man_made', 'lighthouse', 'Lighthouse', '', 0.0, 'n%d' % oid))
        continue
    if kind == 'w':
        hw, rw, ww = t.get('highway'), t.get('railway'), t.get('waterway')
        ae, mm = t.get('aeroway'), t.get('man_made')
        if not (hw or rw or ww or ae or mm == 'breakwater' or t.get('barrier') in ('city_wall', 'wall')): continue
        if g.is_closed and t.get('area') == 'yes': continue
        c = shapely.get_coordinates(g)
        if not (inb(*c[0]) or inb(*c[-1])): continue
        g = to_local(g) if local is None else local
        br = t.get('bridge') not in (None, 'no'); tn = t.get('tunnel') not in (None, 'no') ; ly = t.get('layer', '0')
        if hw in ROAD:
            L['road'].append((g, ROAD[hw], hw.endswith('_link'), br, tn, ly, t.get('name', ''), t.get('lanes', ''), t.get('oneway', ''), t.get('service', ''), t.get('ref', ''), t.get('sidewalk', ''), hw, t.get('maxspeed', ''), t.get('lit', '')))
        elif rw in ('rail', 'subway', 'light_rail', 'tram', 'narrow_gauge'):
            L['rail'].append((g, rw, br, tn, ly, t.get('name', ''), t.get('service', ''), t.get('usage', '')))
        elif ww in ('river', 'stream', 'canal'): L['waterway'].append((g, ww, t.get('name', ''), tn))
        elif ae in ('runway', 'taxiway'): L['runway'].append((g, ae, t.get('ref', ''), t.get('width', '')))
        elif t.get('barrier') or mm: L['barrier'].append((g, t.get('barrier') or mm))
        continue
    if kind == 'a':
        nat, mm, lu, b = t.get('natural'), t.get('man_made'), t.get('landuse'), t.get('building')
        want = nat == 'water' or t.get('waterway') in ('riverbank', 'dock') or lu in ('reservoir', 'basin') or mm in ('pier', 'breakwater', 'quay', 'groyne') or bool(b) or 'building:part' in t
        cls = None
        for (k, v), c in AREA.items():
            if t.get(k) == v: cls = c; break
        if t.get('highway') in ('pedestrian', 'footway') and t.get('area') != 'yes' and oid % 2 == 0: cls = None if cls == 'plaza' else cls
        poi = None
        if 'name' in t:
            for k, vs in POI.items():
                if t.get(k) in vs: poi = (k, t[k]); break
        if not (want or cls or poi): continue
        c = g.bounds
        if c[2] < W - PAD or c[0] > E + PAD or c[3] < S - PAD or c[1] > N + PAD: continue
        g = to_local(g) if local is None else local
        if not g.is_valid: g = g.buffer(0)
        if g.is_empty: continue
        if nat == 'water' or t.get('waterway') in ('riverbank', 'dock') or lu in ('reservoir', 'basin'):
            if t.get('intermittent') != 'yes': L['water'].append((g, t.get('water', ''), t.get('name', ''), t.get('salt', ''), t.get('tidal', '')))
        elif mm in ('pier', 'breakwater', 'quay', 'groyne'): L['pier'].append((g, mm, t.get('floating', '')))
        elif cls: L['area'].append((g, cls, t.get('name', ''), t.get('sport', '')))
        if 'building:part' in t: L['part'].append((g, {k: v for k, v in (t.items() if isinstance(t, dict) else t)}))
        elif b:
            nm = t.get('name', '')
            ht = t.get('height', '')
            lv = t.get('building:levels', '')
            rs = t.get('roof:shape', '')
            if nm: L['named_building'].append((g, nm, b, ht, t.get('wikidata', '')))
            L['osm_building'].append((g, b, nm, ht, lv, rs))
        if poi:
            r = g.representative_point(); L['poi'].append((r.x, r.y, poi[0], poi[1], t['name'], t.get('wikidata', ''), g.area, 'a%d' % oid))
print({k: len(v) for k, v in L.items()}, round(time.time() - t0), flush=True)
pickle.dump(L, open(out, 'wb'), protocol=5)
