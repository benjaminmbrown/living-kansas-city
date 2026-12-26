# /// script
# requires-python = ">=3.11"
# dependencies = ["shapely>=2"]
# ///
"""Homes associations, for the layer of that name and for the cards of subdivisions and complexes.

    uv run cities/kansas-city/bake/hoas.py            static/hoas/kcmo.json, from the city's registered associations
    uv run cities/kansas-city/bake/hoas.py cards      static/names/d/*.json, from hoa_sites.json and pictures.json; run it again after details.py

The city's list (data.kcmo.org, pvda-3rmd) holds Kansas City, Missouri associations that registered with it. Only a group's name, status, website,
date and ground are asked for, never who runs it or how to reach them. The list is old, and so are many of its websites: each address is asked
for once, after the site's robots.txt, and the answer kept in websites.json; `"drop": "why"` there takes a wrong one out. hoa_sites.json holds
the pages of associations found by looking for a place by name, each read and seen to be about that place.
"""
import concurrent.futures, datetime, json, re, sys, urllib.error, urllib.parse, urllib.request, urllib.robotparser
from pathlib import Path

BAKE = Path(__file__).parent; CITY = BAKE.parent; AGENT = 'open-data-client/1.0'; SITES = BAKE / 'websites.json'
LIST = 'https://data.kcmo.org/resource/pvda-3rmd.json?' + urllib.parse.urlencode({'$select': 'organizationid,grouptitle,status,groupwebsite,datechange,the_geom', '$where': "grouptype='Homes Association'", '$limit': 1000, '$order': 'objectid'})


def ask(url, n=200_000):
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent': AGENT, 'Accept': 'text/html,*/*'}), timeout=12) as r: return r.status, r.geturl(), r.read(n).decode('utf-8', 'replace')


def allowed(url):
    p = urllib.robotparser.RobotFileParser()
    try: p.parse(ask(urllib.parse.urljoin(url, '/robots.txt'))[2].splitlines())
    except urllib.error.HTTPError as e: return e.code not in (401, 403)
    return all(p.can_fetch(a, url) for a in (AGENT, 'ClaudeBot', 'anthropic-ai'))


def look(url):
    r = {'checked': datetime.date.today().isoformat()}
    try:
        if not allowed(url): return url, {**r, 'ok': False, 'status': 0, 'error': 'robots.txt'}
        status, final, body = ask(url); t = re.search(r'<title[^>]*>(.*?)</title>', body, re.I | re.S)
        r.update(ok=True, status=status, final=final, title=' '.join(t[1].split())[:120] if t else '')
    except urllib.error.HTTPError as e: r.update(ok=False, status=e.code)
    except Exception as e: r.update(ok=False, status=0, error=type(e).__name__)
    return url, r


def layer():
    import shapely, shapely.geometry
    from golf import pack
    rows = json.loads(ask(LIST, 50_000_000)[2]); seen = json.loads(SITES.read_text(encoding='utf-8'))
    site = lambda r: (lambda w: (w.get('url') if isinstance(w, dict) else w) or '')(r.get('groupwebsite')).strip()
    want = sorted({site(r) for r in rows if re.match(r'https?://[^\s@]+\.[^\s@]+$', site(r))} - set(seen))
    with concurrent.futures.ThreadPoolExecutor(6) as ex: seen.update(ex.map(look, want))
    SITES.write_text(json.dumps(dict(sorted(seen.items())), indent=1, ensure_ascii=False) + '\n', encoding='utf-8')
    out, ids, linked, no_ground = [], set(), 0, 0
    for i, r in enumerate(rows):
        if not r.get('the_geom') or not r.get('grouptitle'): no_ground += 1; continue
        g = shapely.make_valid(shapely.geometry.shape(r['the_geom'])); polys = [p for p in (g.geoms if hasattr(g, 'geoms') else [g]) if p.geom_type == 'Polygon']
        if not polys: no_ground += 1; continue
        id_ = f"hoa-{r.get('organizationid') or i}"; id_ = id_ if id_ not in ids else f'{id_}-{i}'; ids.add(id_); area = shapely.transform(g, lambda p: p * [86505, 111017]).area / 4046.86
        d = {'id': id_, 'name': ' '.join(r['grouptitle'].split()), 'sub': 'homes association', 'rows': [['Area', f'About {round(area):,} acres']] + ([['Status', f"{r['status']} when the city last listed it"]] if r.get('status') else []) + ([['Outline drawn or changed', r['datechange'][:4]]] if r.get('datechange') else []), 'rings': [pack([(c[1], c[0]) for c in q.coords]) for p in polys for q in [p.exterior, *p.interiors]]}
        w = seen.get(site(r))
        if w and w.get('ok') and not w.get('drop'): d['web'] = w['final'] if w['final'].startswith('https:') else site(r); linked += 1
        out.append((area, d))
    meta = json.loads(ask('https://data.kcmo.org/api/views/pvda-3rmd.json', 5_000_000)[2]); day = datetime.datetime.fromtimestamp(meta['rowsUpdatedAt'], datetime.timezone.utc).date().isoformat()
    f = CITY / 'static' / 'hoas' / 'kcmo.json'; f.parent.mkdir(exist_ok=True)
    f.write_text('{"asOf":%s,"districts":[%s]}\n' % (json.dumps(day), ',\n'.join(json.dumps(d, ensure_ascii=False, separators=(',', ':')) for _, d in sorted(out, key=lambda x: x[0]))), encoding='utf-8')
    print(f'{len(rows)} associations, {len(out)} written, {no_ground} without ground; {linked} with a website that answers; list of {day}; {f.stat().st_size // 1024} KB')
    for u in sorted({site(r) for r in rows if site(r)}): print(' ', u, '->', {k: v for k, v in seen.get(u, {'not an address': True}).items() if k in ('ok', 'status', 'final', 'title', 'error', 'drop')})


def cards():
    places = json.loads((BAKE / 'hoa_sites.json').read_text(encoding='utf-8'))['places']; left = set(places)
    pictures = json.loads((BAKE / 'pictures.json').read_text(encoding='utf-8')); name = {r[4]: r[0] for r in json.loads((CITY / 'static' / 'names' / 'index.json').read_text(encoding='utf-8'))}
    for f in sorted((CITY / 'static' / 'names' / 'd').glob('*_*.json')):
        d = json.loads(f.read_text(encoding='utf-8')); was = json.dumps(d)
        for k, v in d.items():
            v.pop('a', None)
            if k in places: v['a'] = places[k]; left.discard(k)
            p = pictures.get(f"{name.get(k)}|{v.get('t') or ''}")
            if p: v['p'] = p
            else: v.pop('p', None)
        if json.dumps(d) != was: f.write_text(json.dumps(d, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'{len(places) - len(left)} cards of {len(places)} given a page', sorted(left) or '')


if __name__ == '__main__': cards() if sys.argv[1:] == ['cards'] else layer()
