"""Fetch the public aerial over the land of shops, offices and works, for tools/bake/greens.py.

    CITY=kansas-city python cities/kansas-city/bake/aerial.py layers.pkl FOLDER
    CITY=kansas-city python cities/kansas-city/bake/aerial.py region.osm.pbf FOLDER   # over the shores by dams, for tools/bake/riprap.py
    CITY=kansas-city python cities/kansas-city/bake/aerial.py squares.txt FOLDER         # what tools/bake/silt.py --missing lists

Source: the USGS National Map, "free and in the public domain" (https://www.usgs.gov/faqs/what-are-terms-uselicensing-map-services-and-data-national-map). It asks for the credit
"Map services and data available from U.S. Geological Survey, National Geospatial Program.", which city.json gives. The pictures are only read for where the ground is green; none is
published. One picture at a time with a pause after each, and at the first refusal it stops. Run it again to go on where it left off. layers.pkl is what the OpenStreetMap step of the bake leaves.
"""
import json, math, os, pickle, sys, time, urllib.error, urllib.request
import numpy as np, shapely
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../tools/bake'))
import geo

URL = 'https://basemap.nationalmap.gov/arcgis/rest/services/USGSImageryOnly/MapServer/tile/{z}/{j}/{i}'
ZOOM, PAUSE, LEAST = 15, 1.2, 5000 # some 3.7 m to a pixel here; seconds between two pictures; square metres of such land for which a picture is worth fetching

def wanted(land, least=LEAST):
    """The squares of the web map, as column and row, that hold enough of the land; metres east and north."""
    m = 2 ** ZOOM; x0, y0, x1, y1 = land.bounds; lon, lat = geo.inv(np.array([x0, x1]), np.array([y0, y1])); X = lambda a: (a + 180) / 360 * m; Y = lambda b: (1 - math.asinh(math.tan(math.radians(b))) / math.pi) / 2 * m
    B = np.array([(i, j) for i in range(int(X(lon[0])), int(X(lon[1])) + 1) for j in range(int(Y(lat[1])), int(Y(lat[0])) + 1)])
    at = lambda i, j: geo.fwd(i / m * 360 - 180, np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * j / m))))); (w, s), (e, n) = at(B[:, 0], B[:, 1] + 1), at(B[:, 0] + 1, B[:, 1])
    shapely.prepare(land); return B[shapely.area(shapely.intersection(shapely.box(w, s, e, n), land)) > least].tolist()

def shores(pbf):
    from riprap import lakes
    return lakes(pbf)[3]

def listed(path):
    """Columns and rows from a file, one square a line."""
    return [tuple(map(int, l.split())) for l in open(path) if l.strip()]

def main(source, out):
    os.makedirs(out, exist_ok=True); dams = source.endswith('.pbf'); T = listed(source) if source.endswith('.txt') else wanted(shores(source) if dams else shapely.union_all([r[0] for r in pickle.load(open(source, 'rb'))['area'] if r[1] in ('commercial', 'industrial')]), 0 if dams else LEAST); new = trouble = 0
    for i, j in T:
        f = f'{out}/{ZOOM}_{i}_{j}.jpg'
        if os.path.exists(f): continue
        try: b = urllib.request.urlopen(urllib.request.Request(URL.format(z=ZOOM, i=i, j=j), headers={'User-Agent': 'map-research/1.0'}), timeout=30).read()
        except urllib.error.HTTPError as e:
            print('refused', e.code, i, j)
            if e.code in (401, 403, 429, 503): break
            trouble += 1; continue
        except OSError as e:
            trouble += 1; print('trouble', type(e).__name__); time.sleep(20)
            if trouble > 8: break
            continue
        open(f + '~', 'wb').write(b); os.rename(f + '~', f); new += 1; time.sleep(PAUSE)
    have = sum(os.path.exists(f'{out}/{ZOOM}_{i}_{j}.jpg') for i, j in T); print('fetched', new, 'trouble', trouble, 'have', have, 'of', len(T)); return have == len(T)

if __name__ == '__main__': sys.exit(0 if main(*sys.argv[1:3]) else 1)
