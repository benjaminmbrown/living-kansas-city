"""Bake cities/kansas-city/play/gardens.json: the Overland Park Arboretum & Botanical Gardens, garden by garden and path by path.

    CITY=kansas-city python cities/kansas-city/bake/gardens.py region.osm.pbf 2026-12-20

The date is the extract's. Every line, outline and most points are OpenStreetMap's, cut out by tools/bake/osm_cut.py (needs cargo in PATH). What a place is called, its number and what is there are facts from the
city's own pages and garden map (arboretum.opkansas.gov, read 2026-12-27), told in our words. PLACES without an OpenStreetMap object stand where that map shows them, read by eye against
OpenStreetMap's paths; those say "approximate" on their cards. Opening hours and prices are left out: they change, and the card links the page that has them. OpenStreetMap names only part of the prairie loop, so its unnamed
pieces are listed here; a trail is refused if its length strays from what the city gives for it.
"""
import json, math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../tools/bake')); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from trails import join, length, thin

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../play/gardens.json')
BOX = 38.785, -94.7055, 38.8085, -94.6845
AT, SITE = 'Overland Park Arboretum & Botanical Gardens', 'https://arboretum.opkansas.gov/'
HOUSE, GARDENS, TRAILS = SITE + 'longhouse-visitor-center', SITE + 'gardens', SITE + 'hiking-trails-and-prairie'
FOOT, DOGS = 'Walkers', 'Walkers, and dogs on a leash'
# name: OpenStreetMap's name, more ways by id (a way in part: id, from, to), miles as the city gives them, surface, what to know
PATHS = {
    'International Sculpture Garden Trail': ('Sculpture Garden Trail', [], .5, 'Asphalt', FOOT, 'An easy loop past many of the sculptures.'),
    'Cottonwood Trail': ('Cottonwood Trail', [], .3, 'Mulch', DOGS, 'A gentle slope down to the creek; a bird blind stands just off its west end.'),
    'West Trail': ('West Trail', [], 1.3, 'Gravel, mulch, rock and dirt', DOGS, 'Follows the north bank of Wolf Creek.'),
    'Bluff Loop': ('Bluff Loop', [], 1.2, 'Dirt and rock', DOGS, 'Limestone bluffs. The south side is narrow and crosses rocks; the north side is easier and follows Wolf Creek.'),
    'Rocky Ridge Trail': ('Rocky Ridge', [], 1, 'Rock and dirt', DOGS, 'Uneven, with several steep parts, and two footbridges before the prairie.'),
    'Whitetail Pass': ('Whitetail Pass', [], 1.3, 'Dirt, with rock crossings', DOGS, 'Out and back through narrow woods above Wolf Creek.'),
    "Karen's Path": ("Karen's Path", [], .3, 'Dirt', DOGS, 'Flat, through a meadow and a grove of sycamores.'),
    'Prairie Loop': (None, [(157744101, (38.792237, -94.692682), (38.792457, -94.687820)), (157744098, (38.792237, -94.692682), (38.792283, -94.692736)), 887068492, (887068493, (38.79336, -94.69867), (38.79252, -94.69538)), 887068494, (887068495, (38.79377, -94.70064), (38.79401, -94.70035)), 898525823, 887068489, 1073937311, (887068488, (38.78907, -94.69061), (38.78907, -94.68839)), 1224885927], 2.5, 'Dirt, gravel and mown grass', DOGS, 'Rolling, open prairie with no shade; take water.'),
}
# number on the city's map, name, kind, what is there, page, and where: an OpenStreetMap way or node, or a place read off that map
PLACES = [
    (1, 'LongHouse Visitor Center', 'Visitor center', 'Cafe Celeste, a gift shop, a community art gallery, and rooms and terraces for hire. The building is free to enter; the gardens need a ticket', HOUSE, 'w1224891261'),
    (2, 'Kopperman Garden', 'Garden', None, GARDENS, (38.801352, -94.692941)),
    (3, 'Hilltop Terrace', 'Terrace', None, GARDENS, 'w1224891283'),
    (4, 'Great Lawn', 'Lawn', None, GARDENS, 'w1224891277'),
    (5, 'Train Garden', 'Garden', 'Model trains among small hills and a model of downtown Overland Park, with a real caboose and crossing gate', GARDENS, 'w887068525'),
    (6, 'Leatherwood Depot', 'Shelter', 'Picnic tables under a roof', GARDENS, 'w887068519'),
    (7, 'Erickson Water Garden', 'Garden', 'Plants for birds and butterflies, wildflowers and grasses around the water', GARDENS, 'w254365288'),
    (8, 'Cohen Iris Garden', 'Garden', 'More than 300 kinds of iris', GARDENS, (38.800456, -94.691340)),
    (9, "Margie's Serenity Point", 'Overlook', 'Looks out over the west side of the grounds and its woods', GARDENS, 'n13860628625'),
    (10, "Children's Hill", 'Garden', 'A path that winds up to the top', GARDENS, 'n13860636765'),
    (11, 'Medicine Wheel', 'Garden', None, GARDENS, (38.799820, -94.691237)),
    (12, 'Marder Pergola', 'Shelter', 'On the shaded walk of the Marder Woodland Garden, along a brook', GARDENS, 'n13860638772'),
    (13, 'Frog Pond', 'Pond', "In the Children's Garden", GARDENS, (38.799706, -94.692560)),
    (14, 'Council Ring', 'Gathering place', 'A ring around a fire pit', GARDENS, 'n13860635874'),
    (15, 'Nature Play', 'Play area', "In the Children's Garden", GARDENS, (38.799551, -94.692072)),
    (16, 'Family Pond', 'Pond', None, GARDENS, 'w1207176701'),
    (17, 'Dickinson Garden', 'Garden', None, GARDENS, (38.802014, -94.691624)),
    (18, "Byrd's Grove", 'Garden', "A quiet seat by Margaret's Pond", GARDENS, (38.801662, -94.691646)),
    (19, 'Lakeside Amphitheater', 'Amphitheater', None, GARDENS, 'n2601594700'),
    (20, "Margaret's Pond", 'Pond', None, GARDENS, 'w153369523'),
    (21, "Ailie's Glade", 'Garden', 'Part of the Legacy Garden', GARDENS, (38.800698, -94.690746)),
    (22, 'Stous Promenade', 'Garden', 'A paved walk among trees chosen for Kansas gardens', GARDENS, (38.801941, -94.690609)),
    (23, 'Haake Celebration Terrace', 'Terrace', 'A place to rest or gather, in the middle of the Stous Promenade', GARDENS, 'shelter'),
    (24, 'Xeriscape Garden', 'Garden', 'Plants set together by how much water they need', GARDENS, (38.801774, -94.689734)),
    (25, 'Monet Garden', 'Garden', "Soft colors after Monet's own garden", GARDENS, 'w374903478'),
    (26, 'Legacy Ritter Retreat', 'Garden', 'Part of the Legacy Garden', GARDENS, (38.801022, -94.690029)),
    (27, 'Legacy Garden', 'Garden', 'Plants that Kansas homesteads may have had, and four time capsules, opened every 25 years', GARDENS, (38.801164, -94.689788)),
    (28, 'Bird Watch', 'Bird blind', None, TRAILS, 'n1711716989'),
    (29, 'Environmental Education Center', 'Building', 'Restrooms and drinking water', GARDENS, 'w153997506'),
    (30, 'East Pavilion', 'Shelter', None, GARDENS, 'w984469579'),
    (31, 'East Kiosk Entrance', 'Entrance', 'The way in to the trails and prairie with a dog on a leash', TRAILS, 'w984469580'),
    (None, 'Upper Great Lawn', 'Lawn', None, GARDENS, 'w1224891278'),
    (None, 'Restrooms by the Train Garden', 'Restrooms', 'Drinking water outside', GARDENS, 'w887068522'),
    (None, 'Prickly Pear Cactus Glade', 'Natural area', None, TRAILS, 'inside 947042923'),
    (None, 'Sycamore Grove', 'Natural area', "On Karen's Path", TRAILS, 'inside 1224885932'),
]

def main():
    from osm_cut import cut
    nodes, ways, _ = cut(sys.argv[1:2], BOX, ['highway', 'building', 'natural', 'leisure', 'landuse', 'tourism', 'amenity']); day = sys.argv[2]; W = {k: [(b, a) for a, b in p] for k, (_, p, _) in ways.items()}; T = {k: t for k, (_, _, t) in ways.items()}
    slug = lambda s: '-'.join(''.join(c if c.isalnum() else ' ' for c in s.lower().replace("'", '')).split()); r5 = lambda p: [[round(a, 6), round(b, 6)] for a, b in p] # to the decimetre: the walks are narrow, and the line has to lie on them
    far = lambda a, b: math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 86600); mid = lambda p: tuple(sum(c) / len(c) for c in zip(*(p[:-1] if p[0] == p[-1] else p)))
    def piece(q):
        if isinstance(q, int): return W[q]
        p = W[q[0]]; i, j = sorted(min(range(len(p)), key=lambda k: far(p[k], e)) for e in q[1:]); rest = [r for r in (p[:i + 1], p[j:]) if len(r) > 1]; left.extend(r for r in rest if length(r) > 15); return p[i:j + 1]
    left = [] # what is over of a way that is only partly in a trail
    trails, used = [], set() # a trail made of pieces has to come out as one line
    def add(name, lines, **more):
        lines = join(lines); trails.append({'id': 'arboretum-' + slug(name), 'name': name, 'system': AT, 'shared': True, 'kind': 'Walking trail', 'url': TRAILS, 'metres': round(sum(map(length, lines))), **{k: v for k, v in more.items() if v is not None}, 'paths': [r5(thin(p, .25)) for p in sorted(lines, key=length, reverse=True)]}); print(f'{name}: {trails[-1]["metres"] / 1609.344:.2f} mi,', len(lines), 'lines', more.get('stated') or '')
    for name, (osm, more, city, surface, who, note) in PATHS.items():
        ids = [k for k, t in T.items() if osm and t.get('name') == osm and 'highway' in t]; used |= set(ids) | {q if isinstance(q, int) else q[0] for q in more}; L = [W[k] for k in ids] + [piece(q) for q in more]; miles = sum(map(length, L)) / 1609.344
        if not city * .65 < miles < city * 1.35: sys.exit(f'{name}: {miles:.2f} miles on the map and {city} by the city')
        if len(more) and len(join(L)) > 1: sys.exit(f'{name}: its pieces do not meet: ' + str([(p[0], p[-1]) for p in join(L)]))
        add(name, L, who=who, surface=surface, note=note, stated=f'{city} miles' if abs(miles - city) > .1 else None)
    rest = {k: mid(W[k]) for k, t in T.items() if t.get('highway') in ('footway', 'path') and 'name' not in t and t.get('footway') != 'sidewalk' and k not in used}; pick = lambda s, w, n, e: [W[k] for k, (a, b) in rest.items() if s < a < n and w < b < e]
    wood = pick(38.7985, -94.6911, 38.8008, -94.6896); add('Marder woodland walks', wood, who=FOOT, surface='Mostly unpaved', note='Shaded paths along a brook.')
    walks = [p for p in pick(38.7988, -94.6950, 38.8032, -94.6868) if p not in wood]; add('Garden walks', walks, who=FOOT, surface='Mostly paved', note='The paths between the gardens. You need a ticket.', url=GARDENS)
    add('Prairie and creek paths', pick(38.7880, -94.7050, 38.7970, -94.6860) + left, who=DOGS, surface='Unpaved', note='Paths without names that join the trails to the prairie.')
    places = []
    def put(name, kind, about, url, at, **more): places.append({'id': more.pop('id', slug(name)), 'name': name, 'type': kind, **({'about': about} if about else {}), 'url': url, 'lat': round(at[0], 6), 'lon': round(at[1], 6), **more})
    for number, name, kind, about, url, where in PLACES:
        more = {'mark': str(number)} if number else {}
        if where == 'shelter': (at,) = [(la, lo) for lo, la, t in nodes.values() if t.get('amenity') == 'shelter' and far((la, lo), (38.80238, -94.69060)) < 40]
        elif not isinstance(where, str): at = where; more['approximate'] = True
        elif where[0] == 'n': lo, la, _ = nodes[int(where[1:])]; at = la, lo
        elif where[0] == 'w': p = W[int(where[1:])]; at = mid(p); more['path'] = r5(p)
        else: at = mid(W[int(where.split()[1])]); more['approximate'] = True
        put(name, kind, about, url, at, **more)
    for k, (lo, la, t) in sorted(nodes.items()):
        if t.get('tourism') != 'artwork' or not 38.7985 < la < 38.8032: continue
        name, _, by = t.get('name', '').partition(' by '); put(name or 'Sculpture', 'Sculpture', f'By {by}' if by else None if name else 'OpenStreetMap does not name it', GARDENS, (la, lo), id=f'n{k}')
    head = json.dumps({'asOf': '2026-12-27', 'from': f'OpenStreetMap contributors (https://www.openstreetmap.org/copyright), extract of {day}', 'licence': 'ODbL-1.0'}); row = lambda r: json.dumps(r, ensure_ascii=False, separators=(',', ':'))
    with open(OUT, 'w', encoding='utf8', newline='\n') as f: f.write(head[:-1] + ',"trails":[\n' + ',\n'.join(map(row, trails)) + '\n],"places":[\n' + ',\n'.join(map(row, places)) + '\n]}\n')
    print(len(places), 'places,', os.path.getsize(OUT), 'bytes')

if __name__ == '__main__': main()
