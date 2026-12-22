"""Bake cities/kansas-city/play/venues.json: places to play that OpenStreetMap lacks, picked by hand from an Overture Maps release.

    python3 cities/kansas-city/bake/venues.py cities/kansas-city/play/picks.json

picks.json is a list of checked rows: Overture's id, lat, lon and sources, with sport, name, and access, holes, courts or website where known.
Each was checked against its own site, its city or recent news before it was picked; Overture alone lists closed, private and misplaced ones.
Kept apart from play.json because the licences differ. Skips a pick when play.json already has that sport within 250 m, or its name.
"""
import json, re, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
from play import SPORTS, metres  # noqa: E402

RELEASE = '2026-12-16.0'
MORE = {'curling': ('more', 'curling club'), 'indoor_golf': ('golf', 'indoor golf'), 'paintball': ('more', 'paintball'),
        'laser_tag': ('more', 'laser tag'), 'billiards': ('more', 'pool hall')}
ACCESS = {'public': 'Open to the public', 'customers': 'For customers', 'members': 'Members only'}
plain = lambda s: re.sub(r'[^a-z0-9]', '', s.lower())


def bake(picks, places):
    """(picks, play.json rows) -> (rows, names skipped because they are already there)."""
    rows, skipped = [], []
    for p in picks:
        topic, one = (MORE.get(p['sport']) or SPORTS[p['sport']])[:2]
        kind = one[0].upper() + one[1:]
        near = 1500 if p['sport'] == 'disc_golf' else 250
        if any(q['type'] == kind and (metres(p, q) < near and (near == 250 or plain(p['name'])[:8] == plain(q['name'])[:8]) or plain(p['name']) == plain(q['name'])) for q in places + rows):
            skipped.append(p['name'])
            continue
        row = {'id': f"ov-{p['id']}", 'topic': topic, 'type': kind, 'name': p['name'], 'lat': p['lat'], 'lon': p['lon'], 'count': p.get('courts'),
               'access': ACCESS.get(p.get('access'), p.get('access')), 'holes': str(p['holes']) if p.get('holes') else None, 'website': p.get('website'), 'sources': p['sources']}
        rows.append({k: v for k, v in row.items() if v is not None})
    return sorted(rows, key=lambda r: (r['topic'], r['name'].lower())), skipped


def main():
    picks = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    play = HERE.parent / 'play'
    rows, skipped = bake(picks, json.loads((play / 'play.json').read_text(encoding='utf-8'))['places'])
    head = {'asOf': RELEASE[:10], 'from': f'Overture Maps Foundation, places theme, release {RELEASE} (https://overturemaps.org)',
            'licences': 'CDLA-Permissive-2.0, Apache-2.0 and CC0-1.0 by upstream source; see ../places/NOTICE'}
    body = ',\n'.join(json.dumps(r, ensure_ascii=False, separators=(',', ':')) for r in rows)
    (play / 'venues.json').write_text(json.dumps(head, ensure_ascii=False)[:-1] + ',"places":[\n' + body + '\n]}\n', encoding='utf-8', newline='\n')
    print(f'{len(rows)} venues; already in play.json: {skipped}')


if __name__ == '__main__':
    main()
