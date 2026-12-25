"""Water towers for the map, from what was measured and seen of each (tanks_checked.json): writes ../static/tanks/index.json.
  python3 tanks.py
Places come from OpenStreetMap. The height and the width of each tank were measured in USGS laser surveys, and the shape and the paint were
read by eye from USGS aerial photos. `style`: L on legs, S on one column, F on a wide column, T stands on the ground, ? could not be told, which
is drawn on legs, the commonest kind here, and the card says so. `off` is how far, in
metres, the tank was found from where it is mapped: its old outline and mistaken trees are cleared that much further out."""
import json, os
HERE = os.path.dirname(os.path.abspath(__file__)); D = json.load(open(f'{HERE}/tanks_checked.json', encoding='utf8')); out = []
SHAPE = {'L': ('legs', 'Tank on legs'), 'S': ('column', 'Tank on one column'), 'F': ('wide', 'Tank on a wide column'), 'T': ('ground', 'Stands on the ground'), '?': ('legs', 'Not clear in aerial photos, so the legs are a guess')}
for t in D['tanks']:
    form, words = SHAPE[t['style']]; paint = t.get('paint', '#dfe3e2').split('/'); ft = lambda m: f'{round(m / .3048):,} ft ({round(m)} m)'
    rows = [['Height', 'About ' + ft(t['h'])], ['Tank', f"About {ft(t['r'] * 2)} across"], ['Shape', words]] + ([['Run by', t['by']]] if t.get('by') else []) + [['Drawn', 'Measured from a laser survey; details such as legs and railings are approximate']]
    out.append(dict(id=t['id'], name=t.get('name', 'Water tower'), kind='Water tower', lat=t['lat'], lon=t['lon'], height=t['h'], r=t['r'], shape=form, over=round(t['r'] * 1.12 + t.get('off', 0) + 1, 1), paint=paint[0], **({'bands': paint[1]} if len(paint) > 1 else {}), rows=rows, asOf=D['checked']))
os.makedirs(f'{HERE}/../static/tanks', exist_ok=True)
open(f'{HERE}/../static/tanks/index.json', 'w', encoding='utf8').write('{"tanks": [\n' + ',\n'.join(json.dumps(t, separators=(',', ':')) for t in out) + '\n]}\n')
open(f'{HERE}/../static/tanks/NOTICE.txt', 'w', encoding='utf8').write("""index.json is made by ../../bake/tanks.py.
Which water towers there are, their names and who runs them: OpenStreetMap, (c) OpenStreetMap contributors
(https://www.openstreetmap.org/copyright); the file is offered under the Open Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/).
Heights, widths, shapes and paint: USGS 3D Elevation Program laser surveys and USGS aerial photos (public domain).
""")
print(len(out), 'water towers')
