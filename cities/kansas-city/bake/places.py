# /// script
# requires-python = ">=3.10"
# dependencies = ["duckdb>=1.1"]
# ///
"""Bake cities/kansas-city/places/places.json from one Overture Maps release.

    uv run cities/kansas-city/bake/places.py --release 2026-12-16.0 --osm .geo/kansas-city/osm/region.osm.pbf
    uv run cities/kansas-city/bake/places.py --recheck --osm ...   # apply FOUND_CLOSED and the OpenStreetMap check to the
                                                                   # list already in the repo, asking no website anything

Release names are listed at https://stac.overturemaps.org/catalog.json (Overture keeps only recent ones). Reads the public
S3 copy with DuckDB. Keeps three visitor topics, businesses only, and prints how many rows each rule dropped.
No phone numbers, emails or social handles are read.

A place is kept when: confidence >= 0.8; operating_status is "open"; its upstream record was updated in the year before
the release; it has a street address; it is inside the city bounds in Missouri or Kansas; it is not an obvious wrong
category (NOT_THE_TOPIC) or a place found closed by hand (FOUND_CLOSED); and it is not known only from business
registration records with no website (those addresses can be someone's home). Copies of one place are then merged, a place
with no website is kept only when it is a chain's shop (the rest proved much less reliable), and a
place is dropped when its website no longer answers, is a parked domain, or now redirects to an unrelated domain (one
request per host; any HTTP status counts as an answer; a silent host shared by several places is left alone, as that is
more likely our network than all of them closing). A lapsed hosting page only loses the link. So the bake calls several
hundred business websites once each and takes a few minutes.

Last, a place must also be on OpenStreetMap: a mapped cafe, restaurant, brewery or shop of the same name within 250 m, edited
in the last three calendar years. The two maps are made separately, so a place both show is far more likely to be there. Of
the 593 places before this rule about 1 in 5 could not be confirmed open; of 40 drawn at random after it, 39 were judged
open and 1 closed (checked 2026-12-22, about half of them from third-party pages). It also loses real places OpenStreetMap lacks.
OpenStreetMap only decides what stays; nothing from it is written to the file.
"""
import argparse, json, math, re, sys, urllib.error, urllib.request
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime, timezone
from difflib import SequenceMatcher
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'tools' / 'bake'))

CITY = Path(__file__).resolve().parent.parent
MIN_CONFIDENCE = 0.8
MAX_PER_TOPIC = 700
TOPICS = {
    'barbecue_restaurant': ('bbq', 'Barbecue'),
    'coffee_shop': ('coffee', 'Coffee shop'), 'cafe': ('coffee', 'Cafe'), 'coffee_roastery': ('coffee', 'Coffee roaster'),
    'brewery': ('drinks', 'Brewery'), 'winery': ('drinks', 'Winery'), 'distillery': ('drinks', 'Distillery'),
}
# Rows filed under a topic that are not somewhere to visit for it: equipment makers, gas stations, delivery-only brands,
# trucks and caterers with no dining room.
NOT_THE_TOPIC = re.compile(r'wingstreet|barbecue systems|food stop|food truck|throwers catering|headquarters|brewing supply|'
                           r'vending|coffee (services?|systems|equipment)|farmer brothers|bus tours|wine international|mobile cafe|barnes & noble', re.I)
# Overture still marks these open; a check of the business's own site or local news said otherwise. (name, street number)
FOUND_CLOSED = {
    ("dunkin'", '10143'): 'another restaurant is taking over the space (local news), 2026-12-22',
    ('gates bar b-q', '1026'): 'listed as closed by a review directory, 2026-12-21',
    ("joe's kansas city bbq of olathe", '1455'): 'not a Joe\'s address; the company lists its Olathe restaurant on Strang Line Road, 2026-12-21',
    ('harp barbecue', '6633'): 'moved to Overland Park (local news), 2026-12-21',
    ('three little pigs barbeque', '2450'): 'listed as permanently closed by several directories, 2026-12-21',
    ('z and m twisted vines wines and winery', '620'): 'the company announced it would shut by 2026-01-01, 2026-12-21',
    ('jon russells bbq', '12094'): 'the building is now Harp Barbecue (local news), 2026-12-21',
    ("winslow's bbq", '20'): 'listed as closed by several directories, 2026-12-21',
    ('the roasterie', '1301'): 'listed as closed by a review directory, 2026-12-21',
    ('rw bbq & soul food cuisine', '6020'): 'website expired and listed as temporarily closed, 2026-12-21',
}
LAPSED = re.compile(r'website expired|account suspended', re.I)  # unpaid hosting: busy, open places let this happen
PARKED = re.compile(r'domain (is |may be )?(for sale|expired)|buy this domain|expireddomains|parked (free|domain)|slot gacor', re.I)
# Hosts a business's link may rightly lead to or from: the redirect says nothing about the business.
PLATFORMS = {'facebook.com', 'instagram.com', 'linktr.ee', 'toasttab.com', 'square.site', 'wixsite.com', 'godaddysites.com',
             'google.com', 'clover.com', 'spoton.com', 'myshopify.com', 'hyatt.com'}
# Directory and dead hosts: a link there is not the business's website.
NOT_A_WEBSITE = ('mapquest.com', 'groupon.com', 'chamberofcommerce.com', 'citysearch.com', 'yelp.com', 'yellowpages.com',
                 'business.site', 'conocophillips.com', 'hmshost.com')  # government sites (.gov) are dropped too
FILLER = re.compile(r"\b(the|llc|inc|co|company|kc|kansas city|bbq|bar[- ]?b[- ]?q(ue)?|barbecue|barbeque|coffee|cafe|brewing|brewery|"
                    r"winery|distillery|and)\b")


def website(urls):
    for url in urls or []:
        parts = urlsplit(str(url).strip())
        host = parts.netloc.lower().removeprefix('www.')
        if parts.scheme not in ('http', 'https') or not host or host.endswith('.gov') or any(host == d or host.endswith('.' + d) for d in NOT_A_WEBSITE):
            continue
        query = urlencode([(k, v) for k, v in parse_qsl(parts.query) if not re.match(r'utm_|y_source|olonwp|fbclid|gclid', k)])
        return urlunsplit((parts.scheme, parts.netloc.lower(), parts.path, query, ''))
    return None


def core(name):
    s = re.sub(r"['’.]", '', name.lower())
    stripped = FILLER.sub(' ', re.sub(r'[^a-z0-9 -]+', ' ', s))
    return re.sub(r'[^a-z0-9]+', '', stripped) or re.sub(r'[^a-z0-9]+', '', s)


def street(address):
    """'1840 NW Chipman Rd, Ste 4' -> '1840 chipman': enough to tell that two records give the same door."""
    words = [w for w in re.sub(r'[^a-z0-9 ]+', ' ', address.lower()).split() if w not in ('n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw')]
    return ' '.join(words[:2])


def metres(a, b):
    return math.hypot((a['lon'] - b['lon']) * math.cos(math.radians(a['lat'])), a['lat'] - b['lat']) * 111_200


def same_place(a, b):
    if a['topic'] != b['topic']:
        return False
    near, door = metres(a, b), street(a['street']) == street(b['street'])
    if not door and near > 120:
        return False
    x, y = core(a['name']), core(b['name'])
    alike = x == y or (min(len(x), len(y)) >= 5 and (x.startswith(y) or y.startswith(x))) or SequenceMatcher(None, x, y).ratio() >= 0.85
    return alike and (near <= 250 or door and near <= 600)


def pick(rows, bounds, released):
    """Raw Overture rows -> (places, Counter of dropped rows by reason)."""
    dropped, kept = Counter(), []
    for r in rows:
        topic = TOPICS.get(r['primary_cat'])
        name = ' '.join(str(r['name'] or '').split())
        addr = (r['addresses'] or [{}])[0] or {}
        line = ' '.join(str(addr.get('freeform') or '').split()).rstrip(' ,')
        region = str(addr.get('region') or '').removeprefix('US-')
        datasets = sorted({s['dataset'] for s in r['sources'] or [] if not s['dataset'].startswith('Overture')})
        url = website(r['websites'])
        # AllThePlaces names a chain's shop after its corner ("103rd & Metcalf"): the sign on the door is the brand.
        if 'AllThePlaces' in datasets and r.get('brand'):
            name = r['brand']
        updated = [str(s['update_time'])[:10] for s in r['sources'] or []
                   if not s['dataset'].startswith('Overture') and s.get('update_time')]
        why = ('not a topic' if not topic else 'no name' if not name else
               'low confidence' if (r['confidence'] or 0) < MIN_CONFIDENCE else
               'not marked open' if r['operating_status'] != 'open' else
               'record over a year old' if updated and (released - date.fromisoformat(max(updated))).days > 365 else
               'no street address' if not re.match(r'\d', line) or re.search(r'\b(apt|lot|po box)\b', line, re.I) else
               'outside the map' if region not in ('MO', 'KS') or not (bounds['south'] <= r['lat'] <= bounds['north'] and bounds['west'] <= r['lon'] <= bounds['east']) else
               'not the topic' if NOT_THE_TOPIC.search(name) else
               'found closed' if (name.lower(), line.split()[0]) in FOUND_CLOSED else
               'registration record only' if datasets == ['BrightQuery'] and not url else None)
        if why:
            dropped[why] += 1
            continue
        place = {'id': r['id'], 'topic': topic[0], 'category': topic[1], 'name': name, 'street': line,
                 'address': ', '.join(p for p in (line, addr.get('locality'), region) if p),
                 'lat': round(r['lat'], 5), 'lon': round(r['lon'], 5), 'sources': datasets or ['Overture'],
                 'confidence': r['confidence'], 'chain': bool(r.get('brand'))}
        if url:
            place['website'] = url
        kept.append(place)
    out = []
    # best record first, so it is the one that survives a merge
    for p in sorted(kept, key=lambda p: (-p['confidence'], 'website' not in p, -len(p['sources']), p['id'])):
        twin = next((q for q in out if same_place(p, q)), None)
        if twin:
            dropped['duplicate'] += 1
            if 'website' in p:
                twin.setdefault('website', p['website'])
            twin['chain'] = twin['chain'] or p['chain']
            continue
        out.append(p)
    listed = len(out)
    out = [p for p in out if 'website' in p or p['chain']]
    if listed > len(out):
        dropped['no website, not a chain'] = listed - len(out)
    for p in out:
        del p['street'], p['confidence'], p['chain']
    return sorted(out, key=lambda p: (p['topic'], p['name'].lower(), p['id'])), dropped


def domain(netloc):
    return '.'.join(netloc.lower().split(':')[0].split('.')[-2:])


def look(url):
    """(final url, page title) once something answers, with or without "www."; None when nothing does."""
    parts = urlsplit(url)
    other = parts.netloc[4:] if parts.netloc.startswith('www.') else 'www.' + parts.netloc
    for u in (url, urlunsplit(parts._replace(netloc=other))):
        try:
            try:
                r = urllib.request.urlopen(u, timeout=20)
            except urllib.error.HTTPError as e:
                r = e
            with r:
                page = r.read(200_000).decode('utf-8', 'replace')
                title = re.search(r'<title[^>]*>(.*?)</title>', page, re.S | re.I)
                return r.url, ' '.join(title.group(1).split()) if title else ''
        except Exception as e:  # any transport failure; a certificate the host presents still means someone is there
            if 'CERTIFICATE' in str(e).upper():
                return u, ''
    return None


def verdict(url, seen):
    """(drop the place or only its link, why) when a business's website says something is wrong, else None."""
    if seen is None:
        return 'place', 'no answer'
    final, title = seen
    if PARKED.search(title):
        return 'place', f'domain parked: {title[:60]}'
    a, b = domain(urlsplit(url).netloc), domain(urlsplit(final).netloc)
    x, y = (d.split('.')[0].replace('-', '') for d in (a, b))
    # splitlog.coffee -> splitlogcoffee.shop is the same business under a new name
    if a != b and a not in PLATFORMS and b not in PLATFORMS and not (x in y or y in x):
        return 'place', f'now redirects to {b}'
    if LAPSED.search(title):
        return 'link', title[:60]
    return None


def drop_dead_sites(places, check=look):
    urls = {}
    for p in places:
        if 'website' in p:
            urls.setdefault(urlsplit(p['website']).netloc, []).append(p['website'])
    first = {host: min(found) for host, found in urls.items()}
    with ThreadPoolExecutor(8) as pool:
        seen = dict(zip(first, pool.map(check, first.values())))
    bad = {}
    for host, url in first.items():
        why = verdict(url, seen[host])
        # one page of a chain says nothing about its other shops, so only a silent host counts there
        # several shops behind one silent host, or one page of a chain, say nothing about each shop
        if why and len(urls[host] if why[1] == 'no answer' else set(urls[host])) == 1:
            bad[host] = why
    for host, (what, why) in sorted(bad.items()):
        print(f'  drop {what}: {host}: {why}')
    kept = []
    for p in places:
        what = bad.get(urlsplit(p.get('website', '')).netloc, (None,))[0]
        if what == 'link':
            del p['website']
        if what != 'place':
            kept.append(p)
    return kept


OSM_KEYS = ('amenity', 'shop', 'craft', 'tourism', 'microbrewery')


def alike(a, b):
    x, y = core(a), core(b)
    return x == y or (min(len(x), len(y)) >= 5 and (x.startswith(y) or y.startswith(x))) or SequenceMatcher(None, x, y).ratio() >= 0.85


def read_osm(path, b):
    """[(name, lat, lon, year of last edit)] for every named shop, restaurant, craft or sight in use."""
    from osm_cut import cut
    out = []
    # a little beyond the map: a place at its edge may be drawn just outside
    nodes, ways, _ = cut([path], (b['south'] - 0.01, b['west'] - 0.01, b['north'] + 0.01, b['east'] + 0.01), [*OSM_KEYS, '@'])
    for at, t in [([(x, y)], t) for x, y, t in nodes.values()] + [(p, t) for _, p, t in ways.values()]:
        name = t.get('name') or t.get('brand')
        if name:
            out.append((name, sum(p[1] for p in at) / len(at), sum(p[0] for p in at) / len(at), datetime.fromtimestamp(t['@'], timezone.utc).year))
    return out


def on_osm(places, mapped, year, checked=None):
    """The places a second, separately made map also shows, with an edit in `year` or the three years before it.
    `checked` {id: {open, set}} was settled by hand and wins either way."""
    checked = checked or {}
    grid = {}
    for m in mapped:
        if m[3] >= year - 3:
            grid.setdefault((round(m[1] * 200), round(m[2] * 200)), []).append(m)
    def shown(p):
        i, j = round(p['lat'] * 200), round(p['lon'] * 200)
        return any(metres(p, {'lat': m[1], 'lon': m[2]}) <= 250 and alike(p['name'], m[0])
                   for a in (-1, 0, 1) for b in (-1, 0, 1) for m in grid.get((i + a, j + b), ()))
    # a None in `set` takes the field away, such as a web address that now belongs to someone else
    return [{k: v for k, v in {**p, **checked.get(p['id'], {}).get('set', {})}.items() if v is not None} for p in places if (checked[p['id']]['open'] if p['id'] in checked else shown(p))]


def fetch(release, b):
    import duckdb
    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; SET s3_region='us-west-2';")
    cats = ','.join(f"'{c}'" for c in TOPICS)
    cur = con.execute(f"""
        SELECT id, names.primary AS name, taxonomy.primary AS primary_cat, confidence, operating_status, websites, addresses, sources,
               brand.names.primary AS brand,
               (bbox.ymin + bbox.ymax) / 2 AS lat, (bbox.xmin + bbox.xmax) / 2 AS lon
        FROM read_parquet('s3://overturemaps-us-west-2/release/{release}/theme=places/type=place/*')
        WHERE bbox.xmin BETWEEN {b['west']} AND {b['east']} AND bbox.ymin BETWEEN {b['south']} AND {b['north']}
          AND taxonomy.primary IN ({cats})""")
    names = [d[0] for d in cur.description]
    return [dict(zip(names, row)) for row in cur.fetchall()]


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--release', help='e.g. 2026-12-16.0')
    ap.add_argument('--recheck', action='store_true', help='start from the list in the repo instead of a release')
    ap.add_argument('--osm', required=True, help='an OpenStreetMap extract (.osm.pbf) that covers the city')
    args = ap.parse_args()
    out = CITY / 'places' / 'places.json'
    had = json.loads(out.read_text(encoding='utf-8')) if args.recheck else None
    release = had['release'] if had else args.release or ''
    if not re.fullmatch(r'\d{4}-\d{2}-\d{2}\.\d+', release):
        sys.exit('--release looks like 2026-12-16.0')
    bounds = json.loads((CITY / 'city.json').read_text(encoding='utf-8'))['bounds']
    if had:
        rows, dropped = had['places'], Counter()
        places = [p for p in rows if (p['name'].lower(), p['address'].split()[0]) not in FOUND_CLOSED]
        dropped['found closed'] = len(rows) - len(places)
    else:
        rows = fetch(release, bounds)
        places, dropped = pick(rows, bounds, date.fromisoformat(release[:10]))
        listed = len(places)
        places = drop_dead_sites(places)
        dropped['website gone'] = listed - len(places)
    listed = len(places)
    # places/checked.json: found open or not at that address by the business's own site, local news or a dated listing
    checked = json.loads((CITY / 'places' / 'checked.json').read_text(encoding='utf-8'))
    places = on_osm(places, read_osm(args.osm, bounds), int(release[:4]), checked)
    dropped['not on OpenStreetMap lately'] = listed - len(places)
    count = Counter(p['topic'] for p in places)
    print(f'{len(rows)} rows in the topic categories; dropped {dict(dropped.most_common())}')
    print(f'kept {len(places)}: {dict(count)}')
    if not places or max(count.values()) > MAX_PER_TOPIC:
        sys.exit(f'not written: a topic is empty or over {MAX_PER_TOPIC}; tighten the rules')
    head = {'release': release, 'from': 'Overture Maps Foundation, places theme (https://overturemaps.org)',
            'licences': 'CDLA-Permissive-2.0, Apache-2.0 and CC0-1.0 by upstream source; see NOTICE beside this file'}
    body = ',\n'.join(json.dumps(p, ensure_ascii=False, sort_keys=True, separators=(',', ':')) for p in places)
    out.parent.mkdir(exist_ok=True)
    out.write_text(json.dumps(head, ensure_ascii=False)[:-1] + ',"places":[\n' + body + '\n]}\n', encoding='utf-8', newline='\n')
    print(f'wrote {out} ({out.stat().st_size // 1024} KB)')


if __name__ == '__main__':
    main()
