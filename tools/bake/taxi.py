"""Made-up airliners that leave their gate and come back: pushed back onto a mapped taxi lane, round on the mapped taxiways without going near a runway, and nose first into the same gate.
Used by airports.py. A gate gets a round only where the whole of it is clear of buildings, jet bridges, every parked plane and all that stands about; and the timetable, which
repeats every EVERY seconds, never brings two of them near each other. All places are in metres east and north, headings in degrees from north."""
import heapq, math
import numpy as np, shapely
from shapely.geometry import LineString, Point

EVERY, STEP = 2700, 3              # seconds: the timetable, and between two places of a plane on its way
PUSH, TAXI, BEND, DOCK = 1.5, 8.5, 4.5, 2.2   # metres per second: pushed, on the straight, in bends, and up to the gate
GAIN = 0.55                        # metres per second, each second
HOLD, BACK = 48, 26                # seconds until the tug is away and the plane goes; metres round which it turns
BESIDE = 45                        # metres: lanes no farther than this beyond the first are lanes of the same apron
OFF = 95                           # metres from the middle of a runway that a round keeps


def unit(h): r = math.radians(h); return np.array([math.sin(r), math.cos(r)])
def bearing(v): return math.degrees(math.atan2(v[0], v[1]))
def off(a, b): return abs((a - b + 180) % 360 - 180)


class Lanes:
    """The taxi lanes as pieces that can be gone along one way or the other, and on from one to the next only without a sharp turn."""
    def __init__(self, lines, runways, mid, far=2200):
        run = shapely.union_all(runways) if runways else None; self.a, self.b = [], []
        for g in lines:
            c = np.asarray(g.coords)
            for p, q in zip(c, c[1:]):
                m = Point((p + q) / 2)
                if math.dist(p, q) > .05 and m.distance(mid) < far and not (run is not None and LineString([p, q]).distance(run) < OFF): self.a += [p, q]; self.b += [q, p]
        self.a, self.b = np.array(self.a).reshape(-1, 2), np.array(self.b).reshape(-1, 2); self.d = self.b - self.a; self.long = np.hypot(*self.d.T); self.u = self.d / self.long[:, None]
        key = lambda p: (round(p[0], 1), round(p[1], 1)); at = {}
        for i, p in enumerate(self.a): at.setdefault(key(p), []).append(i)
        self.next = [[j for j in at.get(key(p), []) if self.u[i] @ self.u[j] > math.cos(math.radians(32))] for i, p in enumerate(self.b)]
    def behind(self, p, back, least, most):
        """Lanes that a straight line back from p crosses: (metres back, the lane, metres along it), nearest first."""
        w = self.a - p; cross = back[0] * self.d[:, 1] - back[1] * self.d[:, 0]
        with np.errstate(divide='ignore', invalid='ignore'): s = (w[:, 0] * self.d[:, 1] - w[:, 1] * self.d[:, 0]) / cross; t = (w[:, 0] * back[1] - w[:, 1] * back[0]) / cross
        ok = np.nonzero((np.abs(cross) > .5 * self.long) & (s > least) & (s < most) & (t >= 0) & (t < 1))[0]; ok = ok[s[ok] < s[ok].min() + BESIDE] if len(ok) else ok; return sorted((float(s[i]), int(i), float(t[i] * self.long[i])) for i in ok)
    def round(self, i, along, j, to, most):
        """The shortest way from a place on lane i to one on lane j, as points; None if there is none within so many metres."""
        best, frm, heap = {}, {}, []
        if i == j and to > along: return [self.a[i] + self.u[i] * along, self.a[i] + self.u[i] * to]
        for k in self.next[i]: best[k] = self.long[i] - along; frm[k] = None; heapq.heappush(heap, (best[k], k))
        while heap:
            c, k = heapq.heappop(heap)
            if c > best[k] or c > most: continue
            if k == j:
                way = []
                while k is not None: way.append(self.a[k]); k = frm[k]
                return [self.a[i] + self.u[i] * along, *way[::-1], self.a[j] + self.u[j] * to]
            for n in self.next[k]:
                if c + self.long[k] < best.get(n, 1e9): best[n] = c + self.long[k]; frm[n] = k; heapq.heappush(heap, (best[n], n))
        return None


def fillet(p, corner, q, r):
    """From p towards a corner and on towards q, with a bend of radius r in place of the corner: points, and how far from the corner it starts."""
    a, b = (corner - p) / math.dist(p, corner), (q - corner) / math.dist(q, corner); turn = math.acos(max(-1, min(1, float(a @ b)))); T = r * math.tan(turn / 2); s = 1 if a[0] * b[1] - a[1] * b[0] > 0 else -1; c = corner - a * T + np.array([-a[1], a[0]]) * r * s; f = corner - a * T - c
    out = []
    for w in np.linspace(0, turn, max(3, int(r * turn / 2)) + 1): z = w * s; out.append(c + np.array([f[0] * math.cos(z) - f[1] * math.sin(z), f[0] * math.sin(z) + f[1] * math.cos(z)]))
    return out, T

def drive(pts, limit):
    """Places along a line every STEP seconds, from standing to standing: (x, n, heading), never faster than limit(metres along, metres left, degrees of bend)."""
    c = np.array(pts); c = c[np.r_[True, np.hypot(*np.diff(c, axis=0).T) > .02]]; line = LineString(c); L = line.length; s = np.arange(0, L + 1, 1.0); s[-1] = L
    def spot(d):
        if d < 0: v = c[0] - c[1]; return c[0] + v / np.hypot(*v) * -d
        if d > L: v = c[-1] - c[-2]; return c[-1] + v / np.hypot(*v) * (d - L)
        p = line.interpolate(d); return np.array([p.x, p.y])
    head = np.unwrap([bearing(spot(d + 6) - spot(d - 6)) for d in s], period=360); bend = np.abs(np.interp(s + 10, s, head) - np.interp(s - 10, s, head)); v = np.array([limit(d, L - d, b) for d, b in zip(s, bend)]); v[0] = v[-1] = .15
    for k in range(1, len(v)): v[k] = min(v[k], math.sqrt(v[k - 1] ** 2 + 2 * GAIN * (s[k] - s[k - 1])))
    for k in range(len(v) - 2, -1, -1): v[k] = min(v[k], math.sqrt(v[k + 1] ** 2 + 2 * GAIN * (s[k + 1] - s[k])))
    t = np.r_[0, np.cumsum(np.diff(s) / ((v[1:] + v[:-1]) / 2))]; n = math.ceil(t[-1] / STEP); t *= n * STEP / t[-1]; at = np.interp(np.arange(n + 1) * STEP, t, s)
    return [(*spot(d), float(np.interp(d, s, head))) for d in at]

def way(lanes, x, n, h, long, clear, most=5200):
    """The round of a plane that stands at (x, n) with its nose to h: (places every STEP seconds, how many of them it is pushed), or None. clear(places) says whether all is free."""
    p, back = np.array([x, n]), unit(h + 180); found = []
    for s, i, along in lanes.behind(p, back, long * .5 + BACK * .7, 170)[:12]:
        corner = p + back * s; u = lanes.u[i]
        # pushed with the tail against the way it will go, so that it stands on the lane nose first
        bend, T = fillet(p, corner, corner - u * 99, BACK)
        if T + 4 > s: continue
        out = drive([p, *bend, corner - u * (T + 3)], lambda d, left, b: PUSH); push = [(a, b, c + 180) for a, b, c in out]
        if not clear(push): continue
        for s2, j, along2 in lanes.behind(p, back, long * .5 + BACK * .7, 170)[:12]:
            corner2 = p + back * s2; w = lanes.u[j]; bend2, T2 = fillet(corner2 - w * 99, corner2, p, BACK)
            if T2 + 4 > s2: continue
            mid = lanes.round(i, along, j, along2, most)
            if mid is None or LineString(mid).length < 420: continue
            tail = [q for q in mid if math.dist(q, corner2) > T2 + 1]
            pts = [corner - u * (T + 3), *tail, *bend2, p]; found.append((LineString(pts).length, len(found), push, pts))
    for L, _, push, pts in sorted(found, key=lambda f: f[:2]):
        go = drive(pts, lambda d, left, b: DOCK if left < 45 else BEND if b > 9 else TAXI)
        if clear(go): return push + go, len(push)
    return None

def timetable(rounds, spans, rng, room=14):
    """When each sets off, in seconds from the start of the timetable, or None for one that cannot be fitted in: two are never nearer than half of both and some room."""
    n = EVERY // STEP; start = [None] * len(rounds); order = list(range(len(rounds))); rng.shuffle(order)
    def track(r):
        """Where it is at each step from setting off, standing on the lane for a while after the push."""
        P = np.array([q[:2] for q in r[0]]); k = r[1]; return np.vstack([P[:k], np.repeat(P[k - 1:k], HOLD // STEP, 0), P[k:]])
    T = [track(r) for r in rounds]
    for j in order:
        bad = np.zeros(n, bool)
        for i in range(len(rounds)):
            if start[i] is None: continue
            d = np.hypot(T[i][:, None, 0] - T[j][None, :, 0], T[i][:, None, 1] - T[j][None, :, 1]); a, b = np.nonzero(d < (spans[i] + spans[j]) / 2 + room)
            for e in (-3, 0, 3): bad[(start[i] + a - b + e) % n] = True
        free = np.nonzero(~bad)[0]
        if len(free): start[j] = int(rng.choice(list(free)))
    return [None if s is None else s * STEP for s in start]
