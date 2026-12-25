"""Towers of 300 feet or more on the map, from the FAA's Digital Obstacle File.
  towers.py <DOF.zip>     the file from https://www.faa.gov/air_traffic/flight_info/aeronav/digital_products/dof/ ; writes ../static/towers/
Heights, warning lights, markings and the date of each record are the FAA's. Where each tower stands and its shape were checked by hand
(towers_checked.json). Every record is either drawn or skipped for a reason given there; one that is neither stops the bake, so a new
file from the FAA cannot add or drop a tower unseen.
Lights are placed by the FAA's own rules for a structure's height (Advisory Circular 70/7460-1M, figures A-6 to A-16)."""
import datetime, json, os, re, sys, zipfile
HERE = os.path.dirname(os.path.abspath(__file__)); FT = 0.3048; LEAST = 300
B = json.load(open(f'{HERE}/../city.json', encoding='utf8'))['bounds']
CITY = {'RAY': 'Raytown', 'SPRINGHILL': 'Spring Hill', 'NASHUA/KANSAS CI': 'Kansas City', 'LEE SUMMIT': "Lee's Summit", "LEE'S SUMMIT": "Lee's Summit", 'SHAWNEE MISSION': 'Shawnee'}
SHAPE = {'guyed': 'Slim mast held up by wires', 'free': 'Lattice tower on its own legs', 'power line': 'Power line tower at the river', 'plant': 'Tall frame at a cement plant'}
KIND = {'guyed': 'Radio mast', 'free': 'Radio tower', 'power line': 'Power line tower', 'plant': 'Industrial tower'}
LIGHTS = {'R': 'Red, flashing at night', 'D': 'White strobes by day, red at night', 'H': 'Bright white strobes by day, red at night', 'M': 'White strobes day and night', 'S': 'Bright white strobes day and night', 'N': 'None listed', 'U': 'Not known to the FAA'}

def records(path):
    z = zipfile.ZipFile(path); out = []; day = None
    for state in ('20-KS.Dat', '29-MO.Dat'):
        for l in z.read(state).decode('latin1').splitlines():
            if 'CURRENCY DATE' in l: day = datetime.datetime.strptime(l.split('=')[1].strip(), '%m/%d/%y').date()
            if not re.match(r'\d\d-\d{6}', l): continue
            deg = lambda s: (float(s[:-10]) + float(s[-9:-7]) / 60 + float(s[-6:-1]) / 3600) * (-1 if s[-1] in 'WS' else 1)
            lat, lon = deg(l[35:47].strip()), deg(l[48:61].strip()); w = l[62:].split()
            m = re.match(r'(.{18}) (\d) (\d{5}) (\d{5}) (.) (.) (.) (.)', l[62:]);
            if not m: sys.exit(f'cannot read: {l}')
            ft = int(m[3])
            if ft < LEAST or not (B['south'] <= lat <= B['north'] and B['west'] <= lon <= B['east']): continue
            if not re.search(r'TOWER|TWR', m[1]): continue
            out.append(dict(id=l[:9], city=l[18:34].strip(), lat=lat, lon=lon, n=int(m[2]), ft=ft, light=m[5], mark=m[8], year=int(re.search(r'(\d{4})\d{3}\s*$', l)[1])))
    return out, day

def lights(code, h):
    """red, or white strobes; how many levels follows from the height, and a mast over 350 ft has lamps part way up"""
    if code not in 'RDHMS': return None
    n = 1 if h <= 350 * FT else 2 if h <= 700 * FT else 3 if h <= 1050 * FT else 4
    b = {'levels': [round(h * k / n) for k in range(1, n)], 'perMinute': 30}
    if code in 'RD' and n == 1: b['side'] = [round(h / 2)]                              # small red lamps half way up
    if code in 'DH': b['white'] = 'day'
    if code in 'MS': b['white'] = 'always'
    return b

def main(path):
    R, day = records(path); C = json.load(open(f'{HERE}/towers_checked.json', encoding='utf8')); draw, skip = C['draw'], C['skip']; out = []
    ids = {r['id'] for r in R}; new, gone = ids - set(draw) - set(skip), (set(draw) | set(skip)) - ids
    if new or gone: sys.exit(f'to be checked by hand first: new {sorted(new)}, no longer listed {sorted(gone)}')
    for r in R:
        c = draw.get(r['id'])
        if not c: continue
        h = round(r['ft'] * FT, 1); near = CITY.get(r['city'], r['city'].title()); shape = c['shape']; at = c.get('each') or [[c['lat'], c['lon']]]
        bands = c['paint'] == 'bands' if 'paint' in c else r['mark'] in 'PM' and shape != 'plant'
        loose = []                                                                         # what the drawing leaves open
        if shape == 'guyed' and 'guys' not in c: loose.append('its wires are not drawn, as where they are anchored is not known')
        if 'guys' in c: loose.append('the heights at which its wires join it are approximate')
        if c.get('rough'): loose.append('how far out its wires are anchored is approximate')
        if shape == 'plant': loose.append('a plain frame stands in for the plant around it')
        if c.get('guess'): loose.append('its width is a guess')
        if shape == 'power line': loose.append('its arms are approximate')
        if len(at) > 1: loose.append(f'the FAA gives one height for all {len(at)}')
        rows = [['Height', f"{r['ft']:,} ft ({round(h)} m)"], ['Shape', SHAPE[shape]], ['Warning lights', LIGHTS[r['light']]], ['Near', near]]
        if len(at) > 1: rows.append(['Masts', f'{len(at)} in a row'])
        if loose: rows.append(['Drawn', (lambda s: s[0].upper() + s[1:])('; '.join(loose))])
        if 'osm' in c: rows.append(['Stations', f"{c['osm']}, as named in OpenStreetMap"])
        rows += [['Position', {'laser': 'USGS laser survey', 'photo': 'USDA aerial photo of 2024'}.get(c['at'], 'OpenStreetMap')], ['FAA record', f"{r['id']}, last changed {r['year']}"], ['From', f"Federal Aviation Administration, Digital Obstacle File of {day:%B} {day.day}, {day.year}"]]
        for i, (lat, lon) in enumerate(at):
            t = {'id': r['id'] + (f'.{i + 1}' if len(at) > 1 else ''), 'name': f"{r['ft']:,} ft {'mast' if shape == 'guyed' else 'tower'}, {near}", 'kind': KIND[shape], 'lat': lat, 'lon': lon, 'height': h,
                 'antenna': 0.5 if shape in ('power line', 'plant') else round(min(12, h * 0.035), 1), 'base': c['base'], 'taper': c.get('taper', 1000000), 'top': c.get('top', c['base']), 'paint': '#6b6f72'}
            if bands: t |= {'paint': '#8a4230', 'bands': [7 if r['ft'] <= 700 else 9 if r['ft'] <= 900 else 11 if r['ft'] <= 1100 else 13, '#a5a29b']}
            for k in ('guys', 'turn', 'arms'):
                if k in c: t[k] = c[k]
            b = lights(r['light'], h)
            if b: t['beacons'] = b
            t |= {'rows': rows, 'asOf': '2026-12-24'}; out.append(t)
    out.sort(key=lambda t: (-t['height'], t['id'])); os.makedirs(f'{HERE}/../static/towers', exist_ok=True)
    with open(f'{HERE}/../static/towers/index.json', 'w', encoding='utf8', newline='\n') as f: f.write('{"faa": "' + str(day) + '", "towers": [\n' + ',\n'.join(json.dumps(t, separators=(',', ':')) for t in out) + '\n]}\n')
    print(f'{len(R)} records: {len(draw)} drawn as {len(out)} towers, {len(skip)} skipped')
if __name__ == '__main__': main(sys.argv[1])
