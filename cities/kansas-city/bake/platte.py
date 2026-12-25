"""Platte County, Missouri: what each building's lot was valued at for tax, and the county's tax districts.
  platte.py fetch <DIR>             parcels and districts from the City of Parkville's open data, into <DIR>
  platte.py bake <DIR> <TILES>      reads those and <TILES>/b/*.bin.gz; writes ../static/records/ and ../static/tax/
Owner names, mailing addresses and legal descriptions are in the source and are never asked for (see FIELDS).
Records are kept by building number within a tile, so they fit only the tiles they were baked from: the tiles' version is
written into records/meta.json, and the map shows no records on any other version. Bake again after every new set of tiles.
Needs numpy and shapely (tools/bake/requirements.txt)."""
import collections, concurrent.futures as cf, glob, gzip, hashlib, json, os, re, shutil, statistics, struct, sys, time, urllib.parse, urllib.request
HERE = os.path.dirname(os.path.abspath(__file__)); os.environ.setdefault('CITY', 'kansas-city'); sys.path.insert(0, os.path.join(HERE, '../../../tools/bake'))
API = 'https://services.arcgis.com/KP64F8Xif9MkUwD4/arcgis/rest/services/'
PARCELS, DISTRICTS, YEAR = 'Parkville_Parcels_2024', 'Tax_Districts', 2024
FIELDS = 'FID,PARCELNUM,HOUSENUM,ADDRESS,Parcel_Cla,Curr_Total,Curr_Tot_1'      # Curr_Total is appraised, Curr_Tot_1 assessed: 19% of it for homes, 32% commercial, 12% farmland
BY = 'City of Parkville and Platte County, Missouri'
RATES = json.load(open(f'{HERE}/platte-rates.json', encoding='utf8')); assert RATES['year'] == YEAR, 'rates and values must be of the same year'
HOMES = {'Residential', 'MULTI-RES', 'Ag Dwelling', 'Ag Land'}                      # the rates are all these pay; a business pays a further tax that is not among them
KIND = {'Residential': 'Residential', 'MULTI-RES': 'Multi-family residential', 'Commercial': 'Commercial', 'Industrial': 'Industrial', 'Ag Land': 'Farmland', 'Ag Dwelling': 'Farm home', 'Exempt': 'Exempt'}

def get(url, **q):
    for k in range(4):
        try:
            d = json.loads(urllib.request.urlopen(urllib.request.Request(url, data=urllib.parse.urlencode({**q, 'f': 'json'}).encode(), headers={'User-Agent': 'living-map-bake/1'}), timeout=90).read())
            if 'error' in d: raise RuntimeError(d['error'])
            return d
        except Exception as e: err = e; time.sleep(2 * k)
    sys.exit(f'{url}: {err}')
def fetch(out):
    os.makedirs(out, exist_ok=True); q = f'{API}{PARCELS}/FeatureServer/0/query'; n = get(q, where='1=1', returnCountOnly='true')['count']
    page = lambda o: get(q, where='1=1', outFields=FIELDS, outSR=4326, geometryPrecision=6, orderByFields='FID', resultOffset=o, resultRecordCount=2000)['features']
    with cf.ThreadPoolExecutor(4) as x: P = [f for l in x.map(page, range(0, n, 2000)) for f in l]
    if len({f['attributes']['FID'] for f in P}) != n: sys.exit(f'{len(P)} parcels came, {n} expected')
    D = get(f'{API}{DISTRICTS}/FeatureServer/0/query', where='1=1', outFields='TAXDISTID,CITYNAME,SCHLDISTNA,ROADDISTNA,FIREDISTNA,AMBDISTNAM', outSR=4326, geometryPrecision=6)['features']
    day = lambda l: time.strftime('%Y-%m-%d', time.gmtime(get(f'{API}{l}/FeatureServer/0')['editingInfo']['dataLastEditDate'] / 1000))
    json.dump({'parcels': P, 'districts': D, 'edited': {'parcels': day(PARCELS), 'districts': day(DISTRICTS)}}, open(f'{out}/platte.json', 'w')); print(n, 'parcels,', len(D), 'districts')

SMALL = {'Nw': 'NW', 'Ne': 'NE', 'Sw': 'SW', 'Se': 'SE'}
def street(s): return ' '.join(w if re.fullmatch(r'\d+(ST|ND|RD|TH)', w) is None else w.lower() for w in (SMALL.get(x.title(), x if re.match(r'\d', x) else x.title()) for x in re.sub(r'\s+', ' ', s or '').strip().split(' ')))
def rate(a):
    """What a district's bodies charge between them, per $100 of assessed value: [(what for, rate)]. Stops at a body with no known rate, so that no total is ever short."""
    out = []
    for k, what in (('SCHLDISTNA', 'schools'), ('CITYNAME', 'city'), ('FIREDISTNA', 'fire'), ('ROADDISTNA', 'roads'), ('AMBDISTNAM', 'ambulance')):
        n = (a[k] or '').strip()
        if n: out.append((what, sum(RATES[k][n])))
    if (a['SCHLDISTNA'] or '').strip() in RATES['college']['schools']: out.append(('community college', sum(RATES['college']['rates'])))
    return out + [('countywide', sum(map(sum, RATES['everywhere'].values())))]
def pack(q):
    out, a, b = [], 0, 0
    for lon, lat in q: y, x = round(lat * 1e5), round(lon * 1e5); out += [y - a, x - b]; a, b = y, x
    return out

def bake(src, tiles):
    import numpy as np, shapely
    from shapely import STRtree
    from geo import fwd, TILE, S, W, N, E
    log = lambda *a: print(*a, flush=True); d = json.load(open(f'{src}/platte.json')); version = json.load(open(f'{tiles}/meta.json'))['v']
    def shape(f, local=True):
        g = shapely.MultiPolygon()                                          # Esri rings: outlines and holes together, told apart by even-odd
        for r in f['geometry']['rings']:
            if len(r) >= 4: g = shapely.symmetric_difference(g, shapely.make_valid(shapely.polygons(np.column_stack(fwd(*np.array(r).T)) if local else np.array(r))))
        return g
    # ---- districts: on the map only as far as the map goes, but counted over the whole county
    A = [f['attributes'] for f in d['districts']]; zones = [shape(f) for f in d['districts']]; ztree = STRtree(zones)
    P = [f for f in d['parcels'] if f.get('geometry') and f['geometry'].get('rings')]; lots = np.array([shape(f) for f in P], dtype=object); mid = shapely.point_on_surface(lots)
    zone = np.full(len(P), -1); pi, zi = ztree.query(mid, predicate='within'); zone[pi] = zi; log('lots in no district', int((zone < 0).sum()), 'of', len(P))
    val = lambda f: round(f['attributes']['Curr_Total'] or 0); tax = lambda f: round(f['attributes']['Curr_Tot_1'] or 0); money = lambda v: f'${v / 1e9:.1f} billion' if v >= 1e9 else f'${v / 1e6:.0f} million' if v >= 1e7 else f'${v:,.0f}'
    about = lambda v: f'${v / 1e6:.1f} million' if v >= 1e6 else f'${round(v, -3):,.0f}'
    box = shapely.box(W, S, E, N); out, total = [], {}
    for z, a in enumerate(A):
        g = shapely.intersection(shapely.simplify(shape(d['districts'][z], False), 0.00004), box); polys = [p for p in shapely.get_parts(g) if p.geom_type == 'Polygon' and p.area > 1e-8]
        if not polys: continue
        t = {k: (a[k] or '').strip() for k in ('CITYNAME', 'SCHLDISTNA', 'ROADDISTNA', 'FIREDISTNA', 'AMBDISTNAM')}; own = [P[i] for i in np.flatnonzero(zone == z)]; homes = [val(f) for f in own if f['attributes']['Parcel_Cla'] == 'Residential' and val(f) >= 1000]
        parts = rate(a); total[z] = round(sum(r for _, r in parts), 4)
        full = lambda s: re.sub(r'\bFPD\b', 'Fire Protection District', s)
        rows = [['City', t['CITYNAME'] or 'Outside city limits'], ['Schools', t['SCHLDISTNA']], ['Roads', t['ROADDISTNA']], ['Fire', full(t['FIREDISTNA'])], ['Ambulance', t['AMBDISTNAM']], ['Properties', f'{len(own):,}'],
                [f'Appraised ({YEAR})', f'{money(sum(map(val, own)))} in all'], [f'Typical home ({YEAR})', f'${statistics.median(homes):,.0f} appraised' if len(homes) >= 20 else ''], [f'Tax rate ({YEAR})', f'${total[z]:.2f} for each $100 of assessed value'], ['Made up of', ', '.join(f'{w} ${r:.2f}' for w, r in parts if r)],
                [f'Raised here ({YEAR})', f'About {about(sum(map(tax, own)) * total[z] / 100)} a year in tax on land and buildings, estimated from their assessed value' if sum(map(tax, own)) * total[z] >= 1e6 else ''],
                ['Left out', 'Special assessments, credits, tax on vehicles, and the extra tax on business property'], ['From', f'{BY}; rates from the Missouri State Auditor']]
        out.append({'id': str(a['TAXDISTID']), 'name': f"Tax district {a['TAXDISTID']}", 'sub': t['CITYNAME'] or 'outside city limits', 'rows': [r for r in rows if r[1]], 'rings': [pack(r.coords) for p in polys for r in (p.exterior, *p.interiors)]})
    os.makedirs(f'{HERE}/../static/tax', exist_ok=True); out.sort(key=lambda r: int(r['id']))
    with open(f'{HERE}/../static/tax/districts.json', 'w', encoding='utf8') as f: f.write('{"asOf":"%s","districts":[\n' % d['edited']['districts'] + ',\n'.join(json.dumps(r, separators=(',', ':')) for r in out) + '\n]}\n')
    log('districts on the map', len(out))
    # ---- buildings, by the middle of their box
    def info(path):
        b = gzip.open(path).read(); assert b[:4] == b'LBT2', path
        n = struct.unpack_from('<I', b, 4)[0]; o, c, t, w = json.loads(b[8:8 + n])['s']['info']; k = c // w; raw = np.frombuffer(b, 'u1', k * w * 2, 8 + n + o).reshape(w, 2, k)
        z = raw[:, 0].astype('i4') | (raw[:, 1].astype('i4') << 8); return np.cumsum((z >> 1) ^ -(z & 1), axis=1).astype('i2').T
    tree = STRtree(lots); x0, y0, x1, y1 = shapely.total_bounds(lots); dest = f'{HERE}/../static/records'; shutil.rmtree(dest, ignore_errors=True); os.makedirs(dest); H = hashlib.sha256(); got = tot = many = 0
    def record(ix):
        fs = [P[i] for i in ix]; a = max(fs, key=val)['attributes']; r = {}; num, st = (a['HOUSENUM'] or '').strip(), street(a['ADDRESS'])
        if num.strip('0') and st: r['a'] = f'{num} {st}'
        if KIND.get(a['Parcel_Cla']): r['u'] = KIND[a['Parcel_Cla']]
        v, t = sum(map(val, fs)), sum(map(tax, fs))
        if v < 1000: return None                                           # a placeholder, not a value
        r['mv'] = v
        if t: r['v'] = [t, 0, 0]
        z = {int(zone[i]) for i in ix}; zt = total.get(next(iter(z))) if len(z) == 1 else None
        if zt and all(tax(f) and f['attributes']['Parcel_Cla'] in HOMES for f in fs): r['est'] = round(t * zt / 1000) * 10
        if len(fs) > 1: r['lots'] = len(fs)
        if zone[ix[0]] >= 0: r['td'] = str(A[zone[ix[0]]]['TAXDISTID'])
        return r
    for path in sorted(glob.glob(f'{tiles}/b/*.bin.gz')):
        tx, ty = map(int, os.path.basename(path)[:-7].split('_'))
        if (tx + 1) * TILE < x0 or tx * TILE > x1 or (ty + 1) * TILE < y0 or ty * TILE > y1: continue
        I = info(path)
        if not len(I): continue
        c = shapely.points(np.column_stack([tx * TILE + 500 + (I[:, 0].astype('f8') + I[:, 2]) / 8, ty * TILE + 500 + (I[:, 1].astype('f8') + I[:, 3]) / 8])); tot += len(c); on = collections.defaultdict(list)
        for a, b in zip(*tree.query(c, predicate='within')): on[a].append(int(b))
        recs, idx, b = [], {}, []
        for i in range(len(c)):
            k = tuple(sorted(on.get(i, []))); r = record(k) if k and k not in idx else None
            if k and k not in idx: idx[k] = len(recs) if r else -1; recs += [r] if r else []
            b.append(idx[k] if k else -1); many += len(k) > 1
        if recs: got += sum(i >= 0 for i in b); body = json.dumps({'p': recs, 'b': b}, separators=(',', ':')).encode(); H.update(body); open(f'{dest}/{tx}_{ty}.json', 'wb').write(body)
    meta = {'v': H.hexdigest()[:10], 'tiles': version, 'by': 'parcel', 'year': YEAR, 'updated': d['edited']['parcels'], 'sources': {'y': f'{BY}, values for tax year {YEAR}', 'est': f'estimated tax is the assessed value times the {YEAR} rates in the Missouri State Auditor\'s report, without special assessments or credits, and is not a bill'}, 'links': {'tax': ['Look up the bill at the county collector', 'https://plattecountycollector.com/realsearch2.php']}}
    json.dump(meta, open(f'{dest}/meta.json', 'w')); log('records on', got, 'of', tot, 'buildings;', many, 'on stacked lots;', len(os.listdir(dest)) - 1, 'tiles', sum(os.path.getsize(f) for f in glob.glob(f'{dest}/*')) >> 10, 'kB')
if __name__ == '__main__': fetch(sys.argv[2]) if sys.argv[1] == 'fetch' else bake(sys.argv[2], sys.argv[3])
