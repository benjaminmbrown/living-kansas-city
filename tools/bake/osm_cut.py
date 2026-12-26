"""Reads what tools/osm cut out of OpenStreetMap extracts, for bakes that need a part of the tags.

    nodes, ways = cut(['kansas.osm.pbf', 'missouri.osm.pbf'], (south, west, north, east), ['highway'])

nodes: id -> (lon, lat, tags); ways: id -> (node ids, [(lon, lat), ...], tags). Builds the tool the first time, which needs Rust (https://rustup.rs)."""
import json, os, subprocess, tempfile
HERE = os.path.dirname(os.path.abspath(__file__)); TOOL = os.path.join(HERE, '../osm')

def cut(files, box, keys):
    fd, out = tempfile.mkstemp(suffix='.jsonl'); os.close(fd)
    try:
        subprocess.run(['cargo', 'run', '--release', '--quiet', '--manifest-path', f'{TOOL}/Cargo.toml', '--', out, ','.join(map(str, box)), ','.join(keys), *files], check=True); nodes, ways = {}, {}
        with open(out, encoding='utf8') as f:
            for l in f:
                q = json.loads(l)
                if q[0] == 'n': nodes[q[1]] = (q[2], q[3], q[4])
                else: ways[q[1]] = (q[2], list(zip(q[3][::2], q[3][1::2])), q[4])
        return nodes, ways
    finally: os.remove(out)
