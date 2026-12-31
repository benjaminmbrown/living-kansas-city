import type { Lanes } from '../engine/roads.ts';
import type { Crossing } from './queues.ts';
import { lampOn, SIGNAL } from './signs.ts';

/**
 * A walk, a bike ride or a drive through the streets, starting anywhere. The way is not planned: at every corner the next street is drawn by lot, straight on more often than not and rather not where one has
 * just been. On foot or on a bicycle one also takes the paths through parks and along creeks, rather than a street where there is one. Someone on foot keeps to the sidewalk, crosses at corners, square to the street, after a look, and where there is no sidewalk goes along the edge of the road facing traffic. A bicycle keeps to
 * the right edge, a car to the right lane. It needs nothing but the streets and walks the ground is drawn from, so it works in every city. No browser parts in here. x is east, z south, in metres.
 */
export type Mode = 'walk' | 'bike' | 'drive';
const PATH = 28, STREET = 30, AVENUE = 31, HIGHWAY = 32;
/** `v` m/s on a street, an avenue and a highway; `soft` metres over which corners are rounded; `ahead` how far the way is known; `eye` metres over the ground */
export const MODES: Record<Mode, { v: [number, number, number]; soft: number; ahead: number; eye: number; gain: number; /** how quickly one turns to look where the way goes */ neck: number }> = {
  walk: { v: [1.4, 1.4, 1.4], soft: 1, ahead: 60, eye: 1.7, gain: 1.2, neck: 2.6 }, bike: { v: [5, 5.5, 5.5], soft: 2.6, ahead: 120, eye: 1.75, gain: 1, neck: 4 }, drive: { v: [10.5, 15.5, 26], soft: 5, ahead: 320, eye: 1.5, gain: 2.4, neck: 5 },
};
export interface Square { cx: number; cz: number; lanes: Lanes[]; /** footpaths */ paths?: Lanes[]; /** rows of x, z: spots along the middle of every sidewalk */ feet?: Float32Array }
export interface Road { x: number[]; y: number[]; z: number[]; s: number[]; half: number; mat: number; /** for feet and bicycles only */ path: boolean; /** driven one way only, the way it is drawn */ one: boolean; lanes: number; box: [number, number, number, number] }
export interface Arm { r: Road; /** where on it, and which way it leads off */ s: number; dir: 1 | -1; /** the way it leads, as a unit */ ux: number; uz: number }
interface Spot { x: number; y: number; z: number; /** metres from the start of the way */ d: number; mat: number }

const /** what ends this near a road meets it */ TOUCH = 2.2, /** but not at another height */ LEVEL = 1.6, CELL = 12, /** seconds one waits at most for the traffic, or one would stand there for ever */ PATIENCE = 25, /** a sidewalk is no farther than this from the edge of its street */ BESIDE = 9.5;
const along = (r: Road, s: number): [number, number, number, number, number] => { let lo = 0, hi = r.s.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.s[m] <= s) lo = m; else hi = m; } const L = r.s[hi] - r.s[lo] || 1, t = Math.min(1, Math.max(0, (s - r.s[lo]) / L)), dx = r.x[hi] - r.x[lo], dz = r.z[hi] - r.z[lo]; return [r.x[lo] + dx * t, r.y[lo] + (r.y[hi] - r.y[lo]) * t, r.z[lo] + dz * t, dx / L, dz / L]; };
const nearest = (r: Road, x: number, z: number) => { let best = 1e9, at = 0, y = 0; for (let k = 0; k + 1 < r.x.length; k++) { const dx = r.x[k + 1] - r.x[k], dz = r.z[k + 1] - r.z[k], t = Math.min(1, Math.max(0, ((x - r.x[k]) * dx + (z - r.z[k]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(r.x[k] + dx * t - x, r.z[k] + dz * t - z); if (d < best) { best = d; at = r.s[k] + (r.s[k + 1] - r.s[k]) * t; y = r.y[k] + (r.y[k + 1] - r.y[k]) * t; } } return { d: best, s: at, y }; };
const len = (r: Road) => r.s[r.s.length - 1];

/** The streets round a spot, from the squares of the map that are there. */
export class Streets {
  private roads = new WeakMap<Lanes, Road[]>(); private walks = new WeakMap<Float32Array, Map<number, number[]>>();
  /** whether paths count: a driver sees none */ paths = true;
  constructor(private squares: (x: number, z: number, r: number) => Iterable<Square>) {}
  private of(l: Lanes, cx: number, cz: number): Road[] {
    let out = this.roads.get(l); if (out) return out; out = [];
    for (let k = 0; k < l.ways.length; k += 6) {
      const [from, to, mat, wide, info] = l.ways.subarray(k, k + 6); if ((mat < STREET && mat !== PATH) || mat > HIGHWAY || wide >= 254) continue; const r: Road = { x: [], y: [], z: [], s: [], half: wide / 8, mat, path: mat === PATH, one: mat !== PATH && (info & 16) > 0, lanes: Math.max(1, info % 16), box: [1e9, 1e9, -1e9, -1e9] };
      for (let v = from; v < to; v++) { const x = l.at[v * 4] + cx, z = l.at[v * 4 + 2] + cz, n = r.x.length, d = n ? Math.hypot(x - r.x[n - 1], z - r.z[n - 1]) : 0; if (n && d < 0.05) continue; r.x.push(x); r.y.push(l.at[v * 4 + 1]); r.z.push(z); r.s.push(n ? r.s[n - 1] + d : 0); r.box = [Math.min(r.box[0], x), Math.min(r.box[1], z), Math.max(r.box[2], x), Math.max(r.box[3], z)]; }
      if (r.x.length > 1) out.push(r);
    }
    this.roads.set(l, out); return out;
  }
  /** Roads whose box comes within `m` metres of another box. */
  private *by(b: Road['box'], m: number): Generator<Road> { const x = (b[0] + b[2]) / 2, z = (b[1] + b[3]) / 2; for (const t of this.squares(x, z, Math.max(b[2] - b[0], b[3] - b[1]) / 2 + m)) for (const l of this.paths && t.paths ? [...t.lanes, ...t.paths] : t.lanes) for (const r of this.of(l, t.cx, t.cz)) if (r.box[0] < b[2] + m && r.box[2] > b[0] - m && r.box[1] < b[3] + m && r.box[3] > b[1] - m) yield r; }
  /** How far along a road the others meet it, in order. */
  meets(r: Road): number[] {
    const at: number[] = []; for (const o of this.by(r.box, TOUCH)) {
      if (o === r) continue; for (const k of [0, o.x.length - 1]) { const n = nearest(r, o.x[k], o.z[k]); if (n.d < TOUCH && Math.abs(n.y - o.y[k]) < LEVEL) at.push(n.s); } for (const k of [0, r.x.length - 1]) { const n = nearest(o, r.x[k], r.z[k]); if (n.d < TOUCH && Math.abs(n.y - r.y[k]) < LEVEL) at.push(r.s[k]); }
      for (let i = 0; i + 1 < r.x.length; i++) for (let j = 0; j + 1 < o.x.length; j++) { const ax = r.x[i + 1] - r.x[i], az = r.z[i + 1] - r.z[i], bx = o.x[j + 1] - o.x[j], bz = o.z[j + 1] - o.z[j], D = ax * bz - az * bx; if (Math.abs(D) < 1e-6) continue; const px = o.x[j] - r.x[i], pz = o.z[j] - r.z[i], t = (px * bz - pz * bx) / D, u = (px * az - pz * ax) / D; if (t < 0 || t > 1 || u < 0 || u > 1) continue; if (Math.abs(r.y[i] + (r.y[i + 1] - r.y[i]) * t - o.y[j] - (o.y[j + 1] - o.y[j]) * u) < LEVEL) at.push(r.s[i] + (r.s[i + 1] - r.s[i]) * t); }
    }
    return at.sort((a, b) => a - b).filter((s, i, l) => !i || s - l[i - 1] > 0.5);
  }
  /** The streets that lead away from a spot, clockwise from north. */
  arms(x: number, y: number, z: number): Arm[] {
    const out: Arm[] = []; for (const r of this.by([x, z, x, z], TOUCH + 1)) { const n = nearest(r, x, z); if (n.d > TOUCH + 0.8 || Math.abs(n.y - y) > LEVEL) continue; for (const dir of [1, -1] as const) { const left = dir > 0 ? len(r) - n.s : n.s; if (left < 3.5) continue; const [ax, , az] = along(r, n.s + dir * Math.min(12, left)), L = Math.hypot(ax - x, az - z) || 1; out.push({ r, s: n.s, dir, ux: (ax - x) / L, uz: (az - z) / L }); } }
    out.sort((a, b) => bearing(a.ux, a.uz) - bearing(b.ux, b.uz)); return out.filter((a, i) => !out.some((b, j) => j < i && a.ux * b.ux + a.uz * b.uz > 0.996)); // one laid over another
  }
  /** Metres from the middle of a road to its sidewalk on one side (1 right of the way it is drawn, -1 left), if there is one. */
  foot(r: Road, s: number, side: 1 | -1): number | null {
    const [x, , z, ux, uz] = along(r, s); let best = 1e9; const lo = r.half - 0.3, hi = r.half + BESIDE;
    for (const t of this.squares(x, z, 20)) { if (!t.feet) continue; let m = this.walks.get(t.feet); if (!m) { m = new Map(); for (let k = 0; k < t.feet.length; k += 2) { const key = Math.floor((t.feet[k] + t.cx) / CELL) * 1e6 + Math.floor((t.feet[k + 1] + t.cz) / CELL), l = m.get(key); if (l) l.push(k); else m.set(key, [k]); } this.walks.set(t.feet, m); }
      const cx = Math.floor((x - uz * side * r.half) / CELL), cz = Math.floor((z + ux * side * r.half) / CELL); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const k of m.get((cx + i) * 1e6 + cz + j) ?? []) { const dx = t.feet[k] + t.cx - x, dz = t.feet[k + 1] + t.cz - z, a = dx * ux + dz * uz, c = (dz * ux - dx * uz) * side; if (Math.abs(a) < 2.6 && c > lo && c < hi) best = Math.min(best, c); } }
    return best < 1e9 ? best : null;
  }
  /** The road under somebody who drives at a spot, the way they go. */
  under(x: number, z: number, ux: number, uz: number): Arm | null {
    this.paths = false; let best: Arm | null = null, least = 4; for (const r of this.by([x, z, x, z], 25)) { const n = nearest(r, x, z), [, , , a, b] = along(r, n.s), on = a * ux + b * uz, d = Math.max(0, n.d - r.half) + n.d * 0.05 + (1 - Math.abs(on)) * 12; if (d >= least || (r.one && on < 0)) continue; least = d; const dir = on < 0 ? -1 : 1; best = { r, s: n.s, dir, ux: a * dir, uz: b * dir }; } return best;
  }
  /** The best street to set out on near a spot. */
  start(x: number, z: number, mode: Mode, reach = 700): Arm | null {
    this.paths = mode !== 'drive'; let best: Arm | null = null, least = 1e9; for (const r of this.by([x, z, x, z], reach)) { if (!allowed(r, mode)) continue; const n = nearest(r, x, z), d = n.d + (r.path ? 0 : (r.mat - STREET) * 60) + (len(r) < 30 ? 80 : 0); if (n.d > reach || d >= least) continue; const [, , , ux, uz] = along(r, n.s), dir = r.one || n.s < len(r) / 2 ? 1 : -1; least = d; best = { r, s: n.s, dir, ux: ux * dir, uz: uz * dir }; } return best;
  }
}
const bearing = (x: number, z: number) => (Math.atan2(x, -z) + Math.PI * 2) % (Math.PI * 2);
const allowed = (r: Road, mode: Mode) => mode === 'drive' || r.mat < HIGHWAY;
/** Where a line `a` to the side of one arm and a line `b` to the side of the next cross; both looking outward, positive to the right. */
function cross(i: Arm, a: number, j: Arm, b: number): [number, number] | null { const D = i.ux * j.uz - i.uz * j.ux; if (Math.abs(D) < 0.3) return null; const px = -j.uz * b + i.uz * a, pz = j.ux * b - i.ux * a, t = (px * j.uz - pz * j.ux) / D; return [-i.uz * a + i.ux * t, i.ux * a + i.uz * t]; }

export class Outing {
  way: Spot[] = []; /** metres along it */ at = 0; speed = 0; /** 1 or -1 to turn right or left at the next corner */ wish: -1 | 0 | 1 = 0; /** the way goes no farther */ over = false;
  /** metres to the next vehicle in the lane, if there is one */ gap = Infinity; /** the next light or stop sign on the road, metres off, and the time its lamps go by */ line: { on: { kind: number; value: number; shut?: () => boolean }; left: number } | null = null; clock = 0; /** is the street ahead of a stop sign free, and is it clear to walk from one curb to the other? */ free: ((on: any) => boolean) | null = null; crossable: ((a: [number, number], b: [number, number]) => boolean) | null = null; /** does the traffic light let one walk over? null where there is none */ light: ((a: [number, number], b: [number, number]) => boolean | null) | null = null; /** does one stand at a curb because of a light? */ red = false; /** the street one goes over on foot just now, or waits to go over */ crossing: Crossing | null = null; private stepped = 0; private heeded: object | null = null; private stood = 0; private arm: Arm; private side: 1 | -1 = 1; private been: Road[] = []; private stops: { d: number; t: number; a: [number, number]; b: [number, number] }[] = []; /** where the way could still go otherwise: the state before each leg */ private corners: { d: number; n: number; arm: Arm; side: 1 | -1 }[] = []; private face: number | null = null; private late = 0; private from = 0;
  constructor(private st: Streets, public mode: Mode, start: Arm, private lot: () => number = Math.random) {
    st.paths = mode !== 'drive'; this.arm = start; if (mode === 'walk') this.side = this.pick(start, [0, 0]); const [x, y, z] = along(start.r, start.s), o = this.off(start, this.side, start.s); this.add(x - start.uz * o * this.side, y, z + start.ux * o * this.side, start.r.mat); this.extend();
  }
  /** Metres from the middle of the street to where one goes, on a side seen the way one goes. */
  private off(a: Arm, side: 1 | -1, s: number): number {
    const r = a.r; if (r.path) return 0; if (this.mode === 'bike') return r.one && r.mat === STREET ? r.half - 0.9 : Math.max(0.5, r.half - 0.9); if (this.mode === 'drive') { const lw = (r.half * 2 - [2, 1.6, 2.4][r.mat - STREET]) / r.lanes; return r.lanes < 2 ? 0 : (r.lanes / 2 - 0.5) * lw; }
    for (const d of [0, 7, -7, 14, -14, 22, -22]) { const f = s + d >= 0 && s + d <= len(r) ? this.st.foot(r, s + d, (side * a.dir) as 1 | -1) : null; if (f != null) return f; } /* over a short gap one goes straight on */ return (r.mat === STREET ? Math.max(0.6, r.half - 0.7) : r.half + 1.4);
  }
  /** On which side of a street there is a sidewalk, less what it costs to get there. */
  private pick(a: Arm, cost: [number, number]): 1 | -1 { const L = a.dir > 0 ? len(a.r) - a.s : a.s, n = Math.min(8, Math.max(1, Math.floor(L / 12))), has = (side: 1 | -1) => { let c = 0; for (let k = 1; k <= n; k++) if (this.st.foot(a.r, a.s + (a.dir * L * k) / (n + 1), (side * a.dir) as 1 | -1) != null) c++; return c / n; }; return has(1) - cost[0] > has(-1) - cost[1] + 0.1 ? 1 : -1; }
  private add(x: number, y: number, z: number, mat: number) { const l = this.way[this.way.length - 1], d = l ? Math.hypot(x - l.x, z - l.z) : 0; if (l && d < 0.02) return; this.way.push({ x, y, z, d: l ? l.d + d : 0, mat }); }
  get end() { return this.way[this.way.length - 1].d; }
  /** Goes on with the way as far as it has to be known. */
  extend() {
    for (let n = 0; n < 40 && !this.over && this.end - this.at < MODES[this.mode].ahead; n++) {
      const { r, s, dir } = this.arm, side = this.side, next = dir > 0 ? this.st.meets(r).find((q) => q > s + 1.5) ?? len(r) : this.st.meets(r).reverse().find((q) => q < s - 1.5) ?? 0, [x, y, z] = along(r, next), arms = this.st.arms(x, y, z), back = arms.reduce((b, a, i) => { const [, , , ux, uz] = along(r, next), c = -(a.ux * ux + a.uz * uz) * dir + (a.r === r && a.dir === -dir ? 1 : 0); return c > b[1] ? [i, c] : b; }, [-1, 0.5])[0];
      const border = [x, z].some((v) => Math.abs(v / 1000 - Math.round(v / 1000)) < 0.002); if (arms.length < 2 && border && this.late < 8) return; // the next square is on its way
      const i = back < 0 ? 0 : back; if (!arms.length) { this.over = true; return; } const j = this.choose(arms, i); if (j < 0) { this.over = true; return; } this.late = 0; this.corners.push({ d: this.end + Math.max(0, Math.abs(next - s) - 12), n: this.way.length, arm: this.arm, side }); this.been.push(r); if (this.been.length > 24) this.been.shift();
      if (this.mode === 'walk') this.walkOver(arms, i, j, x, y, z, next); else { const a = arms[i], b = arms[j], oa = this.off(this.arm, 1, next), ob = this.off(b, 1, b.s + b.dir * 6), c = j === i ? null : cross(a, -oa, b, ob); const ta = c ? c[0] * a.ux + c[1] * a.uz : 3, tb = c ? c[0] * b.ux + c[1] * b.uz : 3;
        this.leg(next, Math.max(0, ta) + 0.5); if (c && Math.hypot(c[0], c[1]) < 40) this.add(x + c[0], y, z + c[1], r.mat); else if (j === i) this.round(x, y, z, a, oa, r.mat); this.arm = { ...b, s: b.s + b.dir * Math.min(Math.max(0, tb) + 0.5, 25) }; }
    }
  }
  /** Along the street to `trim` metres before a corner at `to`. */
  private leg(to: number, trim: number) { const { r, s, dir } = this.arm, L = Math.abs(to - s) - trim; let o = -1; for (let k = 0, n = Math.max(1, Math.ceil(L / 4)); k <= n && L > 0; k++) { const q = s + (dir * L * k) / n, want = this.off(this.arm, this.side, q); o = o < 0 ? want : o + Math.max(-0.9, Math.min(0.9, want - o)); const [x, y, z, ux, uz] = along(r, q); this.add(x - uz * dir * o * this.side, y, z + ux * dir * o * this.side, r.mat); } }
  /** Round the end of a dead end, from its one side to the other. */
  private round(x: number, y: number, z: number, a: Arm, o: number, mat: number) { const R = Math.max(1.5, o); for (let k = 0; k <= 6; k++) { const t = ((k / 6) * Math.PI) - Math.PI / 2, side = Math.sin(t) * this.side, f = Math.cos(t); this.add(x - a.ux * f * R - a.uz * side * R, y, z - a.uz * f * R + a.ux * side * R, mat); } }
  private walkOver(arms: Arm[], i: number, j: number, x: number, y: number, z: number, next: number) {
    const N = arms.length, side = this.side, mod = (k: number) => ((k % N) + N) % N;
    if (N === 1 || i === j) { const o = this.off(this.arm, side, next); this.leg(next, 1); this.arm = { ...arms[i], s: arms[i].s + arms[i].dir }; if (this.pick(this.arm, [0.1, 0]) > 0 === side > 0) this.round(x, y, z, arms[i], o, this.arm.r.mat); else this.side = side > 0 ? -1 : 1; /* there is only this one sidewalk to go back on */ return; }
    // a corner lies between each arm and the next one clockwise; the two sidewalks there meet in a point
    const gap = mod(side > 0 ? i - 1 : i), reach = (a: Arm, s: 1 | -1) => this.off(a, s, a.s + a.dir * Math.min(14, (a.dir > 0 ? len(a.r) - a.s : a.s) * 0.6));
    const corner = (k: number): [number, number] => { const a = arms[mod(k)], b = arms[mod(k + 1)], oa = reach(a, 1), ob = reach(b, -1), c = cross(a, oa, b, -ob), far = Math.max(oa, ob); if (c && Math.hypot(c[0], c[1]) < far * 2.6 + 4) return c; let turn = bearing(b.ux, b.uz) - bearing(a.ux, a.uz); if (turn <= 0.001) turn += Math.PI * 2; const m = bearing(a.ux, a.uz) + turn / 2; return [Math.sin(m) * far, -Math.cos(m) * far]; };
    const price = (k: number) => (arms[mod(k)].r.path ? 0 : [0.22, 0.45, 3][arms[mod(k)].r.mat - STREET]), route = (g: number, to: number) => { const cw: number[] = [], ccw: number[] = []; for (let k = g; mod(k) !== to; k++) cw.push(mod(k + 1)); for (let k = g; mod(k) !== to; k--) ccw.push(mod(k)); const sum = (l: number[]) => l.reduce((q, k) => q + price(k), 0); return sum(cw) <= sum(ccw) ? { step: 1, over: cw, cost: sum(cw) } : { step: -1, over: ccw, cost: sum(ccw) }; };
    const right = route(gap, j), left = route(gap, mod(j - 1)), out = this.pick(arms[j], [right.cost, left.cost]), go = out > 0 ? right : left; let g = gap, c = corner(g); const a = arms[i]; this.leg(next, Math.max(0, c[0] * a.ux + c[1] * a.uz) + 0.4); this.add(x + c[0], y, z + c[1], this.arm.r.mat);
    for (const k of go.over) { const wide = arms[k].r.mat > STREET; const from = this.way[this.way.length - 1]; g = mod(g + go.step); c = corner(g); if (!arms[k].r.path) this.stops.push({ d: this.end, t: wide ? 2.2 : 0.9, a: [from.x, from.z], b: [x + c[0], z + c[1]] }); this.add(x + c[0], y, z + c[1], arms[k].r.mat); }
    const b = arms[j]; this.side = out; this.arm = { ...b, s: b.s + b.dir * Math.min(Math.max(0, c[0] * b.ux + c[1] * b.uz) + 0.4, Math.max(1.6, (b.dir > 0 ? len(b.r) - b.s : b.s) - 2)) };
  }
  /** Which arm to take, coming in on arm `i`. */
  private choose(arms: Arm[], i: number): number {
    const a = arms[i], ok = (b: Arm) => allowed(b.r, this.mode) && (this.mode === 'walk' || !b.r.one || b.dir > 0), turn = (b: Arm) => { let t = bearing(b.ux, b.uz) - bearing(-a.ux, -a.uz); if (t > Math.PI) t -= 2 * Math.PI; if (t < -Math.PI) t += 2 * Math.PI; return t; }; const can = arms.map((b, k) => k).filter((k) => k !== i && ok(arms[k]));
    if (!can.length) return ok(a) ? i : -1; if (can.length === 1) return can[0];
    if (this.wish) { const k = can.filter((q) => turn(arms[q]) * this.wish > 0.45).sort((p, q) => Math.abs(Math.abs(turn(arms[p])) - 1.57) - Math.abs(Math.abs(turn(arms[q])) - 1.57))[0]; if (k != null) { this.wish = 0; return k; } }
    const w = can.map((k) => { const b = arms[k], t = Math.abs(turn(b)); let v = t < 0.5 ? 3 : t < 2.2 ? 1 : 0.1; if (this.been.includes(b.r)) v *= 0.15; if (b.r.mat === HIGHWAY) v *= 0.4; if (this.mode !== 'drive' && b.r.mat === AVENUE) v *= 0.45; if (b.r.path) v *= Math.abs((b.dir > 0 ? len(b.r) : 0) - b.s) > 40 ? 3 : 0.5; /* rather not into a dead end */ const L = b.dir > 0 ? len(b.r) : 0, on = this.st.meets(b.r); if (!on.some((s) => (s - b.s) * b.dir > 2)) { const [x, , z] = along(b.r, L); if (![x, z].some((q) => Math.abs(q / 1000 - Math.round(q / 1000)) < 0.002)) v *= 0.08; } return v; });
    let r = this.lot() * w.reduce((p, q) => p + q, 0); for (let k = 0; k < can.length; k++) if ((r -= w[k]) < 0) return can[k]; return can[can.length - 1];
  }
  private raw(d: number): Spot { const W = this.way; let lo = Math.min(this.from, W.length - 1); while (lo > 0 && W[lo].d > d) lo--; while (lo + 2 < W.length && W[lo + 1].d <= d) lo++; const a = W[lo], b = W[lo + 1] ?? a, t = Math.min(1, Math.max(0, (d - a.d) / (b.d - a.d || 1))); return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, d, mat: b.mat }; }
  /** The way with its corners rounded. */
  point(d: number): Spot { const w = MODES[this.mode].soft; let x = 0, y = 0, z = 0; for (let k = -4; k <= 4; k++) { const q = this.raw(Math.max(this.way[0].d, Math.min(this.end, d + (k * w) / 4))); x += q.x / 9; y += q.y / 9; z += q.z / 9; } return { ...this.raw(d), x, y, z }; }
  /** Which way one looks: a little ahead. */
  heading(d = this.at): number { const w = MODES[this.mode].soft, a = this.point(Math.max(this.way[0].d, d - w * 0.5)), b = this.point(Math.min(this.end, d + w * 1.8)); return (bearing(b.x - a.x, b.z - a.z) * 180) / Math.PI; }
  /** Turn off at the next corner that is not already too near: what was drawn beyond it is thrown away. */
  turn(way: -1 | 1) { this.wish = way; const k = this.corners.findIndex((c) => c.d > this.at + 2 + this.speed * 1.6); if (k < 0) return; const c = this.corners[k]; this.way.length = c.n; this.arm = c.arm; this.side = c.side; this.over = false; this.corners.length = k; this.stops = this.stops.filter((s) => s.d < c.d); this.extend(); }
  /** Goes on for `dt` seconds. */
  step(dt: number) {
    const M = MODES[this.mode], here = this.raw(this.at); this.late += dt; this.extend(); let v = M.v[here.mat - STREET] ?? M.v[0];
    if (this.mode !== 'walk') for (let q = 0; q < 60; q += 5) { let t = Math.abs(this.heading(this.at + q + 5) - this.heading(this.at + q)); if (t > 180) t = 360 - t; const most = Math.max(this.mode === 'bike' ? 2.6 : 3.6, M.v[0] * (1 - Math.max(0, t - 6) / 34)); if (t > 6) v = Math.min(v, Math.sqrt(most * most + 2 * 2 * q)); }
    if (this.line && this.mode !== 'walk' && this.line.left < (this.corners[0]?.d ?? Infinity) + 14 - this.at) { // not one beyond the corner where one turns off, or it is not theirs
      const { on, left: to } = this.line, room = to - (this.mode === 'drive' ? 2.6 : 1.2), able = (this.speed * this.speed) / (2 * 3.4) < Math.max(0.3, room), must = on.shut ? on.shut() && able && room > -1 : on.kind === SIGNAL ? lampOn(on.value, this.clock) !== 2 && able && room > -1 : this.heeded !== on && room > -1;
      if (must) { v = Math.min(v, Math.sqrt(2 * 2.2 * Math.max(0, room))); if (room < 0.4) v = 0; if (on.kind !== SIGNAL && !on.shut && room < 1.2 && this.speed < 0.3 && (this.stood += dt) > 1.3 && (this.stood > PATIENCE || !this.free || this.free(on))) { this.heeded = on; this.stood = 0; } }
    }
    if (this.gap < 1e3) v = Math.min(v, Math.max(0, (this.gap - 5) / 1.4)); const left = this.end - this.at - 1; v = Math.min(v, Math.sqrt(Math.max(0, 4 * left)));
    const s = this.stops[0]; if (s && this.at >= s.d - 0.6) { this.red = this.light?.(s.a, s.b) === false; s.t = this.red ? Math.max(Math.min(s.t, 0), s.t - dt) : s.t - dt; v = 0; if (s.t <= 0 && !this.red && (s.t < -PATIENCE || !this.crossable || this.crossable(s.a, s.b))) { this.stops.shift(); this.stepped = this.at; this.crossing = { a: s.a, b: s.b, on: 0, waits: 0 }; } else this.crossing = { a: s.a, b: s.b, on: null, waits: Math.max(0, -s.t) }; } else if (this.crossing) { const c = this.crossing, on = this.at - this.stepped; this.crossing = c.on == null || on > Math.hypot(c.b[0] - c.a[0], c.b[1] - c.a[1]) + 0.6 ? null : { ...c, on }; }
    this.speed += Math.max(-M.gain * 2.2 * dt, Math.min(M.gain * dt, v - this.speed)); if (this.speed < 0) this.speed = 0; this.at = Math.min(this.end, this.at + this.speed * dt);
    while (this.from + 2 < this.way.length && this.way[this.from + 1].d < this.at - 30) this.from++; if (this.from > 200) { this.way.splice(0, this.from); for (const c of this.corners) c.n -= this.from; this.from = 0; } while (this.corners[0]?.d < this.at) this.corners.shift();
    if (this.over && left < 0.5) return null; const p = this.point(this.at); const by = ((((this.heading() - (this.face ??= this.heading())) % 360) + 540) % 360) - 180, most = 110 * dt; this.face += Math.max(-most, Math.min(most, by * (1 - Math.exp(-dt * M.neck)))); return { x: p.x, y: p.y, z: p.z, az: this.face };
  }
}
