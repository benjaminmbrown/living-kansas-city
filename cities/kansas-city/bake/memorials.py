"""Bake cities/kansas-city/play/memorials.json: memorials, monuments and historical markers in public places, one marker each, from OpenStreetMap.

    CITY=kansas-city python cities/kansas-city/bake/memorials.py region.osm.pbf 2026-12-19

The date is the extract's. Needs cargo in PATH (tools/bake/osm_cut.py). Kept are the name, the kind, the year and the link that OpenStreetMap has. Inscriptions are not copied. Graves, tombs and
roadside crosses are left out, and so is what remembers a private person whom few outside a family would look for (LEAVE): a map is no place to run into that. Prints what was left out.
"""
import json, math, os, re, sys
from collections import Counter
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path[:0] = [HERE, os.path.join(HERE, '../../../tools/bake')]
from art import BOX, calm, finder, things, tidy

KEEP = {'memorial', 'monument', 'marker', 'trail_marker', 'boundary_stone'}
KIND = {'plaque': 'Plaque', 'statue': 'Statue', 'bust': 'Bust', 'stele': 'Stone slab', 'stone': 'Stone', 'war_memorial': 'War memorial', 'sculpture': 'Sculpture', 'garden': 'Memorial garden'}
OTHER = {'monument': 'Monument', 'marker': 'Marker', 'trail_marker': 'Trail marker', 'boundary_stone': 'Boundary stone'}
GRAVE = {'grave', 'grave_stone', 'gravestone', 'tomb', 'mausoleum', 'roadside_memorial', 'ghost_bike', 'cross'}
LEAVE = {'n13475441985', 'n13681064230', 'n13681064231', 'n13881189332', 'n4871076373', 'n4885047376', 'n4885047378', 'n4931720592', 'n5167663397', 'n5343231668'} # by number only: their names belong in no list
PLAIN = re.compile(r'^(historical|historic) (marker|plaque)$', re.I)


def row(i, lon, lat, t, ground, town, homes):
    """(the row, None) of a memorial, or (None, why it is left out). `ground`, `town` and `homes` as art.finder() gives them."""
    if t.get('memorial') in GRAVE or t.get('cemetery') or t.get('tomb') or 'mausoleum' in (t.get('name') or '').lower(): return None, 'a grave or at a roadside'
    if t.get('memorial') == 'bench' or t.get('amenity') == 'bench': return None, 'a bench'
    if t.get('tourism') == 'artwork': return None, 'with the public art'
    if t.get('indoor') in ('yes', 'room') or t.get('location') == 'indoor' or t.get('access') in ('private', 'no'): return None, 'indoors or private'
    if not town: return None, 'in no town of the map'
    name = calm(tidy(t.get('name'), 90))
    if i in LEAVE: return None, 'for a private person'
    if not name or homes and PLAIN.match(name): return None, 'no name'
    kind = KIND.get(t.get('memorial') or '') or OTHER.get(t['historic'], 'Memorial'); bare = bool(PLAIN.match(name))
    if bare: kind, name = 'Historical marker', f'Historical marker{f" at {ground}" if ground else ""}'
    year, url = re.match(r'(1[6-9]|20)\d\d', t.get('start_date') or t.get('year_of_construction') or ''), t.get('website') or ''
    r = {'id': i, 'name': name, 'type': kind, 'at': ', '.join(x for x in (None if bare else ground, town) if x), 'year': year and year[0], 'lat': round(lat, 6), 'lon': round(lon, 6), 'url': url if re.match(r'https?://\S+$', url) else None}
    if bare: r['bare'] = True
    return {k: v for k, v in r.items() if v}, None


def main():
    from osm_cut import cut
    mine = lambda t: t.get('historic') in KEEP
    nodes, ways, _ = cut(sys.argv[1:2], BOX, ['historic', 'tourism', 'leisure', 'amenity', 'landuse']); find = finder(ways, mine); out, left = [], Counter()
    for i, lon, lat, t in things(nodes, ways, mine):
        r, why = row(i, lon, lat, t, *find(lon, lat))
        if r and any(o['name'] == r['name'] and math.hypot((o['lat'] - r['lat']) * 111200, (o['lon'] - r['lon']) * 86600) < 12 for o in out): r, why = None, 'twice on the map'
        if r: out.append(r)
        else: left[why] += 1
    json.dump({'asOf': sys.argv[2], 'places': out}, open(os.path.join(HERE, '../play/memorials.json'), 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
    print(len(out), 'places,', sum('url' in r for r in out), 'with a link; left out', dict(left)); print(Counter(r['type'] for r in out)); print(Counter(r['at'].split(', ')[-1] for r in out)); print([r['name'] for r in out if 'bare' not in r])


if __name__ == '__main__': main()
