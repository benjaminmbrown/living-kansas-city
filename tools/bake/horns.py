"""Where made-up trains sound the horn: when the front of a train on each line of a train file comes to a road that crosses the track on the level.
  CITY=<id> python tools/bake/horns.py TRAINS.json area.osm.pbf ...     (see cities/kansas-city/bake/trains.py; adds "horns" to the file; needs Rust, see osm_cut.py)
Only the crossings are real (railway=level_crossing in OpenStreetMap). Which of them lie in quiet zones, where trains do not sound the horn, the map does not say."""
import json, os, sys
import numpy as np
NEAR = 9    # metres from the line to a crossing on it; the second track beside it has a node of its own
SAME = 40   # metres between the lanes of one road


def along(line, at, fwd):
    """Seconds at which the front comes to each of the points `at` [(lon, lat)] that lies on the line, in order, a road with several lanes once."""
    a = np.array(line, float).reshape(-1, 4); y, x, t = np.cumsum(a[:, 0]) / 1e6, np.cumsum(a[:, 1]) / 1e6, a[:, 3]; p = np.column_stack(fwd(x, y)); u, d = p[:-1], np.diff(p, axis=0); L2 = np.maximum((d ** 2).sum(1), 1e-9); s = np.r_[0, np.cumsum(np.sqrt(L2))]; got = []
    for q in np.column_stack(fwd(*np.array(at, float).reshape(-1, 2).T)):
        k = np.clip(((q - u) * d).sum(1) / L2, 0, 1); off = np.hypot(*(u + d * k[:, None] - q).T); i = int(off.argmin())
        if off[i] < NEAR: got.append((s[i] + np.sqrt(L2[i]) * k[i], t[i] + (t[i + 1] - t[i]) * k[i]))
    out = []
    for m, sec in sorted(got):
        if not out or m - out[-1][0] > SAME: out.append((m, sec))
    return [round(sec, 1) for _, sec in out]


def main(path, *osm):
    import geo
    from osm_cut import cut
    HERE = os.path.dirname(os.path.abspath(__file__)); b = json.load(open(f'{HERE}/../../cities/{os.environ["CITY"]}/city.json', encoding='utf8'))['bounds']
    nodes = cut(osm, (b['south'], b['west'], b['north'], b['east']), ['railway=level_crossing'])[0]; at = [(x, y) for x, y, t in nodes.values() if t.get('railway') == 'level_crossing']
    f = json.load(open(path)); f['horns'] = [along(l, at, geo.fwd) for l in f['lines']]; json.dump(f, open(path, 'w'), separators=(',', ':'))
    print(len(at), 'crossings on the map;', sum(map(len, f['horns'])), 'times a line comes to one;', [len(h) for h in f['horns']])

if __name__ == '__main__': main(*sys.argv[1:])
