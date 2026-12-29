"""Bake cities/kansas-city/play/art.json: public art of the metro, one marker each, from OpenStreetMap.

    CITY=kansas-city python cities/kansas-city/bake/art.py region.osm.pbf 2026-12-19

The date is the extract's. Needs cargo in PATH (tools/bake/osm_cut.py). Kept are the name, the artist, the kind, the material, the year and the link that OpenStreetMap has; its descriptions and
inscriptions are not copied, and no work is drawn or pictured: it may be under its artist's copyright. A work without a name is kept only on named grounds such as a park, a campus or a museum,
and never among homes, where it may be somebody's own. Prints what was left out.
"""
import json, math, os, re, sys
from collections import Counter
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.join(HERE, '../../../tools/bake'))

BOX = 38.725, -95.07, 39.3515, -94.2545
KIND = {'sculpture': 'Sculpture', 'statue': 'Statue', 'mural': 'Mural', 'installation': 'Installation', 'relief': 'Relief', 'mosaic': 'Mosaic', 'graffiti': 'Mural', 'bust': 'Bust', 'stone': 'Stone'}
# grounds that tell a visitor where a work stands
GROUNDS = {'leisure': {'park', 'garden', 'golf_course', 'nature_reserve', 'sports_centre', 'stadium'}, 'tourism': {'museum', 'gallery', 'zoo', 'theme_park', 'attraction'}, 'amenity': {'university', 'college', 'school', 'hospital', 'library', 'arts_centre', 'theatre', 'place_of_worship', 'townhall', 'community_centre', 'courthouse'}, 'landuse': {'cemetery', 'retail', 'commercial'}}
tidy = lambda s, n: re.sub(r'\s+', ' ', (s or '').replace('_', ' ')).strip()[:n] or None
STATE = {'MO': 'Missouri', 'KS': 'Kansas'}
place = lambda p: f"{p['name'].removesuffix(', ' + p['state'])}, {STATE[p['state']]}" # a town with its state, as many towns here lie at the state line
calm = lambda s: s.title() if s and s.isupper() and len(s) > 8 else s
several = lambda s, n: tidy(', '.join(dict.fromkeys(x.strip(' ,') for x in re.split(r'[;,]', s or '') if x.strip(' ,'))), n)


def row(i, lon, lat, t, ground, town, homes):
    """(the row, None) of a work, or (None, why it is left out). `ground` is the name of the grounds it stands on, `homes` whether it stands in a residential area."""
    if t.get('indoor') in ('yes', 'room') or t.get('location') == 'indoor': return None, 'indoors'
    if t.get('access') in ('private', 'no'): return None, 'private'
    if not town: return None, 'in no town of the map'
    name, kind = calm(tidy(t.get('name'), 90)), KIND.get((t.get('artwork_type') or '').lower(), 'Artwork')
    if not name and (homes or not ground): return None, 'no name, among homes or on no named grounds'
    year, url = re.match(r'(1[6-9]|20)\d\d', t.get('start_date') or ''), t.get('website') or ''
    r = {'id': i, 'name': name or f'{kind} at {ground}', 'type': kind, 'at': ', '.join(x for x in (ground if name else None, town) if x), 'artist': several(t.get('artist_name'), 80), 'year': year and year[0], 'medium': several(t.get('material'), 60), 'lat': round(lat, 6), 'lon': round(lon, 6), 'url': url if re.match(r'https?://[\w.-]+\.\w+', url) else None}
    if not name: r['unnamed'] = True
    return {k: v for k, v in r.items() if v}, None


def finder(ways, mine):
    """A function that gives the named grounds, the town and whether it is among homes, for a place; `ways` as osm_cut.py gives them, `mine` the tags of what is looked for itself."""
    import shapely
    from shapely.geometry import Point, Polygon, shape
    grounds, homes = [], []
    for k, (_, p, t) in ways.items():
        if mine(t) or len(p) < 4 or p[0] != p[-1]: continue
        if t.get('landuse') == 'residential': homes.append(Polygon(p).buffer(0))
        elif t.get('name') and any(t.get(a) in v for a, v in GROUNDS.items()): grounds.append((Polygon(p).buffer(0), tidy(t['name'], 70)))
    towns = [(shapely.make_valid(shape(f['geometry'])), f['properties']) for f in json.load(open(os.path.join(HERE, '../areas.geojson'), encoding='utf8'))['features'] if f['geometry']['type'].endswith('Polygon')]
    G, H, T = shapely.STRtree([g for g, _ in grounds]), shapely.STRtree(homes), shapely.STRtree([g for g, _ in towns])
    def find(lon, lat):
        p = Point(lon, lat); on = sorted((grounds[j] for j in G.query(p, predicate='within')), key=lambda g: g[0].area); town = sorted((towns[j] for j in T.query(p, predicate='within')), key=lambda g: g[0].area)
        return on[0][1] if on else None, place(town[0][1]) if town else None, len(H.query(p, predicate='within')) > 0 and not on
    return find


def things(nodes, ways, mine):
    """(id, longitude, latitude, tags) of all that `mine` says yes to; an area stands at the middle of its corners."""
    return sorted([(f'n{k}', lon, lat, t) for k, (lon, lat, t) in nodes.items() if mine(t)] + [(f'w{k}', sum(q[0] for q in p) / len(p), sum(q[1] for q in p) / len(p), t) for k, (_, p, t) in ways.items() if mine(t)])


def main():
    from osm_cut import cut
    nodes, ways, _ = cut(sys.argv[1:2], BOX, ['tourism', 'leisure', 'amenity', 'landuse']); mine = lambda t: t.get('tourism') == 'artwork'; find = finder(ways, mine)
    out, left = [], Counter()
    for i, lon, lat, t in things(nodes, ways, mine):
        r, why = row(i, lon, lat, t, *find(lon, lat))
        if r and any(o['name'] == r['name'] and math.hypot((o['lat'] - r['lat']) * 111200, (o['lon'] - r['lon']) * 86600) < 12 for o in out): r, why = None, 'twice on the map'
        if r: out.append(r)
        else: left[why] += 1
    json.dump({'asOf': sys.argv[2], 'works': out}, open(os.path.join(HERE, '../play/art.json'), 'w', encoding='utf8', newline='\n'), ensure_ascii=False, separators=(',', ':'))
    print(len(out), 'works,', sum('artist' in r for r in out), 'with an artist,', sum('unnamed' in r for r in out), 'without a name; left out', dict(left)); print(Counter(r['type'] for r in out)); print(Counter(r['at'].split(', ')[-1] for r in out).most_common(12)); [print(r) for r in out[::45]]


if __name__ == '__main__': main()
