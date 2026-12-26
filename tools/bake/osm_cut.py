"""Reads what tools/osm cut out of OpenStreetMap extracts, for bakes that need a part of the tags.

    nodes, ways, relations = cut(['kansas.osm.pbf', 'missouri.osm.pbf'], (south, west, north, east), ['highway', 'mtb:*', 'r/leisure=golf_course'])

nodes: id -> (lon, lat, tags); ways: id -> (node ids, [(lon, lat), ...], tags); relations: id -> ([(way id, role), ...], tags). How to
name tags is at the top of tools/osm/src/main.rs; the ways of a relation are among the ways too, whatever their tags. Builds the tool the first time, which needs Rust (https://rustup.rs)."""
import datetime, json, os, subprocess, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); TOOL = os.path.join(HERE, '../osm')

def cut(files, box, keys):
    fd, out = tempfile.mkstemp(suffix='.jsonl'); os.close(fd)
    try:
        subprocess.run(['cargo', 'run', '--release', '--quiet', '--manifest-path', f'{TOOL}/Cargo.toml', '--', out, ','.join(map(str, box)), ','.join(keys), *files], check=True); nodes, ways, rels = {}, {}, {}
        with open(out, encoding='utf8') as f:
            for l in f:
                q = json.loads(l)
                if q[0] == 'n': nodes[q[1]] = (q[2], q[3], q[4])
                elif q[0] == 'r': rels[q[1]] = ([(m[1], m[2]) for m in q[2]], q[3])
                else: ways[q[1]] = (q[2], list(zip(q[3][::2], q[3][1::2])), q[4])
        return nodes, ways, rels
    finally: os.remove(out)


def day(t):
    """The date of an @ tag, as 2026-12-19."""
    return f'{datetime.datetime.fromtimestamp(t, datetime.timezone.utc):%Y-%m-%d}'

def joined(lines):
    """The shape that lines [(node ids, points)] close, holes and all. An edge drawn twice, as between two parts that touch, is not an edge of the whole."""
    import shapely
    odd = {}
    for ids, p in lines:
        for a, b, u, v in zip(ids, ids[1:], p, p[1:]):
            k = (a, b) if a < b else (b, a)
            if odd.pop(k, None) is None: odd[k] = (u, v)
    return shapely.build_area(shapely.multilinestrings(list(odd.values()))) if odd else shapely.Polygon()

def areas(files, box, keys, edited=False):
    """Everything with one of the tags as (nodes, [(id, tags, shape), ...]): nodes as from cut(), and as shapes (shapely, lon and lat) the closed ways and the relations
    drawn in several parts, with their holes. The id starts with w or r. What does not close is left out. edited adds a tag named @, see tools/osm/src/main.rs."""
    import shapely
    pick = [k.partition('=')[::2] for k in keys]; has = lambda t: any(k in t and (not v or t[k] == v) for k, v in pick)
    nodes, ways, rels = cut(files, box, [*keys, *('r/' + k for k in keys), *(['@'] if edited else [])]); out = []
    wholes = [r for r in rels.items() if r[1][1].get('type') in ('multipolygon', 'boundary')]; whole = {m: t for _, (parts, t) in wholes for m, _ in parts}
    for i, (ids, line, t) in ways.items():
        if i in whole and all(whole[i].get(k) == v for k, v in t.items() if k != '@'): continue  # a part that says no more than its whole
        if len(ids) > 3 and ids[0] == ids[-1] and t.get('area') != 'no' and has(t):
            g = shapely.Polygon(line); out.append((f'w{i}', t, g if g.is_valid else joined([(ids, line)])))
    for i, (parts, t) in wholes: out.append((f'r{i}', t, joined([ways[m][:2] for m, _ in parts if m in ways])))
    last = {f'r{i}': max((m for m, _ in parts), default=0) for i, (parts, _) in wholes}; out.sort(key=lambda q: last.get(q[0]) or int(q[0][1:]))  # by the last way of each, the order pyosmium has
    # however it was drawn: every ring from its westernmost corner, the outside against the clock, parts and holes from west to east
    def tidy(g):
        if g.geom_type == 'Polygon' and len(g.interiors) < 2: return g
        west = lambda r: r.coords[0]
        return shapely.MultiPolygon([shapely.Polygon(p.exterior, sorted(p.interiors, key=west)) for p in sorted(getattr(g, 'geoms', [g]), key=lambda p: west(p.exterior))])
    return nodes, [(i, t, tidy(g)) for (i, t, _), g in zip(out, shapely.reverse(shapely.normalize([g for _, _, g in out]))) if not g.is_empty]
