"""How high and how wide the chimneys of the map really are, from the points of the public laser surveys, for --measured of tools/bake/vats.py.

    uv run --no-project --with "laspy[lazrs]" --with pyproj --with numpy python cities/kansas-city/bake/chimneys.py CHIMNEYS.json OUT.json [DOF.zip]

The heights that trees.py keeps leave out everything above 60 m, and the highest chimney here is three times that. CHIMNEYS.json is what vats.py writes with --chimneys: { id: [lon, lat] }.
A chimney that no survey has, or that does not stand out, is not in OUT and is said aloud. 
With the FAA's Digital Obstacle File (see towers.py) those of 200 feet or more also get the warning lights that are on record for them. The points are fetched once and kept on disk (roofs/ept_fetch.py).
"""
import json, os, re, sys, zipfile
import numpy as np
from pyproj import Transformer
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'roofs')); sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ept_fetch import fetch

SURVEYS = ['MO_FEMANRCS_1_2020', 'KS_Statewide_B16_2018', 'KS_Statewide_B12_2018', 'MO_WestCentral_1_2018']
MOST = 300 # metres: higher than this is a bird, a plane or a mistake

def measure(e, n, h):
    """(steps east, steps north, height, half the width at the foot) of a chimney among points `h` metres above the ground, `e` and `n` metres from where it is mapped; None if there is none."""
    near = (np.hypot(e, n) < 10) & (h > 6) & (h < MOST); e, n, h = e[near], n[near], h[near]
    for i in np.argsort(-h):
        own = np.hypot(e - e[i], n - n[i]) < 9; top = h[i]; under = np.sort(h[own & (h <= top)])
        if (own & (h > .9 * top) & (h <= top)).sum() < 3 or np.diff(under).max() > 25 or under[0] > 25: continue # a bird or a wisp of steam, with nothing under it
        up = own & (h > .85 * top) & (h <= top); lo, hi = np.quantile(e[up], [.05, .95]), np.quantile(n[up], [.05, .95]); r = float(min(9, max(.6, max(np.ptp(lo), np.ptp(hi)) / 2 / .75))) # tanks.ts draws it a quarter narrower up there
        return None if r > min(8.9, .3 * top) else (float(lo.mean()), float(hi.mean()), float(top), r) # wider than that is a building
    return None

def stacks(path):
    """[lon, lat, metres, light, record] of every chimney of 200 feet or more in the FAA's file."""
    z = zipfile.ZipFile(path); out = []
    for state in ('20-KS.Dat', '29-MO.Dat'):
        for l in z.read(state).decode('latin1').splitlines():
            m = re.match(r'(\d\d-\d{6}) . \S\S \S\S .{16} (\d+) (\d+) ([\d.]+)N (\d+) (\d+) ([\d.]+)W STACK +\d (\d{5}) \d{5} (.)', l)
            if m and int(m[8]) >= 200: out.append([-(int(m[5]) + int(m[6]) / 60 + float(m[7]) / 3600), int(m[2]) + int(m[3]) / 60 + float(m[4]) / 3600, int(m[8]) * .3048, m[9], m[1]])
    return out

def main():
    from towers import LIGHTS, lights
    faa = stacks(sys.argv[3]) if len(sys.argv) > 3 else []
    want = json.load(open(sys.argv[1], encoding='utf8')); to = Transformer.from_crs(4326, 3857, always_xy=True); out, left = {}, []
    for i, (lon, lat) in want.items():
        k = np.cos(np.radians(lat)); cx, cy = to.transform(lon, lat); got = []
        for s in SURVEYS:
            X, Y, Z, C, _ = fetch(s, lon - .0003, lat - .0003, lon + .0003, lat + .0003, 8)
            if len(X) < 500 or not (C == 2).any(): continue
            m = measure((X - cx) * k, (Y - cy) * k, Z - np.median(Z[C == 2])); got += [(m, s)] if m else []
        if not got: left.append(i); continue
        most = max(g[0][2] for g in got); (e, n, h, r), s = min((g for g in got if g[0][2] > .75 * most), key=lambda g: g[0][2]); # steam makes a chimney higher on one day and not on another
        out[i] = {'lon': round(float(lon + e / (111320 * k)), 6), 'lat': round(float(lat + n / 111132), 6), 'height': round(h, 1), 'r': round(r, 1), 'survey': s}
        for a, b, high, code, name in faa: # one record may stand for two side by side
            if np.hypot((a - lon) * 111320 * k, (b - lat) * 111132) < 60 and abs(h - high) < .07 * high and lights(code, h): out[i] |= {'beacons': lights(code, h), 'lights': LIGHTS[code], 'record': name}
        print(i, out[i], flush=True)
    json.dump(out, open(sys.argv[2], 'w', encoding='utf8', newline='\n'), indent=1); print(len(out), 'measured; not found:', left)

if __name__ == '__main__': main()
