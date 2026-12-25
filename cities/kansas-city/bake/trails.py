"""Bake cities/kansas-city/play/trails.json: mountain bike trails as lines, with their ratings and rules, and the shared and bridle trails of parks we map in detail.

    python3 cities/kansas-city/bake/trails.py ways.json 2026-12-20

ways.json is what ways.py pulls out of the OpenStreetMap extracts, and the date is the extracts'. The lines and names are OpenStreetMap's.
SYSTEMS holds the trail systems on Urban Trail Co's list (https://urbantrailco.com/the-trails, read 2026-12-24) that fall on this map; three do
not: Landahl Park, Smithville Lake and Excelsior Springs. Ratings, one-way directions and who may ride were read by hand from the maps the
club and the parks publish, and nothing was traced from those maps. A trail they do not rate keeps OpenStreetMap's IMBA rating, and one with
neither carries no rating, only OpenStreetMap's singletrail scale if it has that. Where a map rates parts of one trail differently the card says
so and the line takes the harder colour. `missing` names trails on a published map that OpenStreetMap does not have. Standard library only.
"""
import json, math, re, sys
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / 'play' / 'trails.json'
STATUS = 'https://rainoutline.com/search/extension/9132040204/'  # Urban Trail Co's status line, a page for each system
ORDER = ['Very easy', 'Easy', 'Challenging', 'Difficult', 'Very difficult', 'Expert only']
IMBA = dict(zip('01234', ORDER))
E, C, D, V, X = ORDER[1:]
ONE, BIKES, ALL = 'One way, downhill', 'Bicycles only', 'Bicycles and hikers'
PAVED = {'paved', 'asphalt', 'concrete', 'concrete:plates', 'fine_gravel', 'compacted', 'gravel', 'paving_stones'}

# name: status page, box (south, west, north, east), how to get there, and from the published map: ratings by trail name (two where parts
# differ), one-way trails, bicycles-only trails, names to change or leave out, trails not in OpenStreetMap
SYSTEMS = {
    'Martin City Downhill': dict(status=32, box=(38.8675, -94.5950, 38.8778, -94.5810), go='Park at Brown Athletic Field and ride the River Trail south. No parking on Holmes Road.',
        rate={"UPnAT'EM": [E], 'Jack Burton': [D], 'Truffle Shuffle': [C], 'Fraggle Rock': [C], 'Senderella': [V], 'River Trail': [E]},
        one={'Jack Burton', 'Truffle Shuffle'}, bikes={'Jack Burton', 'Truffle Shuffle', 'Fraggle Rock', 'Senderella'}, rename={'River Trail': 'River Trail, south to the downhill trails'}),
    'Blue River Parkway': dict(status=1, box=(38.8778, -94.5835, 38.9545, -94.5525), go='Trailheads along Blue River Road between Bannister Road and Blue Ridge Boulevard.',
        rate={'River Trail': [E, C], 'Basement': [C, D], 'Bo Ho Ca': [C], 'Highline': [V], 'Highline Express': [X], 'Flowride': [D], 'Highwater': [C], 'Wagon': [V], 'Underworld': [C], 'Hi-Fi': [C],
              'Analog': [D], 'Stonewall': [C], 'Bridger': [C], 'Badger': [D], 'Jigsaw': [V], 'Back Alley': [D], 'Customline': [V], 'Funpak': [V]}, one={'Highline Express', 'Flowride', 'Back Alley', 'Customline'}, missing=['Heretic']),
    'Swope Park': dict(status=14, box=(38.9545, -94.5575, 38.9965, -94.5030), go='Trailhead and parking on Oldham Road, southwest of I-435 and Gregory Boulevard.', rate={'Rancho D-Lux': [E], 'Wudchuk Run': [C]}, rename={'Wudchuck Run': 'Wudchuk Run', 'Upper Wudchuk Phase 8': 'Upper Wudchuk, phase 8', 'Wudchuk Run Phase 7': 'Wudchuk Run, phase 7', 'Wudchuk Phase 7': 'Wudchuk Run, phase 7', 'Upper Wudchuck': 'Upper Wudchuk', 'Lower Wudchuck': 'Lower Wudchuk'}),
    'Cedar Niles Park': dict(status=28, box=(38.8990, -94.9000, 38.9120, -94.8710), go='Two park entrances: 127th Street and Clare Road, and 119th Street a quarter mile west of Clare.', ebike=True, rate={'Columbine Trail': [E, C]}),
    'Big Bull Creek Park': dict(status=25, box=(38.7350, -95.0300, 38.7800, -94.9650), go='Park at 20425 Sunflower Road, Edgerton, and follow the park paths to the Horseshoe Loop.', ebike=True, rate={'Horseshoe Loop': [E], 'Quarry Loop': [E, V], 'Bull Creek Loop': [E, C], 'Coyote Run': [E]}, skip={'Group Camp Trail'}),
    'Lexington Lake Park': dict(status=6, box=(38.9630, -95.0260, 38.9830, -94.9880), go='9000 Sunflower Road, De Soto.', ebike=True, rate={'Rose Loop': [E], 'Charcoal Loop': [E], 'Emerald Loop': [C, V], 'Indigo Loop': [C, V]}, skip={'Cross Country Running Trail'}),
    'Kill Creek Park': dict(status=5, box=(38.9000, -94.9900, 38.9320, -94.9550), go='11670 Homestead Lane, Olathe. The trailhead is by the parking lot at shelter 1.', ebike=True),
    'Shawnee Mission Park, North Shore': dict(status=10, box=(38.9840, -94.8150, 39.0005, -94.7970), go='Main trailhead in the marina parking lot off 79th Street.', ebike=True),
    'Wyandotte County Lake': dict(status=15, box=(39.1450, -94.8020, 39.1850, -94.7550), go='East side: main trailhead near shelter 9. West side: trailhead at shelter 14.', rename={'Trail 14': 'Shelter 14 Trail', 'Shouse Pump': 'Shouse Loop'}),
    'Kessler Park': dict(status=17, box=(39.1100, -94.5625, 39.1205, -94.5105), go='Parking throughout Kessler Park. Take care near the disc golf course.', missing=['Disc Chucker', 'Chestnut Express', 'Big Grin Gooseneck', 'Wright Way', 'Agnes Alley']),
    'Rozarks': dict(status=9, box=(39.0595, -94.6170, 39.0675, -94.5960), go='Two groups of trails, in Roanoke Park and in Rosedale. Trailheads with parking at Fisher Park and the Rosedale Arch.'),
    'Hidden Valley Park': dict(status=2, box=(39.1530, -94.5130, 39.1710, -94.5000), go='Park on the north side of Russell Road; the trailhead is across the road.'),
    'Hodge Park': dict(status=3, box=(39.2450, -94.5200, 39.2800, -94.4900), go='Turn south from NE 96th Street onto NE Reinking Road and follow it to parking.'),
    'Mark L. McHenry Park': dict(status=33, box=(39.2450, -94.7400, 39.2750, -94.7030), go='Trailhead lot on the west side of N Childress Avenue at NW Old Tiffany Springs Road.'),
    'Stocksdale Park and Walnut Woods': dict(status=13, box=(39.2290, -94.3900, 39.2390, -94.3790), go='901 S La Frenz Road, Liberty.', rate={'Stocksdale': [C], 'Skills Loop and Pump Track': [E], 'Dangerous': [V]}, rename={'Stocksdale': 'Stocksdale Trail'}),
}
HP = dict(system='Heritage Park', shared=True, url='https://www.jcprd.com/facilities/facility/details/Heritage-Park-22')
# trails that are not mountain bike trails, joined: by the name OpenStreetMap gives them inside a box, or by way id where it gives none, and what to call them
SHARED = [dict(id='blue-river-parkway-holmes-to-kenneth', name='Multipurpose trail, Holmes Road to Kenneth Road', system='Blue River Parkway', ways=['323371879', '1442943340'], who=ALL, shared=True,
    note="The county's map marks this stretch as managed hunt zone 1. Ask Jackson County Parks + Rec about hunt dates.", url='https://www.makeyourdayhere.com/Facilities/Blue-River-Parkway'),
    dict(id='heritage-park-heritage-trail', name='Heritage Trail', named='Heritage Trail', box=(38.8100, -94.7620, 38.8560, -94.7400), who=ALL, surface='Paved', **HP),
    dict(id='heritage-park-coffee-creek-trail', name='Coffee Creek Trail', named='Coffee Creek Trail', box=(38.8180, -94.7500, 38.8320, -94.7040), who=ALL, surface='Paved', **HP),
    dict(id='heritage-park-south-path', name='Paved path, shelter 7 to the horse trailer parking', ways=['1047186303', '1323476875'], who=ALL, surface='Paved', **HP),
    dict(id='heritage-park-bridle-trails', name='Bridle trails, Heritage Park', kind='Bridle trail', who='Horse riders', ways=['595189876', '595189877', '595189878', '604696258', '604696260', '944324515', '944324516', '944324517', '944324518', '944324519', '944324520', '944324521', '944324624'], **HP),
    dict(id='heritage-park-dog-loop', name='Paved loop, off-leash dog area', named='Heritage Park off leash area', box=(38.8360, -94.7620, 38.8410, -94.7560), surface='Paved', who='Walkers and dogs', **HP)]
SKIP = re.compile(r'\b(Road|Street|Drive|Avenue|Nature Trail|Greenway Trail)$|^(Indian Creek|Santa Fe Trace Park|Hodge-Smithville|Kill Creek|Cedar Niles Park) [Tt]rail$')
PARKING = {'id': 'n3301790604', 'name': 'Parking for the Martin City trails', 'parking': True, 'system': 'Brown Athletic Field', 'note': 'No parking on Holmes Road. Park here and ride the River Trail south.', 'url': f'{STATUS}32'}

def metres(a, b): return math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))
def length(p): return sum(metres(a, b) for a, b in zip(p, p[1:]))
def thin(p, tol=2.0):
    """Douglas-Peucker, in metres."""
    if len(p) < 3: return p
    k = 111320 * math.cos(math.radians(p[0][0])); q = [((lo - p[0][1]) * k, (la - p[0][0]) * 111200) for la, lo in p]; (bx, by) = q[-1]; L = math.hypot(bx, by)
    d = [abs(x * by - y * bx) / L if L > 1e-6 else math.hypot(x, y) for x, y in q]; i = max(range(len(d)), key=d.__getitem__)
    return thin(p[:i + 1], tol)[:-1] + thin(p[i:], tol) if d[i] > tol else [p[0], p[-1]]
def join(lines):
    """Ways that meet end to end become one line."""
    lines = [list(p) for p in lines]
    while True:
        for i, a in enumerate(lines):
            for j, b in enumerate(lines):
                if i == j or a[0] == a[-1] or b[0] == b[-1]: continue
                if a[-1] == b[0]: m = a + b[1:]
                elif a[-1] == b[-1]: m = a + b[::-1][1:]
                elif a[0] == b[0]: m = a[::-1] + b[1:]
                else: continue
                lines = [p for k, p in enumerate(lines) if k not in (i, j)] + [m]; break
            else: continue
            break
        else: return lines

def main():
    ways = [w for w in json.load(open(sys.argv[1])) if 'p' in w and 'golf' not in w['tags'] and 'leisure' not in w['tags']]; day = sys.argv[2]; rows = []; taken = set()
    for system, s in SYSTEMS.items():
        S, W, N, Ea = s['box']; groups = {}; rate = s.get('rate', {}); seen = set()
        for w in ways:
            t = w['tags']; mid = w['p'][len(w['p']) // 2]
            if w['id'] in taken or not (S <= mid[0] < N and W < mid[1] < Ea) or t.get('bicycle') == 'no' or t.get('access') in ('no', 'private') or t.get('surface') in PAVED or t.get('highway') in ('service', 'residential', 'steps'): continue
            mtb = any(k.startswith('mtb:') for k in t); raw = re.sub(r'\s*(-\s*|\()Downhill Only\)?$', '', t.get('name', ''))
            if not mtb and (not raw or t.get('bicycle') not in ('yes', 'designated', 'permissive')) or SKIP.search(raw) or raw in s.get('skip', ()): continue
            name = s.get('rename', {}).get(raw, raw); name = name if name and name not in ('Connector', 'Trail Connector') else 'Connecting trails'; taken.add(w['id']); seen.add(raw)
            groups.setdefault(name, []).append((w, raw))
        absent = [n for n in [*rate, *s.get('one', ()), *s.get('bikes', ())] if n not in seen]
        absent += [f'{n} is there now' for n in s.get('missing', ()) if n in seen]
        if absent or not groups: sys.exit(f'{system}: not found in OpenStreetMap: {absent or "anything"}')
        for name, ws in groups.items():
            club = {r for _, raw in ws for r in rate.get(raw, [])}; tags = [w['tags'] for w, _ in ws]
            got = sorted(club or {IMBA[t['mtb:scale:imba']] for t in tags if t.get('mtb:scale:imba') in IMBA}, key=ORDER.index); scale = sorted({t['mtb:scale'][0] for t in tags if t.get('mtb:scale', 'x')[0].isdigit()})
            one = any(raw in s.get('one', ()) for _, raw in ws) or any('Downhill Only' in t.get('name', '') for t in tags)  # the name on the card drops those words, so the direction must say it
            lines = join([w['p'] for w, _ in ws]); total = sum(map(length, lines))
            if total < 25: continue
            rows.append({'id': re.sub(r'[^a-z0-9]+', '-', f'{system} {name}'.lower()).strip('-'), 'name': name, 'system': system, 'rating': got[-1] if got else None, 'grade': f'{got[0]} to {got[-1].lower()}, by section' if len(got) > 1 else None,
                'rater': ('map' if club else 'osm') if got else None, 'scale': None if got or not scale else int(scale[-1]), 'direction': ONE if one else None, 'who': BIKES if any(raw in s.get('bikes', ()) for _, raw in ws) else ALL, 'ebike': s.get('ebike'),
                'metres': round(total), 'url': f"{STATUS}{s['status']}", 'paths': [[[round(a, 5), round(b, 5)] for a, b in thin(p)] for p in sorted(lines, key=length, reverse=True)]})
        mine = [r for r in rows if r['system'] == system]; at = [sum(c) / len(c) for c in zip(*(p for r in mine for q in r['paths'] for p in q))]
        lat, lon = min((p for r in mine for q in r['paths'] for p in q), key=lambda p: metres(p, at))
        rows.append({'id': re.sub(r'[^a-z0-9]+', '-', system.lower()), 'name': f'{system} trails', 'system': system, 'head': True, 'trails': len([r for r in mine if r['name'] != 'Connecting trails']), 'metres': sum(r['metres'] for r in mine), 'go': s['go'], 'ebike': s.get('ebike'), 'missing': s.get('missing'), 'url': f"{STATUS}{s['status']}", 'lat': lat, 'lon': lon})
        print(f"{system}: {sum(r['metres'] for r in mine) / 1609:.1f} miles"); [print('   ', r['name'], '|', r['grade'] or r['rating'], r['rater'] or '', '|', r['direction'] or '', '|', round(r['metres'] / 1609, 2), 'mi', len(r['paths']), 'lines') for r in mine]
    for s in SHARED:
        S, W, N, Ea = s.get('box', (0, 0, 0, 0)); ids = s.get('ways')
        ws = [w for w in ways if (str(w['id']).lstrip('w') in ids if ids else w['tags'].get('name') == s['named'] and any(S < a < N and W < b < Ea for a, b in w['p']))]
        if not ws or ids and (len(ws) != len(ids) or any(w['tags'].get('name') for w in ws)): sys.exit(f"{s['id']}: its ways are gone from OpenStreetMap or have a name now")
        lines = join([w['p'] for w in ws]); rows.append({**{k: v for k, v in s.items() if k not in ('ways', 'named', 'box')}, 'metres': round(sum(map(length, lines))), 'paths': [[[round(a, 5), round(b, 5)] for a, b in thin(p)] for p in sorted(lines, key=length, reverse=True)]}); print(s['name'], round(rows[-1]['metres'] / 1609, 2), 'mi', len(lines), 'lines')
    rows.append({**PARKING, 'lat': 38.889836, 'lon': -94.583021})
    head = json.dumps({'asOf': day, 'from': 'OpenStreetMap contributors (https://www.openstreetmap.org/copyright)', 'licence': 'ODbL-1.0'})
    OUT.write_text(head[:-1] + ',"trails":[\n' + ',\n'.join(json.dumps({a: b for a, b in r.items() if b is not None}, ensure_ascii=False, separators=(',', ':')) for r in rows) + '\n]}\n', encoding='utf8'); print(len(rows), 'rows', OUT.stat().st_size, 'bytes')

if __name__ == '__main__': main()
