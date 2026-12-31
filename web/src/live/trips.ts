import { AWAY, APART, BRAKE, clear, type Crossing, DWELL, givesWay, HARD, type Line, type Mover, PATIENCE, ROOM } from './queues.ts';
import { lampOn, SIGNAL, STOP } from './signs.ts';
import { along, type Goal, lanesFor, type Node, type Run, type StreetNet, type Strip } from './streetnet.ts';

/**
 * The simulated vehicles near the camera, each with a life of its own: it has somewhere to go, finds the way there by the fields of live/streetnet.ts, keeps to a lane, follows the one ahead, stops at lights and signs, gives way, and turns at corners.
 * It is there for as long as it is within the circle round the camera, also behind one's back. Beyond the circle the traffic is only painted on the road (engine/ground.ts): who comes in takes the place of a painted one, and who leaves makes room for them.
 * No browser parts in here. x is east, z south, in metres; time in seconds.
 */
/** A lane of a stretch of road, or the curve from one lane to the next where two stretches meet. */
export interface Seg { /** null for a curve */ run: Run | null; lane: number; /** rows of x, y, z and metres from its beginning */ P: Float64Array; len: number; /** those on it by their noses, the foremost first */ cars: Car[]; /** curves that lead on from a lane, by where to, and those that lead to it */ links: Map<Seg, Seg>; into: Seg[]; /** of a curve: from and to, and the corners it goes over */ from: Seg | null; to: Seg | null; nodes: Node[]; /** -1 left, 0 straight on, 1 right */ turn: number; /** the most one drives there */ most: number; /** where three or more ways meet */ corner: boolean; /** gives way to the others there */ minor: boolean; /** where to stop, null as long as that is not known */ lines: { s: number; line: Line }[] | null; signal: boolean }
export interface Car extends Mover { /** it only keeps a place in the lane, until this time, for a car that is about to come out of a drive */ kept?: number; /** what it looks like, if that is not drawn by lot */ as?: { kind: string; paint: string; own: number }; /** it turns off the street there, into a drive: the lane, how far along it its nose is then, and how fast it goes */ exit?: { g: Seg; s: number; v: number }; /** how far it was from its place in the lane when it came out, and when: this is made up for as it drives on */ off?: { x: number; y: number; z: number; turn: number; t: number }; id: number; y: number; seed: number; road: number; long: number; /** share of the usual pace */ own: number; /** the lane it is in, then the curve and the lane after it, and so on */ path: Seg[]; past: Seg[]; /** the nose, metres along path[0], at the time `t` */ s: number; v: number; t: number; /** the stretches of road from the last one in `path` on */ runs: Run[]; goal: Goal; been: number[]; ok?: Line; stood: number; wait: number; still: number; since: number; /** when it was last drawn */ shown: number; /** the road stops here on the map, with nothing after it: one drives out of the picture there, see `fade` */ end?: boolean; /** stands at a red light, or behind somebody who does */ red?: boolean; dead?: boolean }
export interface World { /** the lines to stop at on a strip, one way; null when not known yet */ lines(strip: Strip, dir: 1 | -1): readonly Line[] | null; /** metres a second on streets, avenues and highways now */ pace: readonly number[]; /** 1 when most drive towards the middle of the city, -1 away from it */ lean: number; long(road: number, seed: number): number; /** is this in the picture? */ seen(x: number, z: number): boolean; /** how many there should be on a run at this hour */ want?(run: Run): number; /** somebody who drives among them */ guest?: Mover | null; /** and somebody who goes over a street on foot */ walker?: Crossing | null }
/** A vehicle painted on the road that one is to take the place of. */
export interface Slot { strip: Strip; at: number; dir: 1 | -1; side: number; seed: number }

const /** seconds between two looks of the same driver, for those in the picture, and the longest a look can be for */ LOOK = 0.12, MOST = 0.9, SIGHT = 110, /** seconds after which one who is stuck no longer lets others in first: or four of them would do so for ever */ GIVE = 8, /** seconds one waits for a corner to clear */ BOX = 90, /** a road shorter than this lies between the corners of one crossing */ SHORT = 30, /** metres of the lane that one who comes out of a drive needs to turn into it */ TURNS = 11, CELL = 100, WAYS = 12, OUT = 9000;
const fr = (v: number) => v - Math.floor(v), lot2 = (a: number, b: number) => fr(Math.sin(a * 12.9898 + b * 78.233) * 43758.5453);

export class Trips {
  cars: Car[] = []; /** for the record */ tally = { came: 0, left: 0, stuck: 0, turns: 0, arrived: 0 }; private segs = new Map<Run, Seg[]>(); private next = 1; private far: Goal[] = []; private near: Goal[] = []; private mid = { x: 1e9, z: 1e9 }; private grid = new Map<number, Car[]>(); private gridAt = -9; private version = -1; private solving = 0; private last = 0; private turn = 0; /** seconds that drivers have stood still in time because there was none for them */ lost = 0;
  constructor(public net: StreetNet, private w: World, private lot: () => number = Math.random) {}

  // the lanes ------------------------------------------------------------------------------------------------------------------
  private arms(n: Node) { let c = n.out.length; for (const r of n.into) if (!r.back) c++; return c; }
  /** Metres from a corner at which a lane ends and the curve begins. */
  private trim(n: Node, r: Run, ux: number, uz: number): number { if (this.arms(n) < 3) return Math.min(7, r.len * 0.3); let w = 0; for (const o of [...n.out, ...n.into]) { const [x, z] = o.from === n ? [o.ux, o.uz] : [o.vx, o.vz]; if (Math.abs(x * uz - z * ux) > 0.4) w = Math.max(w, o.strip.wide / 8); } return Math.min(Math.max(5, w + 2.5), r.len * 0.4); }
  lanes(r: Run): Seg[] {
    let out = this.segs.get(r); if (out) return out; const a = this.trim(r.from, r, r.ux, r.uz), b = this.trim(r.to, r, r.vx, r.vz), t = r.strip, mid: number[][] = [], s0 = r.a + r.dir * a, s1 = r.b - r.dir * b, lo = Math.min(s0, s1), hi = Math.max(s0, s1); mid.push(along(t, lo + 0.001)); for (let k = 0; k < t.s.length; k++) if (t.s[k] > lo + 0.3 && t.s[k] < hi - 0.3) { const p = along(t, t.s[k] - 0.01), q = along(t, t.s[k] + 0.01), L = Math.hypot(p[3] + q[3], p[4] + q[4]) || 1; mid.push([t.x[k], t.y[k], t.z[k], (p[3] + q[3]) / L, (p[4] + q[4]) / L]); } mid.push(along(t, hi - 0.001)); if (r.dir < 0) mid.reverse();
    out = lanesFor(t.mat, t.wide, t.info, r.dir).map((o, lane) => seg(r, lane, mid.map(([x, y, z, ux, uz]) => [x - uz * r.dir * o, y, z + ux * r.dir * o]), 99)); this.segs.set(r, out); return out;
  }
  /** Is this only the short way between two corners of one crossing, as where divided roads meet? Nobody stops there: the curve over the crossing goes past it. */
  private inner(r: Run) { return r.len < SHORT && this.arms(r.from) > 2 && this.arms(r.to) > 2; }
  /** The curve from the end of a lane to the beginning of another, over the corners in between. */
  private link(a: Seg, b: Seg, nodes: Node[]): Seg {
    let l = a.links.get(b); if (l) return l; const r = a.run!, o = b.run!, n = a.P.length, x0 = a.P[n - 4], y0 = a.P[n - 3], z0 = a.P[n - 2], [x1, y1, z1] = b.P, d = Math.hypot(x1 - x0, z1 - z0), bend = this.bend(r, o), h = d * (0.36 + 0.3 * Math.max(0, Math.abs(bend) - 1.2) / 1.94), pts: number[][] = [];
    for (let k = 0; k <= 10; k++) { const t = k / 10, q = 1 - t, A = q * q * q, B = 3 * q * q * t, C = 3 * q * t * t, D = t * t * t; pts.push([A * x0 + B * (x0 + r.vx * h) + C * (x1 - o.ux * h) + D * x1, y0 + (y1 - y0) * t, A * z0 + B * (z0 + r.vz * h) + C * (z1 - o.uz * h) + D * z1]); }
    l = seg(null, 0, pts, 99); l.from = a; l.to = b; l.turn = Math.abs(bend) < 0.5 ? 0 : bend > 0 ? 1 : -1; l.most = Math.abs(bend) < 0.12 ? 99 : Math.max(2.8, Math.sqrt((2.3 * l.len) / Math.abs(bend))); l.nodes = nodes; l.corner = nodes.some((n) => this.arms(n) > 2);
    let top = -1; for (const node of nodes) for (const q of [...node.into, ...node.out]) { const [x, z] = q.from === node ? [q.ux, q.uz] : [q.vx, q.vz]; if (!this.inner(q) && Math.abs(x * r.vz - z * r.vx) > 0.4) top = Math.max(top, q.road); } l.minor = l.corner && top >= 0 && (r.road < top || (r.road === top && (l.turn !== 0 || Math.abs(r.vx) > Math.abs(r.vz)))); a.links.set(b, l); b.into.push(l); return l;
  }
  private stops(g: Seg): { s: number; line: Line }[] {
    if (g.lines) return g.lines; const r = g.run!, all = this.w.lines(r.strip, r.dir); if (!all) return []; const from = r.dir * r.a, a = this.trim(r.from, r, r.ux, r.uz); g.lines = []; for (const l of all) { const s = l.s - from; if (s > a && s <= r.len + 0.6) g.lines.push({ s: Math.min(g.len - 0.2, s - a), line: l }); } g.signal = g.lines.some((l) => l.line.kind === SIGNAL && l.s > g.len - 45); return g.lines;
  }

  // where to -------------------------------------------------------------------------------------------------------------------
  /** Destinations: far off in every direction, for most, and some at a corner of a side street round here. */
  private places(x: number, z: number, r: number) {
    if (Math.hypot(x - this.mid.x, z - this.mid.z) > 1500) { this.mid = { x, z }; for (let k = 0; k < WAYS; k++) { const a = ((k + 0.5) / WAYS) * 2 * Math.PI, X = x + Math.sin(a) * OUT, Z = z - Math.cos(a) * OUT, g = (this.far[k] ??= this.net.goal(X, Z)); g.x = X; g.z = Z; g.version = -1; } }
    this.near = this.near.filter((g) => g.node!.squares.length && Math.hypot(g.x - x, g.z - z) < r * 1.5); if (this.near.length < 8 && this.net.squares.size) { const all = [...this.net.squares.values()], q = all[Math.floor(this.lot() * all.length)], n = q.nodes[Math.floor(this.lot() * q.nodes.length)]; if (n && n.out.length && n.out.every((o) => o.road === 0) && Math.hypot(n.x - x, n.z - z) < r) this.near.push(this.net.goal(n.x, n.z, n)); }
  }
  private pick(x: number, z: number, ux: number, uz: number, road: number, home = true): Goal {
    if (home && road < 2 && this.near.length && this.lot() < 0.14) return this.near[Math.floor(this.lot() * this.near.length)]; let best = this.far[0], top = -9; const m = Math.hypot(x, z) || 1; for (const g of this.far) { const d = Math.hypot(g.x - x, g.z - z) || 1, a = (g.x - x) / d, b = (g.z - z) / d, v = this.lot() * 1.3 + (a * ux + b * uz) * (road === 2 ? 2.5 : 0.7) - ((a * x + b * z) / m) * this.w.lean * 0.6 * Math.min(1, m / 3000); if (v > top) { top = v; best = g; } } return best;
  }
  /** Where to go on after a run. */
  private choose(q: Car, r: Run): Run | null {
    if (q.goal.node === r.to) { this.tally.arrived++; q.goal = this.pick(r.to.x, r.to.z, r.vx, r.vz, r.road, false); } const ways = this.net.ways(r, q.goal); if (!ways.length) return null; if (ways.length === 1) return ways[0][0];
    let best: Run | null = null, least = Infinity; for (const [o, c] of ways) { const on = r.vx * o.ux + r.vz * o.uz, d = Math.hypot(q.goal.x - r.to.x, q.goal.z - r.to.z) || 1, guess = 500 - 60 * ((o.ux * (q.goal.x - r.to.x) + o.uz * (q.goal.z - r.to.z)) / d) + (o.road === 0 ? 40 : 0), v = (c < Infinity ? c : 1e4 + guess) + (1 - on) * 3 + lot2(q.id, o.index) * 9 + (this.inner(o) ? 0 : this.crowd(o)) + (q.been.includes(o.index) ? 90 : 0); if (v < least) { least = v; best = o; } } return best;
  }
  /** Seconds one would rather lose than take a road that is fuller than it should be, or gain on one that is emptier: without this all would crowd on the few quickest roads. */
  private crowd(r: Run): number { if (!this.w.want) return 0; const want = this.w.want(r); return 32 * Math.max(-1, Math.min(1.5, (this.load(r) + 0.5 - want) / (want + 0.5))); }
  want(r: Run) { return this.w.want?.(r) ?? 0; }
  /** How many are on a run. */
  load(r: Run): number { let n = 0; for (const g of this.segs.get(r) ?? []) n += g.cars.length; return n; }
  /** By how much one turns from one road into another, to the right if more than 0. Turning round is to the left. */
  private bend(a: Run, b: Run) { const t = Math.atan2(a.vx * b.uz - a.vz * b.ux, a.vx * b.ux + a.vz * b.uz); return Math.abs(t) > 2.7 ? -Math.abs(t) : t; }
  /** Lays the way out as far as it has to be known. */
  private extend(q: Car) {
    let ahead = -q.s; for (const g of q.path) ahead += g.len; for (let n = 0; n < 30 && (ahead < SIGHT || q.path.length < 3); n++) {
      let known = 0; for (let k = 1; k < q.runs.length; k++) known += q.runs[k].len; while (q.runs.length < 3 || (q.runs.length < 14 && (known < 160 || this.inner(q.runs[q.runs.length - 1])))) { const o = this.choose(q, q.runs[q.runs.length - 1]); if (!o) break; q.runs.push(o); q.been.push(o.index); if (q.been.length > 14) q.been.shift(); known += o.len; }
      q.end = q.runs.length < 2 && !q.runs[0].to.out.length; if (q.runs.length < 2) return; let j = 1; while (j + 1 < q.runs.length && this.inner(q.runs[j])) j++; const a = q.path[q.path.length - 1], r = q.runs[0], o = q.runs[j], nodes = q.runs.slice(0, j).map((e) => e.to), L = this.lanes(o), was = this.bend(r, o), n0 = lanesFor(r.strip.mat, r.strip.wide, r.strip.info, r.dir)[a.lane], off = lanesFor(o.strip.mat, o.strip.wide, o.strip.info, o.dir); let k = 0;
      if (Math.abs(was) > 0.5) k = was > 0 ? L.length - 1 : 0; else off.forEach((v, i) => { if (Math.abs(v - n0) < Math.abs(off[k] - n0)) k = i; }); let gone = 0; for (let i = j; i + 1 < q.runs.length && gone < 220; i++) { gone += q.runs[i].len; const t = this.bend(q.runs[i], q.runs[i + 1]); if (Math.abs(t) > 0.5) { k = Math.max(0, Math.min(L.length - 1, t > 0 ? k + 1 : k - 1)); break; } } // one lane nearer to where one turns off
      const l = this.link(a, L[k], nodes); q.path.push(l, L[k]); q.runs.splice(0, j); ahead += l.len + L[k].len;
    }
  }

  // coming and going -----------------------------------------------------------------------------------------------------------
  /** Puts a vehicle on a run with its middle `at` metres from where that begins. Null if there is no room. */
  put(run: Run, at: number, side: number | null, seed: number, now: number, size?: number): Car | null {
    if (this.inner(run)) return null;     if (!this.far.length) this.places((run.from.x + run.to.x) / 2, (run.from.z + run.to.z) / 2, 1000); const L = this.lanes(run), off = lanesFor(run.strip.mat, run.strip.wide, run.strip.info, run.dir); let k = Math.floor(this.lot() * L.length); if (side != null) off.forEach((v, i) => { if (Math.abs(v - side) < Math.abs(off[k] - side)) k = i; }); const g = L[k], long = size ?? this.w.long(run.road, seed), s = Math.max(0.2, Math.min(g.len - 0.2, at + long / 2 - this.trim(run.from, run, run.ux, run.uz)));
    for (const o of g.cars) { const p = this.nose(o, now); if (s > p - o.long - 2 && p > s - long - 2) return null; } if (s < long) for (const l of g.into) if (l.cars.length) return null; for (const l of g.links.values()) for (const o of l.cars) if (this.nose(o, now) - o.long + g.len < s + 2) return null;
    const own = 0.88 + 0.24 * fr(seed * 313), [x, y, z, ux, uz] = this.on(g, s), q: Car = { id: this.next++, y, seed, road: run.road, long, own, path: [g], past: [], s, v: this.w.pace[run.road] * own * (g.len - s < 40 ? 0.6 : 1), t: now, runs: [run], goal: this.pick(x, z, ux, uz, run.road), been: [run.index], stood: 0, wait: 0, still: 0, since: now, shown: now, x, z, vx: 0, vz: 0 };
    let i = 0; while (i < g.cars.length && g.cars[i].s > s) i++; const lead = g.cars[i - 1]; if (lead) q.v = Math.min(q.v, lead.v + Math.max(0, (lead.s - lead.long - s) / 3)); g.cars.splice(i, 0, q); this.cars.push(q); this.tally.came++; this.extend(q); return q;
  }
  /** Keeps a place in the lane for a car of `long` metres that comes out of a drive and will have its middle there, going (ux, uz); whoever comes along brakes for it. Null as long as there is no gap, undefined where no lane is known. `calm`: seconds that the next one behind has to be away. */
  keep(x: number, z: number, ux: number, uz: number, long: number, seed: number, now: number, calm = 5): Car | null | undefined {
    const u = this.net.under(x, z, ux, uz, undefined, 7); if (!u || this.inner(u.run)) return undefined; const { run } = u, L = this.lanes(run), off = lanesFor(run.strip.mat, run.strip.wide, run.strip.info, run.dir); let g = L[0], k = 0, least = 1e9, s = 0;
    L.forEach((o, i) => { const c = Math.max(0, Math.min(o.len, u.at - this.trim(run.from, run, run.ux, run.uz))), p = this.on(o, c), d = Math.hypot(p[0] - x, p[2] - z); if (d < least) { least = d; g = o; k = i; s = c + long / 2; } }); if (least > 2.5 || s < long || s > g.len) return undefined;
    for (const o of this.cars) { if (Math.abs(o.x - x) > 130 || Math.abs(o.z - z) > 130) continue; const j = o.path.indexOf(g); if (j < 0) continue; let d = s - long - TURNS - this.nose(o, now); for (let i = 0; i < j; i++) d += o.path[i].len; const free = o.v > 3 ? 2 : calm > 3 ? 9 : 5; /* not right up to a queue that stands ahead */ if (d > -long - TURNS - o.long - free && d < 4 + o.v * calm) return null; }
    const q = this.put(run, u.at, off[k], seed, now, long); if (!q) return null; q.v = 0; q.kept = now + 25; q.long += TURNS; /* it takes up the lane from the mouth of the drive on */ return q;
  }
  /** Somebody on the way along the street who can still slow down to `v` for a drive, and will have their middle at x, z then; null if nobody comes, undefined where no lane is known. */
  turnOff(x: number, z: number, ux: number, uz: number, v: number, now: number, fits: (q: Car) => boolean): Car | null | undefined {
    const u = this.net.under(x, z, ux, uz, undefined, 7); if (!u || this.inner(u.run)) return undefined; const L = this.lanes(u.run); let g = L[0], least = 1e9, s = 0; for (const o of L) { const c = Math.max(0, Math.min(o.len, u.at - this.trim(u.run.from, u.run, u.run.ux, u.run.uz))), p = this.on(o, c), d = Math.hypot(p[0] - x, p[2] - z); if (d < least) { least = d; g = o; s = c; } } if (least > 2.5) return undefined;
    let best: Car | null = null, far = 90; for (const q of this.cars) { if (q.kept !== undefined || q.exit || Math.abs(q.x - x) > 100 || Math.abs(q.z - z) > 100) continue; const j = q.path.indexOf(g); if (j < 0) continue; let d = s + q.long / 2 - this.nose(q, now); for (let i = 0; i < j; i++) d += q.path[i].len; if (s + q.long / 2 > g.len || d < 4 || d > far || (q.v * q.v - v * v) / 3.6 > d - 3 || !fits(q)) continue; far = d; best = q; } if (best) best.exit = { g, s: s + best.long / 2, v }; return best;
  }
  /** Has it come to where it turns off? null if it no longer will. */
  there(q: Car, now: number): boolean | null { const e = q.exit; if (q.dead || !e) return null; const j = q.path.indexOf(e.g); return j < 0 ? null : j === 0 && this.nose(q, now) >= e.s; }
  /** It turns off: it is no longer part of the traffic, but keeps the lane as far as the drive until `clear`. */
  turned(q: Car, now: number) { const g = q.path[0], lead = g.cars[g.cars.indexOf(q) - 1]; q.s = Math.max(q.s, Math.min(g.len, this.nose(q, now) + TURNS, lead ? this.nose(lead, now) - lead.long - 0.5 : Infinity)); q.long += TURNS; q.v = 0; q.t = now; q.vx = q.vz = 0; q.exit = undefined; q.kept = now + 25; }
  /** It is off the street. */
  clear(q: Car) { q.kept = -Infinity; }
  /** The car a place was kept for is there: from now on it drives on its own. */
  go(q: Car, x: number, y: number, z: number, turn: number, v: number, now: number) { q.long -= TURNS; const p = this.place(q, q.long / 2, now); let a = turn - Math.atan2(p[3], -p[4]); a = Math.atan2(Math.sin(a), Math.cos(a)); q.off = { x: x - p[0], y: y - p[1], z: z - p[2], turn: a, t: now }; q.kept = undefined; q.v = v; q.t = q.since = now; q.vx = p[3] * v; q.vz = p[4] * v; }
  drop(q: Car) { q.dead = true; const l = q.path[0].cars, i = l.indexOf(q); if (i >= 0) l.splice(i, 1); this.tally.left++; }
  /** Takes the place of painted ones. */
  adopt(slots: Iterable<Slot>, now: number) { for (const c of slots) { const run = this.net.runAt(c.strip, c.at, c.dir); if (run) this.put(run, (c.at - run.a) * run.dir, c.side * c.dir, c.seed, now); } }
  /** After squares have come or gone: whoever was on the way over one that has gone looks for the road again. */
  private mend(now: number) {
    this.version = this.net.version; const live = (r: Run) => this.net.squares.get(r.square.key) === r.square, ok = (g: Seg) => (g.run ? live(g.run) : live(g.from!.run!) && live(g.to!.run!)); for (const q of this.cars) {
      q.runs = q.runs.slice(0, 1); let k = q.path.findIndex((g) => !ok(g)); if (k < 0) { if (!live(q.runs[0])) k = 0; else continue; } if (k > 0) { while (k > 0 && !q.path[k - 1].run) k--; } if (k > 0) { q.path.length = k; q.runs = [q.path[k - 1].run!]; continue; }
      const h = Math.hypot(q.vx, q.vz), [x, y, z, ux, uz] = this.on(q.path[0], q.s), u = this.net.under(x, z, h > 0.1 ? q.vx / h : ux, h > 0.1 ? q.vz / h : uz, y), i = q.path[0].cars.indexOf(q); if (i >= 0) q.path[0].cars.splice(i, 1); if (!u) { q.dead = true; this.tally.left++; continue; }
      const L = this.lanes(u.run); let g = L[0], least = 1e9, s = 0; for (const o of L) { const c = Math.max(0, Math.min(o.len, u.at - (u.run.len - o.len) / 2)), p = this.on(o, c), d = Math.hypot(p[0] - x, p[2] - z); if (d < least) { least = d; g = o; s = c; } } q.path = [g]; q.past = []; q.runs = [u.run]; q.s = s; q.t = now; let j = 0; while (j < g.cars.length && g.cars[j].s > s) j++; g.cars.splice(j, 0, q);
    } this.cars = this.cars.filter((q) => !q.dead); for (const r of this.segs.keys()) if (!live(r)) this.segs.delete(r);
  }

  // driving --------------------------------------------------------------------------------------------------------------------
  private nose(q: Car, now: number) { return q.s + q.v * Math.max(0, Math.min(MOST, now - q.t)); }
  /** The place `s` metres along a lane and the way it leads there. */
  on(g: Seg, s: number): [number, number, number, number, number] { const P = g.P; let lo = 0, hi = P.length / 4 - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m * 4 + 3] <= s) lo = m; else hi = m; } const i = lo * 4, j = hi * 4, L = P[j + 3] - P[i + 3] || 1, t = Math.min(1, Math.max(0, (s - P[i + 3]) / L)), dx = P[j] - P[i], dz = P[j + 2] - P[i + 2], h = Math.hypot(dx, dz) || 1; return [P[i] + dx * t, P[i + 1] + (P[j + 1] - P[i + 1]) * t, P[i + 2] + dz * t, dx / h, dz / h]; }
  /** The place `back` metres behind the nose (ahead of it if negative), now. */
  place(q: Car, back: number, now: number): [number, number, number, number, number] { let s = this.nose(q, now) - back, k = 0; while (s > q.path[k].len && k + 1 < q.path.length) s -= q.path[k++].len; if (s >= 0) return this.on(q.path[k], s); for (let i = q.past.length - 1; i >= 0; i--) { s += q.past[i].len; if (s >= 0) return this.on(q.past[i], s); } const g = q.past[0] ?? q.path[0], p = this.on(g, 0); p[0] += p[3] * s; p[2] += p[4] * s; return p; }
  private around(x: number, z: number): Car[] { const out: Car[] = [], i = Math.floor(x / CELL), j = Math.floor(z / CELL); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.grid.get((i + a) * 100003 + j + b); if (l) for (const q of l) out.push(q); } return out; } /* the guest too */
  private others(q: Car): Mover[] { const l: Mover[] = this.around(q.x, q.z); if (this.w.guest) l.push(this.w.guest); return l; }
  /** Is the way free over a corner? */
  private free(q: Car, l: Seg, now: number): boolean {
    // not into a corner one cannot get out of. Where divided roads cross there are four corners close together: all of them have to be clear, up to the road one leaves by
    if (q.wait < BOX && l.from!.run!.len >= SHORT) for (let k = q.path.indexOf(l), n = 0; k < q.path.length && n < 9; k++, n++) { const g = q.path[k]; if (g.run && g.run.len >= SHORT) { const c = g.cars[g.cars.length - 1]; if (c && c.v < 2 && this.nose(c, now) - c.long < q.long + ROOM) return false; break; } for (const c of g.cars) if (c !== q && c.v < 1) return false; } if (q.wait > PATIENCE) return true; const from = l.from!, r = from.run!;
    if (l.turn < 0) for (const n of l.nodes) for (const o of n.into) { if (o === r || this.inner(o) || o.vx * r.vx + o.vz * r.vz > -0.7) continue; for (const g of this.segs.get(o) ?? []) { const c = g.cars[0]; if (c && c.v > 1.5 && c.path[1]?.turn !== -1 && (g.len - this.nose(c, now)) / c.v < 4) return false; for (const m of g.links.values()) if (m.turn !== -1) for (const c2 of m.cars) if (this.nose(c2, now) < m.len * 0.7) return false; } }
    if (l.minor && !from.signal && !from.lines?.some((s) => s.line.kind === STOP && s.s > from.len - 30)) { const [x, , z] = this.on(from, from.len); if (!clear({ s: 0, kind: STOP, value: 0, at: { x, z, ux: r.vx, uz: r.vz } }, this.others(q), q)) return false; } return true;
  }
  /** Where the way of a driver, from `s` metres on, crosses that of somebody on foot: metres ahead, metres from the curb they come from, and whether that is at a traffic light. */
  private meets(q: Car, s: number, f: Crossing): { gap: number; at: number; lit: boolean } | null {
    const [ax, az] = f.a, ex = f.b[0] - ax, ez = f.b[1] - az; let d = -s, lit = false; for (const g of q.path) { if (d > 60) return null; const P = g.P; for (let i = 0; i + 4 < P.length; i += 4) { if (d + P[i + 7] < 0) continue; const x = ax - P[i], z = az - P[i + 2], dx = P[i + 4] - P[i], dz = P[i + 6] - P[i + 2], D = dx * ez - dz * ex; if (Math.abs(D) < 1e-6) continue; const t = (x * ez - z * ex) / D, u = (x * dz - z * dx) / D, on = P[i + 3] + (P[i + 7] - P[i + 3]) * t; if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && d + on > 0) return { gap: d + on, at: u * Math.hypot(ex, ez), lit: lit || (g.signal && on > g.len - 45) }; } lit ||= g.signal; d += g.len; }
    return null;
  }
  private look(q: Car, now: number) {
    const dt = now - q.t; if (dt <= 0) return; const w = this.w, v = q.v; let s = q.s + v * dt; q.t = now; const here = q.path[0], road = (here.run ?? here.from!.run!).road; let most = Math.min(here.most, w.pace[road] * q.own), r = 0, waits = false; if (q.exit) { let d = q.exit.s - s; const j = q.path.indexOf(q.exit.g); if (j < 0 || d < -99) q.exit = undefined; else { for (let i = 0; i < j; i++) d += q.path[i].len; most = Math.min(most, Math.sqrt(q.exit.v ** 2 + 3.6 * Math.max(0, d - 1.5))); } }
    const room = (gap: number, dv: number) => { const want = ROOM + Math.max(0, v * APART + (v * dv) / (2 * Math.sqrt(AWAY * BRAKE))); r = Math.max(r, (want / Math.max(0.1, gap)) ** 2); }, able = (gap: number) => (v * v) / (2 * HARD) < gap;
    let d = -s, tail = Infinity; const i = here.cars.indexOf(q), lead = here.cars[i - 1]; if (lead) { tail = this.nose(lead, now) - lead.long; room(tail - s, v - lead.v); if (lead.red && tail - s < 8) waits = true; }
    for (let k = 0, blocked = !!lead; k < q.path.length && d < SIGHT; k++) {
      const g = q.path[k], nx = q.path[k + 1]; if (k) { if (g.most < 90) most = Math.min(most, Math.sqrt(g.most ** 2 + 3.4 * Math.max(0, d))); else if (g.run) most = Math.min(most, Math.sqrt((w.pace[g.run.road] * q.own) ** 2 + 3.4 * Math.max(0, d))); if (!blocked && g.cars.length) { const c = g.cars[g.cars.length - 1]; const gap = d + this.nose(c, now) - c.long; room(gap, v - c.v); if (c.red && gap < 8) waits = true; blocked = true; } }
      if (g.run) { for (const l of this.stops(g)) { const gap = d + l.s; if (gap < 0 || gap > SIGHT) continue; const on = l.line; if (on.shut) { if (on.shut() && able(gap)) { room(gap + 1.6, v); waits ||= gap < 5; } continue; } if (on.kind === STOP) { if (q.ok === on) continue; if (gap < 80) room(gap + 1.6, v); if (gap < 3 && v < 0.4 && (q.stood += dt) > DWELL && (q.stood > PATIENCE || clear(on, this.others(q), q))) { q.ok = on; q.stood = 0; } break; } if (lampOn(on.value, ((now % 3600) + 3600) % 3600) !== 2 && able(gap)) { room(gap + 1.6, v); waits ||= gap < 5; } }
        if (nx && q.still < GIVE) for (const m of g.links.values()) if (m !== nx) for (const c of m.cars) { const p = this.nose(c, now) - c.long; if (p < 1.5 && !blocked) room(d + g.len + p, v - c.v); } }
      else { const end = d + g.len; if (g.corner && d > 0 && d < 45 && d < v * 5 + 6 && able(d) && !this.free(q, g, now)) { room(d + 1.6, v); if (d < 4 && v < 0.5) q.wait += dt; } if (q.still < GIVE) for (const m of g.to!.into) if (m !== g) for (const c of m.cars) { const p = m.len - this.nose(c, now); if (d < 25 && (p < end - 0.01 || (Math.abs(p - end) < 0.01 && c.id < q.id))) room(end - p - c.long, v - c.v); } }
      d += g.len;
    }
    const o = w.guest; if (o && Math.hypot(o.x - q.x, o.z - q.z) < 60) { const [x, , z, ux, uz] = this.on(here, s), a = (o.x - x) * ux + (o.z - z) * uz, b = Math.abs((o.x - x) * uz - (o.z - z) * ux); if (a > 0 && a < 60 && b < 1.7) room(a - 2.6, v - (o.vx * ux + o.vz * uz)); }
    const f = w.walker, stands = q.lets; q.lets = false; if (f && Math.abs(f.a[0] - q.x) < 75 && Math.abs(f.a[1] - q.z) < 75) { const m = this.meets(q, s, f); if (m && (v < 0.5 || able(m.gap - 1)) && givesWay(f, m.at, road, m.lit, stands)) { room(m.gap - 0.6, v); q.lets = true; waits ||= m.gap < 8; } }
    if (d < 40 && !q.end) room(d + 1, v); // the road is not known any farther
    q.v = Math.min(Math.max(most, v), Math.max(0, v + Math.max(-7, AWAY * (Math.max(-1.6, 1 - (v / Math.max(0.1, most)) ** 4) - r)) * dt)); q.s = Math.max(q.s, Math.min(s, tail - 0.8)); q.red = q.v < 0.5 && waits; q.still = q.red ? 0 : q.v < 0.3 ? q.still + dt : Math.max(0, Math.min(q.still, GIVE + 4) - 2 * dt); /* not all at once, or one who gets going would stop again right away */
    while (q.s > q.path[0].len) { if (q.path.length < 2) { q.s = q.path[0].len; if (q.end) { q.dead = true; this.tally.left++; } else q.v = 0; break; } const g = q.path.shift()!, n = q.path[0]; g.cars.splice(g.cars.indexOf(q), 1); q.s -= g.len; let j = n.cars.length; while (j && n.cars[j - 1].s < q.s) j--; n.cars.splice(j, 0, q); q.past.push(g); while (q.past.length > 2 && q.past.slice(1).reduce((a, p) => a + p.len, 0) > 30) q.past.shift(); if (!n.run) { q.wait = 0; if (n.turn) this.tally.turns++; } }
    this.extend(q); const p = this.on(q.path[0], q.s); q.x = p[0]; q.y = p[1]; q.z = p[2]; q.vx = p[3] * q.v; q.vz = p[4] * q.v;
  }
  /** How much of a vehicle is there: it dwindles over the last metres of a road that the map breaks off. */
  fade(q: Car, now: number) { return q.end && q.path.length === 1 ? Math.max(0, Math.min(1, (q.path[0].len - this.nose(q, now)) / 14)) : 1; }
  /** Brings all to the time `now`. `x`, `z` and `r` are the circle they live in. */
  run(now: number, x: number, z: number, r: number, budget = 1.5, /** milliseconds for those out of the picture */ rest = budget) {
    const net = this.net; if (now < this.last - 1800) for (const q of this.cars) { q.t -= 3600; q.since -= 3600; q.shown -= 3600; if (q.kept !== undefined) q.kept -= 3600; if (q.off) q.off.t -= 3600; } /* the clock starts over every hour */ this.last = now; if (this.version !== net.version) this.mend(now); this.places(x, z, r); if (net.work(performance.now() + budget)) { const all = [...this.far, ...this.near], g = all.find((o) => o.version < 0) ?? all[this.solving++ % (all.length || 1)]; if (g && g.version !== net.version) net.solve(g); }
    if (now - this.gridAt > 0.3 || now < this.gridAt) { this.gridAt = now; this.grid.clear(); for (const q of this.cars) { const k = Math.floor(q.x / CELL) * 100003 + Math.floor(q.z / CELL), l = this.grid.get(k); if (l) l.push(q); else this.grid.set(k, [q]); } }
    // those in the picture every time; the rest in turn, for as long as there is time: on a slow machine they think less often
    let gone = false; const one = (q: Car, every: number, most: number) => { if (q.kept !== undefined) { q.t = now; if (now > q.kept || Math.hypot(q.x - x, q.z - z) > r + 15) { this.drop(q); gone = true; } return; } if (now - q.t < every * (0.75 + 0.5 * fr(q.id * 0.618))) return; if (now - q.t > most) { this.lost += now - q.t - most; q.t = now - most; } this.look(q, now); if (q.dead || Math.hypot(q.x - x, q.z - z) > r + 15 || (q.still > 75 && !this.w.seen(q.x, q.z) && ++this.tally.stuck)) { this.drop(q); gone = true; } }, all = this.cars, n = all.length, end = performance.now() + rest;
    for (const q of all) if (now - q.shown < 2) one(q, LOOK, 0.5); for (let k = 0; k < n; k++) { if ((k & 15) === 15 && performance.now() > end) break; const q = all[(this.turn = (this.turn + 1) % n)]; if (now - q.shown >= 2 && !q.dead) one(q, 0.3, MOST); } if (gone) this.cars = all.filter((q) => !q.dead);
  }
}
function seg(run: Run | null, lane: number, pts: number[][], most: number): Seg { const P = new Float64Array(pts.length * 4); let s = 0; pts.forEach(([x, y, z], k) => { if (k) s += Math.hypot(x - P[k * 4 - 4], z - P[k * 4 - 2]); P.set([x, y, z, s], k * 4); }); return { run, lane, P, len: Math.max(0.01, s), cars: [], links: new Map(), into: [], from: null, to: null, nodes: [], turn: 0, most, corner: false, minor: false, lines: null, signal: false }; }
