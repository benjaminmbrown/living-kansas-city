# /// script
# requires-python = ">=3.10"
# dependencies = ["osmium>=4", "shapely>=2"]
# ///
"""Bake cities/kansas-city/static/schools/grounds.json: the grounds of every school, to point at, and the area each school serves.

    uv run cities/kansas-city/bake/school_grounds.py --osm .geo/kansas-city/osm/region.osm.pbf

Run it after school_fields.py, whose fields it counts. Outlines are OpenStreetMap's. `areas` names what the Boundaries button of a card shows: the
attendance area with the school's own name (static/aims, Johnson County only), or, where no such map is at hand, the public school district the
grounds lie in, which is said on the button. A school is matched to an area by level and name, and must lie in it or within 3 km. Prints the
schools of Johnson County districts that no area matched.
"""
import argparse, difflib, functools, json, re
from collections import Counter
from school_fields import CITY, GROUNDS, level, read, schools_of
from golf import pack

AREA = {'high': 'High school', 'middle': 'Middle school', 'elementary': 'Elementary school'}
SAME = {'diemer': 'john diemer', 'ray marsh': 'raymond marsh'}  # the county map's name for it
WHOLE = 'Blue Valley West High, Pleasant Ridge Middle and Cedar Hills Elementary'


@functools.lru_cache(None)
def plain(name):
    """A school's name without the words that say what it is."""
    n = re.sub(r'\([^)]*\)|\bSchool\b|\b(Senior|Junior) High\b|\b(High|Middle|Elementary|Primary|Senior|IS)\b', ' ', name)
    return re.sub(r'[^a-z0-9]+', ' ', n.lower().replace("'", '')).strip()


def same(a, b):
    """Two spellings of one school, as a building and its grounds often have."""
    return (level(a) == level(b) or 'other' in (level(a), level(b))) and difflib.SequenceMatcher(None, plain(a), plain(b)).ratio() > 0.85


def unpack(q):
    a, b = q[0], q[1]; out = [(b / 1e5, a / 1e5)]
    for i in range(2, len(q), 2): a += q[i]; b += q[i + 1]; out.append((b / 1e5, a / 1e5))
    return out


def shapes(path):
    import shapely
    out = []
    for d in json.loads((CITY / 'static' / path).read_text(encoding='utf-8'))['districts']:
        g = shapely.Polygon()
        for r in d['rings']: g = g.symmetric_difference(shapely.make_valid(shapely.Polygon(unpack(r))))
        out.append((d['id'], d['name'], g))
    return out


def area_of(name, where, areas):
    """The attendance area of a school: its name exactly, or nearly so (Aubrey Bend is Aubry Bend on the county's map)."""
    lv, n = level(name), SAME.get(plain(name), plain(name)); near = [(a, m, g.distance(where) * 100_000) for a, m, g in areas.get(lv, [])]
    for a, m, d in sorted(near, key=lambda x: x[2]):
        if d < 3000 and plain(m) == n: return a, m
    for a, m, d in sorted(near, key=lambda x: x[2]):
        if d < 3000 and difflib.SequenceMatcher(None, plain(m), n).ratio() > 0.9: return a, m
    return None


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); ap.add_argument('--osm', required=True); a = ap.parse_args()
    import shapely
    grounds, _, named, newest = read(a.osm, json.loads((CITY / 'city.json').read_text(encoding='utf-8'))['bounds'])
    fields = json.loads((CITY / 'play' / 'schools.json').read_text(encoding='utf-8'))['places']
    areas, dists = {lv: shapes(f'aims/{lv}.json') for lv in AREA}, shapes('schools/districts.json'); johnson = shapely.union_all([g for l in areas.values() for _, _, g in l])
    rows, none, got = [], [], Counter()
    # smallest first, since the map takes the first outline under the pointer; the same school drawn twice, one outline in the other, is kept once
    every, kept = sorted(schools_of(grounds, named), key=lambda s: -s['geom'].area), []
    for s in every:
        if not any(plain(s['school']) == plain(o['school']) and level(s['school']) == level(o['school']) and s['geom'].intersection(o['geom']).area > 0.9 * s['geom'].area for o in kept): kept.append(s)
    for s in reversed(kept):
        g, hand = s['geom'], s['hand']; mid = g.representative_point(); here = [s['school'], *hand['others']] if hand.get('others') else [s['school']]
        also = sorted({n for n, p in named if g.contains(p)} - set(here)) if not hand else []
        also = [n for i, n in enumerate(also) if not any(same(n, m) for m in here + also[:i])]
        list_, seen = [], set()
        for n in here + also:
            hit = area_of(n, mid, areas) if level(n) in AREA else None
            if hit and hit[0] not in seen: seen.add(hit[0]); list_.append([f"{re.sub(r' .[A-Z]+.$', '', hit[1])} {AREA[level(n)].split()[0]}", f'school-{level(n)}', hit[0]])
        if not list_:
            if level(s['school']) in AREA and johnson.contains(mid): none.append(s['school'])
            d = next((x for x in dists if x[2].contains(mid)), None)
            if d: list_ = [['School district', 'school-districts', d[0]]]
        got['attendance' if seen else 'district' if list_ else 'nothing'] += 1
        n = Counter(f['type'] for f in fields if g.contains(shapely.Point(f['lon'], f['lat']))); acres = shapely.transform(g, lambda p: p * [86505, 111017]).area / 4046.86
        info = [['Schools here', ', '.join(here + also)]] if len(here + also) > 1 else []
        info += [['Grounds', f'About {round(acres)} acres' if acres >= 1.5 else 'Under 2 acres']]
        if n: info += [['Fields on the map', ', '.join(f"{c} {k[0].lower() + k[1:]}{'s' if c > 1 else ''}" for k, c in n.most_common())]]
        polys = g.geoms if g.geom_type == 'MultiPolygon' else [g]
        rows.append({'id': f"grounds-{s['id']}", 'name': WHOLE if hand.get('others') else ' and '.join(here + also) if len(also) == 1 and {level(also[0]), level(s['school'])} <= set(AREA) and level(also[0]) != level(s['school']) else s['school'], 'sub': 'school grounds', 'rows': info, 'areas': list_, 'rings': [pack([(y, x) for x, y in r.coords]) for q in polys for r in (q.exterior, *q.interiors) if len(r.coords) > 3]})
    out = CITY / 'static' / 'schools' / 'grounds.json'; out.write_text('{"asOf":' + json.dumps(newest) + ',"districts":[' + ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows) + ']}\n', encoding='utf-8', newline='\n')
    print(len(rows), 'school grounds;', dict(got), ';', out.stat().st_size // 1024, 'KB'); print('Johnson County schools without an area of their name:', none)


if __name__ == '__main__': main()
