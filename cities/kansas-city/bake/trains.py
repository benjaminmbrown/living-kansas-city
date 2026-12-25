"""Made-up freight trains on the real main lines: routes from one edge of the map to another, and a timetable that repeats.
  uv run --with osmium --with numpy --with pyproj --with shapely python trains.py kansas.osm.pbf missouri.osm.pbf     (CITY and PYTHONPATH=tools/bake set; writes ../static/trains/)
Routes keep to main track, turn only as a train can and prefer the right-hand one of two tracks. In the timetable no two trains are ever at
the same point of the track at once, so they neither meet head on nor run through each other. Only the track is real."""
import bisect, collections, datetime, heapq, json, math, os, random, sys
import osmium, geo
HERE = os.path.dirname(os.path.abspath(__file__)); B = json.load(open(f'{HERE}/../city.json', encoding='utf8'))['bounds']
IN = lambda lon, lat: B['west'] < lon < B['east'] and B['south'] < lat < B['north']
class Ways(osmium.SimpleHandler):
    def __init__(s): super().__init__(); s.w = {}
    def way(s, w):
        if w.tags.get('railway') != 'rail': return
        try: c = [(n.ref, n.lon, n.lat) for n in w.nodes]
        except osmium.InvalidLocationError: return
        if any(IN(x, y) for _, x, y in c): s.w[w.id] = dict(c=c, t=dict((k.k, k.v) for k in w.tags))
M = .44704   # miles an hour in metres a second
H = Ways()
for f in sys.argv[1:]: H.apply_file(f, locations=True, idx='sparse_mem_array')
P = {}; LL = {}; adj = collections.defaultdict(list); info = {}; deck = {}
for w in H.w.values():
    t = w['t']; br = t.get('bridge', 'no') != 'no'
    if t.get('service') in ('yard', 'spur') or t.get('usage') == 'industrial' or t.get('tunnel', 'no') != 'no': continue
    cost = {'crossover': 3, 'siding': 2.5}.get(t.get('service'), 1) * (1 if t.get('usage') == 'main' else 1.4)
    v = t.get('maxspeed', '25 mph').split()[0]; v = float(v) if v.isdigit() else 25
    for n, x, y in w['c']: e, k = geo.fwd(x, y); P[n] = (float(e), -float(k), IN(x, y)); LL[n] = (y, x)
    along = [0]
    for a, b in zip(w['c'], w['c'][1:]): along.append(along[-1] + math.dist(P[a[0]][:2], P[b[0]][:2]))
    for j, ((a, xa, ya), (b, xb, yb)) in enumerate(zip(w['c'], w['c'][1:])):
        if not (IN(xa, ya) or IN(xb, yb)) or math.dist(P[a][:2], P[b][:2]) < .01: continue
        adj[a].append(b); adj[b].append(a); info[a, b] = info[b, a] = (math.dist(P[a][:2], P[b][:2]), cost, v, br, t.get('operator', '?'))
        if br: deck[a, b] = (along[j], along[j + 1], along[-1]); deck[b, a] = (along[j + 1], along[j], along[-1])
T = [n for n in adj if not P[n][2] and len(adj[n]) == 1]
# is there a second track close by on the right? then the train belongs over there
G=collections.defaultdict(list)
for (a,b) in info:
    if a<b:
        m=((P[a][0]+P[b][0])/2,(P[a][1]+P[b][1])/2); n=max(1,int(info[a,b][0]//40))
        for k in range(n+1): q=(P[a][0]+(P[b][0]-P[a][0])*k/n,P[a][1]+(P[b][1]-P[a][1])*k/n); G[int(q[0]//40),int(q[1]//40)].append((a,b))
def right(a,b):
    ax,az=P[a][:2]; bx,bz=P[b][:2]; L=info[a,b][0]; tx,tz=(bx-ax)/L,(bz-az)/L; mx,mz=(ax+bx)/2,(az+bz)/2
    for i in(-1,0,1):
        for j in(-1,0,1):
            for c,d in G.get((int(mx//40)+i,int(mz//40)+j),()):
                if c in(a,b) or d in(a,b): continue
                cx,cz=P[c][:2]; dx,dz=P[d][:2]; l=math.dist((cx,cz),(dx,dz)); ux,uz=(dx-cx)/l,(dz-cz)/l
                if abs(tx*ux+tz*uz)<.97: continue
                s=(mx-cx)*ux+(mz-cz)*uz
                if not -5<=s<=l+5: continue
                off=(cx+ux*s-mx)*-tz+(cz+uz*s-mz)*tx   # right of travel, z south
                if 3<off<14: return True
    return False
R={k:right(*k) for k in info}
def turn(a,b,c):
    u=(P[b][0]-P[a][0],P[b][1]-P[a][1]); v=(P[c][0]-P[b][0],P[c][1]-P[b][1]); return math.degrees(math.acos(max(-1,min(1,(u[0]*v[0]+u[1]*v[1])/(math.hypot(*u)*math.hypot(*v))))))
def tree(src):
    D={}; q=[(0,src,adj[src][0],None)]; prev={}
    while q:
        d,a,b,p=heapq.heappop(q)
        if (a,b) in D: continue
        D[a,b]=d; prev[a,b]=p
        for c in adj[b]:
            if c==a or (b,c) in D or turn(a,b,c)>28: continue
            L,k,*_=info[b,c]; heapq.heappush(q,(d+L*k*(1.35 if R[b,c] else 1),b,c,(a,b)))
    return D,prev
C=[]
for s in T:
    D,pv=tree(s)
    for e in T:
        if e==s: continue
        k=(adj[e][0],e)
        if k in D:
            r=[]; x=k
            while x: r.append(x); x=pv[x]
            r=r[::-1]; L=sum(info[x][0] for x in r); st=math.dist(P[s][:2],P[e][:2])
            if L>12000 and L<2.2*st+4000: C.append((r,L,D[k]))
print(len(C),'possible routes'); allL=sum(v[0] for k,v in info.items() if k[0]<k[1]); used=collections.Counter(); pick=[]
while C and len(pick)<34:
    best=max(C,key=lambda c:sum(info[x][0]*(1 if not used[frozenset(x)] else .0) for x in c[0])/ (c[2]/c[1])**2); g=sum(info[x][0] for x in best[0] if not used[frozenset(x)])
    if g<3500: break
    pick.append(best); C.remove(best); 
    for x in best[0]: used[frozenset(x)]+=1
print(len(pick),'routes cover',round(sum(info[tuple(x)][0] for x in used)/1000),'of',round(allL/1000),'km')

R = [[x[0] for x in r] + [r[-1][1]] for r, _, _ in pick]; I = [[info[x][2:4] for x in r] for r, _, _ in pick]
def times(r,inf,f=.72,a=.07):
    s=[0]; 
    for x,y in zip(r,r[1:]): s.append(s[-1]+math.dist(P[x][:2],P[y][:2]))
    v=[max(6,min(22,i[0]*M*f)) for i in inf]; v=[v[0]]+[min(p,q) for p,q in zip(v,v[1:])]+[v[-1]]
    for o in(range(1,len(v)),range(len(v)-2,-1,-1)):
        for k in o:
            j=k-1 if o.step>0 else k+1; v[k]=min(v[k],math.sqrt(v[j]**2+2*a*abs(s[k]-s[j])))
    t=[0]
    for k in range(1,len(s)): t.append(t[-1]+2*(s[k]-s[k-1])/(v[k]+v[k-1]))
    return s,t
RT=[times(r,i) for r,i in zip(R,I)]
# where one line passes over another the drawn deck is too low to clear a train, so those places, and tracks that crowd each other, are kept to one train at a time as well
OVER = collections.defaultdict(list); EDGES = {tuple(sorted(e)) for r in R for e in zip(r, r[1:])}
def meets(a, b, c, d):
    (x, y), (p, q), (u, v), (w, z) = (P[n][:2] for n in (a, b, c, d)); D = (p - x) * (z - v) - (q - y) * (w - u)
    if abs(D) > 1e-9:
        m, n = ((u - x) * (z - v) - (v - y) * (w - u)) / D, ((u - x) * (q - y) - (v - y) * (p - x)) / D
        if 0 <= m <= 1 and 0 <= n <= 1: return [(m, n)]
    out = []   # or tracks drawn so close side by side that trains would touch
    for flip, (g, h, i, j, k, l) in ((0, (x, y, u, v, w, z)), (0, (p, q, u, v, w, z)), (1, (u, v, x, y, p, q)), (1, (w, z, x, y, p, q))):
        e = min(1, max(0, ((g - i) * (k - i) + (h - j) * (l - j)) / ((k - i) ** 2 + (l - j) ** 2)))
        if math.dist((g, h), (i + (k - i) * e, j + (l - j) * e)) < 3.3: o = float((g, h) in ((p, q), (w, z))); out.append((e, o) if flip else (o, e))
    return out
CELLS = collections.defaultdict(set)
for a, b in EDGES:
    (x, y), (p, q) = P[a][:2], P[b][:2]; m = max(1, math.ceil(math.dist((x, y), (p, q)) / 8))
    for k in range(m + 1):
        for i in (-4, 4):
            for j in (-4, 4): CELLS[int((x + (p - x) * k / m + i) // 40), int((y + (q - y) * k / m + j) // 40)].add((a, b))
for cell in CELLS.values():
    near = sorted(cell)
    for i, e in enumerate(near):
        for f in near[i + 1:]:
            if set(e) & set(f) or any(o[0][:2] == (e, f) for o in OVER[e]): continue
            for j, m in enumerate(meets(*e, *f)): OVER[e].append(((e, f, j), m[0])); OVER[f].append(((e, f, j), m[1]))
print(sum(len(v) for v in OVER.values()) // 2, 'places where lines cross or crowd each other')
def occ(k, L, margin=40, room=80):
    """when a train on route k holds each point: from `room` metres before its front gets there until as far past its last car, as tracks run close beside a switch"""
    s, t = RT[k]; at = [(n, s[j]) for j, n in enumerate(R[k])] + [(who, s[j] + (s[j + 1] - s[j]) * (u if a < b else 1 - u)) for j, (a, b) in enumerate(zip(R[k], R[k][1:])) for who, u in OVER.get(tuple(sorted((a, b))), ())]
    def when(q):
        if q <= 0: return q / 12
        if q >= s[-1]: return t[-1] + (q - s[-1]) / 12
        i = bisect.bisect_right(s, q) - 1; return t[i] + (t[i + 1] - t[i]) * (q - s[i]) / (s[i + 1] - s[i])
    return [(n, when(q - room) - margin / 2, when(q + L + room) - when(q - room) + margin) for n, q in at]
OCC={(k,L):occ(k,L) for k in range(len(R)) for L in(900,1300,1700)}
def solve(PER,tries,seed):
    rnd=random.Random(seed); used=collections.defaultdict(list); got=[]
    for k in [k for _ in range(4) for k in sorted(range(len(R)),key=lambda _:rnd.random())]:
        L=rnd.choice([900,1300,1700]); O=OCC[k,L]
        if max(l for _,_,l in O)>=PER: continue
        hot=sorted((x for x in O if x[0] in used),key=lambda x:-len(used[x[0]]))
        for _ in range(tries):
            off=rnd.randrange(0,PER,5)
            if all((c-a-off)%PER>=l and (a+off-c)%PER>=m for n,a,l in hot for c,m in used[n]):
                for n,a,l in O: used[n].append(((a+off)%PER,l))
                got.append((k,off,L)); break
    return got

PER = 5400; best = max((solve(PER, 200, seed) for seed in range(60)), key=lambda g: (len({k for k, _, _ in g}), sum(RT[k][1][-1] for k, _, _ in g)))
print(len(best), 'trains every', PER // 60, 'minutes on', len({k for k, _, _ in best}), 'routes; at once about', round(sum(RT[k][1][-1] for k, _, _ in best) / PER))
# each line: latitude and longitude in millionths (the first in full, then steps), centimetres above the ground, seconds from the start
def line(k):
    r, (s, t) = R[k], RT[k]; pts = [(*LL[r[0]], .3, t[0], P[r[0]][:2], True)]
    for j in range(1, len(r)):
        a, b = r[j - 1], r[j]; d = deck.get((a, b)); m = max(1, math.ceil((s[j] - s[j - 1]) / (8 if d else 200)))
        for q in range(1, m + 1):
            u = q / m; f = lambda i0, i1: i0 + (i1 - i0) * u; lift = .3
            if d: c, L = f(d[0], d[1]), d[2]; lift = max(.6, math.sin(math.pi * c / L) * min(3.8, max(.8, L * .04))) + .2   # the deck as bake.py draws it
            pts.append((f(LL[a][0], LL[b][0]), f(LL[a][1], LL[b][1]), lift, f(t[j - 1], t[j]), (f(P[a][0], P[b][0]), f(P[a][1], P[b][1])), bool(d) or bool(deck.get((b, r[j + 1])) if q == m and j + 1 < len(r) else 0)))
    keep = [0]
    for j in range(1, len(pts) - 1):   # leave out what a straight line says as well
        a, b, c = pts[keep[-1]][4], pts[j][4], pts[j + 1][4]; L = math.dist(a, c)
        if pts[j][5] or L > 250 or any(abs((c[0] - a[0]) * (a[1] - pts[i][4][1]) - (a[0] - pts[i][4][0]) * (c[1] - a[1])) / max(L, .01) > .25 for i in range(keep[-1] + 1, j + 1)): keep.append(j)
    keep.append(len(pts) - 1); out = []; was = (0, 0)
    for j in keep: la, lo = round(pts[j][0] * 1e6), round(pts[j][1] * 1e6); out += [la - was[0], lo - was[1], round(pts[j][2] * 100), round(pts[j][3] * 10) / 10]; was = (la, lo)
    return out
os.makedirs(f'{HERE}/../static/trains', exist_ok=True)
json.dump(dict(asOf=datetime.date.fromtimestamp(max(os.path.getmtime(f) for f in sys.argv[1:])).isoformat(), period=PER, lines=[line(k) for k in range(len(R))], runs=sorted([k, off, L] for k, off, L in best)), open(f'{HERE}/../static/trains/index.json', 'w'), separators=(',', ':'))
open(f'{HERE}/../static/trains/NOTICE.txt', 'w').write("""index.json is made by ../../bake/trains.py.
The track is from OpenStreetMap, (c) OpenStreetMap contributors (https://www.openstreetmap.org/copyright), and the file is offered under the Open
Database License 1.0 (https://opendatacommons.org/licenses/odbl/1-0/). The trains and their timetable are made up. No railroad runs them, and
they say nothing about where real trains are.
""")
print(os.path.getsize(f'{HERE}/../static/trains/index.json') // 1024, 'KB')
