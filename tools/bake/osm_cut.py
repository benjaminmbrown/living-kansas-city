"""Reads what tools/osm cut out of OpenStreetMap extracts, for bakes that need a part of the tags.

    nodes, ways, relations = cut(['kansas.osm.pbf', 'missouri.osm.pbf'], (south, west, north, east), ['highway', 'mtb:*', 'r/leisure=golf_course'])

nodes: id -> (lon, lat, tags); ways: id -> (node ids, [(lon, lat), ...], tags); relations: id -> ([(way id, role), ...], tags). How to
name tags is at the top of tools/osm/src/main.rs; the ways of a relation are among the ways too, whatever their tags. Builds the tool the first time, which needs Rust (https://rustup.rs)."""
import datetime, json, os, subprocess, tempfile
try: from orjson import loads  # several times faster, and not needed
except ImportError: loads = json.loads
HERE = os.path.dirname(os.path.abspath(__file__)); TOOL = os.path.join(HERE, '../osm')

def cut(files, box, keys):
    fd, out = tempfile.mkstemp(suffix='.jsonl'); os.close(fd)
    try:
        subprocess.run(['cargo', 'run', '--release', '--quiet', '--manifest-path', f'{TOOL}/Cargo.toml', '--', out, ','.join(map(str, box)), ','.join(keys), *files], check=True); nodes, ways, rels = {}, {}, {}
        with open(out, 'rb') as f:
            for l in f:
                q = loads(l)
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

def outlines(ways, rels, keys):
    """The closed ways and the relations drawn in several parts that have one of the tags, out of cut(), as [(id, tags, shape), ...]: shapely shapes in lon and lat with their
    holes. The id starts with w or r. What does not close is left out."""
    import numpy as np, shapely
    pick = [k.partition('=')[::2] for k in keys]; has = lambda t: any(k in t and (not v or t[k] == v) for k, v in pick)
    wholes = [r for r in rels.items() if r[1][1].get('type') in ('multipolygon', 'boundary') and has(r[1][1])]; whole = {m: t for _, (parts, t) in wholes for m, role in parts if role != 'inner' or t.get('leisure') == 'track'}
    # a part that says no more than its whole is not a second thing. What fills a hole is, but for a running track, whose inner edge often has the tag too
    own = [(i, w) for i, w in ways.items() if len(w[0]) > 3 and w[0][0] == w[0][-1] and w[2].get('area') != 'no' and has(w[2]) and not (i in whole and all(whole[i].get(k) == v for k, v in w[2].items() if k != '@'))]
    if own:
        ends = np.cumsum([0] + [len(w[1]) for _, w in own]); each = np.arange(len(own) + 1)
        made = shapely.from_ragged_array(shapely.GeometryType.POLYGON, np.array([p for _, w in own for p in w[1]], float), (ends, each))
        for n in np.flatnonzero(~shapely.is_valid(made)): made[n] = joined([own[n][1][:2]])
    out = [(i, f'w{i}', w[2], g) for (i, w), g in zip(own, made if own else [])]
    # by the last way of each, the order pyosmium has
    out += [(max((m for m, _ in parts), default=0), f'r{i}', t, joined([ways[m][:2] for m, _ in parts if m in ways])) for i, (parts, t) in wholes]; out.sort(key=lambda q: q[0])
    # however it was drawn: every ring from its westernmost corner, the outside against the clock, parts and holes from west to east
    west = lambda r: r.coords[0]
    def tidy(g):
        if g.geom_type == 'Polygon' and len(g.interiors) < 2: return g
        return shapely.MultiPolygon([shapely.Polygon(p.exterior, sorted(p.interiors, key=west)) for p in sorted(getattr(g, 'geoms', [g]), key=lambda p: west(p.exterior))])
    return [(i, t, tidy(g)) for (_, i, t, _), g in zip(out, shapely.reverse(shapely.normalize([q[3] for q in out]))) if not g.is_empty]

def areas(files, box, keys, edited=False):
    """Everything with one of the tags as (nodes, shapes): nodes as from cut(), shapes as from outlines(). edited adds a tag named @, see tools/osm/src/main.rs."""
    nodes, ways, rels = cut(files, box, [*keys, *('r/' + k for k in keys), *(['@'] if edited else [])])
    return nodes, outlines(ways, rels, keys)
