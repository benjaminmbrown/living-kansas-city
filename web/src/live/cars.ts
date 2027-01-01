/**
 * The simulated street traffic near the camera, as small models with a way of their own (live/trips.ts). Farther off it is only painted on the road by the ground shader (engine/ground.ts), which has a row of spots for every lane that
 * moves along; `spots` here is the same row. `uCars` says where the one ends and the other begins: a painted vehicle that comes into the circle becomes a model right there. All of it is made up: no real vehicle is shown.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { THROUGH, type Lanes } from '../engine/roads.ts';
import { Batch, MODELS } from './models.ts';
import { clear, crossable, type Crossing, type Line, linesOn, type Mover } from './queues.ts';
import { lightOver, type Sign, walkOn } from './signs.ts';
import { Seen, WORDS } from './movers.ts';
import { along, type Square, StreetNet, type Strip } from './streetnet.ts';
import { type Car, type Slot, Trips } from './trips.ts';

const STREET = 30, HIGHWAY = 32, /** metres from one spot of a lane to the next, on streets, avenues and highways, as in the shader */ GAPS = [74, 38, 42];
const fr = (v: number) => v - Math.floor(v), step = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
/** The draws of engine/env.ts. */
export const h11 = (p: number) => { p = fr(p * 0.1031); p *= p + 33.33; p *= p + p; return fr(p); };
export const h21 = (x: number, y: number) => { let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a; const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33); a += d; b += d; c += d; return fr((a + b) * c); };

/** How many of a hundred vehicles are of each kind, by street, avenue and highway. Assumed, not counted: long-haul trucks keep to the highways, and what serves homes is on the streets. */
export const MIX: Record<string, [number, number, number]> = {
  sedan: [30, 30, 27], hatch: [9, 8, 6], suv: [31, 29, 26], pickup: [17, 17, 15], minivan: [6, 5, 4], van: [3, 4, 4], motorcycle: [1, 1, 1],
  boxtruck: [1.6, 3, 4], utility: [1, 1.2, 0.8], dump: [0.2, 0.8, 1.2], garbage: [0.2, 0.2, 0], rig: [0, 0.8, 11],
};
const KINDS = Object.keys(MIX), TOTAL = [0, 1, 2].map((r) => KINDS.reduce((s, k) => s + MIX[k][r], 0));
/** `road` 0 for a street, 1 an avenue, 2 a highway; `u` from 0 to 1 */
export function kindOf(road: number, u: number): string { let left = u * TOTAL[road]; for (const k of KINDS) { left -= MIX[k][road]; if (left < 0) return k; } return 'sedan'; }
/** Metres from the front to the back of the one with number `u`. */
export const longOf = (road: number, u: number) => { const k = kindOf(road, u); return k === 'rig' ? 22 : MODELS[k].len; };
/** With snow on the ground the city's trucks are out with their plows, mostly on the wider roads. `v` from 0 to 1 */
export function inSnow(kind: string, road: number, v: number): string { return kind === 'dump' || kind === 'garbage' || ((kind === 'boxtruck' || kind === 'utility' || kind === 'pickup') && v < [0.06, 0.16, 0.14][road]) ? 'plowing' : kind; }
const PLOWS = ['#b8762c', '#d8d6cd', '#a9552c', '#c9a23c'];
export const PAINT = ['#e9e9e6', '#e9e9e6', '#e9e9e6', '#17181a', '#17181a', '#17181a', '#6d7175', '#6d7175', '#a9adb0', '#a9adb0', '#2c3440', '#414c5a', '#542a28', '#653430', '#3a443c', '#5f564a', '#a89f8e', '#42332f'];
const WORK = ['#efefec', '#efefec', '#efefec', '#efefec', '#b9a05a', '#4e5c6c', '#6a3f3a', '#5a665a'], TRAILER = ['#f0f0ed', '#f0f0ed', '#f0f0ed', '#cfd3d6', '#b9bdc0', '#8c9196', '#4a5664', '#69463f'], HAULS = ['trailer', 'trailer', 'trailer', 'trailer', 'tanktrailer', 'flatbed'];

/** The share of a lane's spots that have a car, as in the shader. `inward` from -1 to 1: how squarely the lane leads to the middle of the city. */
export function filled(mat: number, lanes: number, id: number, busy: number, lean: number, inward: number): number {
  if (mat === STREET) return (lanes > 2 ? 0.3 : id & THROUGH ? 0.2 : 0.02) * busy;
  return Math.min(0.95, Math.max(0, busy * (mat === HIGHWAY ? 0.92 : 0.72) * (1 + 0.4 * lean * inward)));
}
export interface Spot { /** metres along the road of its middle */ at: number; /** 1 along the road, -1 against it */ dir: number; /** metres to the right of the middle of the road */ side: number; /** 0 to 1, its own number for the kind, the paint and the rest */ seed: number }
/** Every vehicle on the piece of road from `a` to `b` metres. `drive` metres driven so far on streets, avenues and highways; `den` the share of full spots by direction. */
export function spots(mat: number, w8: number, info: number, id: number, a: number, b: number, drive: [number, number, number], den: (dir: number) => number, out: Spot[]) {
  const n = Math.max(1, info % 16), one = info % 32 >= 16, r = mat - STREET, lw = (w8 / 4 - [2, 1.6, 2.4][r]) / n, gap = GAPS[r];
  for (let ln = 0; ln < n; ln++) {
    const dir = one || ln >= Math.floor(n / 2) ? 1 : -1, own = 0.9 + 0.2 * h11(ln + 3), gone = drive[r] * own, d = den(dir), s0 = (dir > 0 ? a : -b) - gone, s1 = (dir > 0 ? b : -a) - gone;
    const spot = (c: number) => (h21(c + ln * 17 + id * 61, info + 7 + id * 3) >= d ? null : (c + 0.5) * gap + (h11(c * 3.7 + ln) - 0.5) * gap * 0.4), seed = (c: number) => h21(c * 1.7 + ln * 5 + 3, id * 7 + info + 11), side = (ln + 0.5 - n / 2) * lw;
    for (let c = Math.floor(s0 / gap); c <= Math.floor(s1 / gap); c++) {
      const s = spot(c); if (s == null || s < s0 || s > s1) continue; out.push({ at: dir * (s + gone), dir, side, seed: seed(c) });
    }
  }
}

/** metres per pixel from which a vehicle is only a few pixels long, and paint will do */
const FAR = 0.95;
interface Look { kind: string; paint: string; haul: string; hauled: string; own: number }
/** What the vehicle with a number looks like on a kind of road. */
function look(road: number, seed: number): Look {
  const u = fr(seed * 977), v = fr(seed * 4409), usual = kindOf(road, seed), kind = U.uSnow.value > 0.25 ? inSnow(usual, road, v) : usual, pick = (c: string[], r: number) => c[Math.floor(r * c.length)], haul = pick(HAULS, v);
  return { kind, paint: pick(kind === 'rig' ? PAINT : kind === 'plowing' ? PLOWS : /^(van|boxtruck|utility|dump|garbage)$/.test(kind) ? WORK : PAINT, u), haul, hauled: haul === 'trailer' ? pick(TRAILER, u) : '#c9cdd0', own: u };
}
/** Somebody who drives among them: no car runs into them, `gap` is how far off the next one in their lane is, and `line` the next line to stop at on their road, `left` metres away. */
export interface Driver { x: number; z: number; ux: number; uz: number; gap: number; line: { on: Line; left: number } | null }
const inward = (t: Strip, x: number, z: number) => { const e = t.x.length - 1, ux = t.x[e] - t.x[0], uz = t.z[e] - t.z[0], far = Math.hypot(x, z) || 1; return (-(ux * x + uz * z) / (far * (Math.hypot(ux, uz) || 1))) * step(1500, 5000, far); };
interface Known { square: Square; /** the middle of the strip, and half its length */ x: number; z: number; r: number; /** on the ground, where the signals are; not a bridge */ flat: boolean; /** from -1 to 1: how squarely it leads to the middle of the city as it is drawn */ inward: number; stops?: [Line[], Line[]] }
/** The next share of the circle, when drivers miss the share `lag` of their time. */
export const shrink = (span: number, lag: number, dt: number) => (lag > 0.1 ? Math.max(0.4, span - 0.1 * dt) : lag < 0.02 ? Math.min(1, span + 0.01 * dt) : span);
/** Gives what waits in `queue` to `take`, in order, until the time is up, but at least `least`. */
export function serve<T>(queue: T[], take: (t: T) => void, end: number, least: number, now: () => number = () => performance.now()) { let n = 0; while (n < queue.length && (n < least || now() < end)) take(queue[n++]); queue.splice(0, n); }
export class Cars {
  movers = new Seen('traffic'); group = new THREE.Group(); /** how many are drawn */ count = 0; driver: Driver | null = null; /** somebody who goes over a street on foot */ walker: Crossing | null = null; /** how fast each kind of road is now, in metres a second */ pace: [number, number, number] = [7.5, 10, 24];
  net = new StreetNet(); trips: Trips; private known = new WeakMap<Strip, Known>(); private looks = new WeakMap<Car, { snow: boolean; look: Look }>(); private guest: Mover | null = null;
  private batch = new Map<string, Batch>(); private beams: THREE.InstancedMesh; private list: Spot[] = []; /** when it is enough of looking up signals for one picture */ private enough = 0; /** when this picture's work began */ private begun = 0; /** the circle as it was when painted ones last came in, and when that was */ private was = { x: 0, z: 0, r: 0, t: 0 }; private counted = 0; private then = 0; private missed = 0; private lag = 0; /** the share of the circle that this machine keeps up with, see `keep` */ private span = 1; private frame = 0; /** how busy it was when all roads were last filled */ private busy = 0; private fresh = new Set<Square>(); /** painted ones still to come in: not all in one picture */ private queue: Slot[] = []; /** how many of them, the first ones, are in the picture */ private awaited = 0;
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private C = new THREE.Color(); private view = new THREE.Frustum(); private ball = new THREE.Sphere();
  /** Is the street ahead of a stop sign free, for the one who drives among them? */ freeForMe = (l: Line) => clear(l, this.trips.cars); crossable = (a: [number, number], b: [number, number]) => crossable(a, b, this.guest ? [...this.trips.cars, this.guest] : this.trips.cars, 1.4, 6);
  /** Does the traffic light let one walk from curb to curb? null where there is none. */ light = (a: [number, number], b: [number, number]): boolean | null => { const s = lightOver(a, b, this.signs((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 60) ?? []); return s && walkOn(s.value, U.uTime.value, Math.hypot(b[0] - a[0], b[1] - a[1])); };
  constructor(private en: Engine, private on: () => boolean, /** the signals and signs round a spot; null until they are there */ private signs: (x: number, z: number, r: number) => Sign[] | null = () => null) {
    const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); q.translate(0, 0, -0.5);
    this.beams = new THREE.InstancedMesh(q, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: 'varying vec2 vU; void main(){ vU=vec2(position.x*2.,-position.z); gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); gl_Position.z-=.0012*gl_Position.w; }', fragmentShader: 'precision highp float; uniform float uLamps,uWet; varying vec2 vU; void main(){ float w=.22+.6*max(0.,vU.y), x=abs(vU.x)/w; gl_FragColor=vec4(vec3(1.,.94,.80)*exp(-x*x*2.)*smoothstep(0.,.06,vU.y)*pow(max(0.,1.-vU.y),1.6)*(1.-smoothstep(.8,1.,abs(vU.x)))*max(uLamps,uWet*.35)*.55,1.); }' }), 4000);
    this.beams.frustumCulled = false; this.beams.renderOrder = 7; this.beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(this.beams); this.group.visible = false; en.scene.add(this.group); const self = this;
    this.movers.trip = (id) => this.trips.trip(id); this.trips = new Trips(this.net, { lines: (t, dir) => this.stops(t)?.[dir > 0 ? 0 : 1] ?? null, get pace() { return self.pace; }, get lean() { return U.uLean.value; }, get guest() { return self.guest; }, get walker() { return self.walker; }, long: longOf, want: (r) => { const t = r.strip, w = this.known.get(t); return w ? (filled(t.mat, Math.max(1, t.info % 16), t.id, U.uTraffic.value, U.uLean.value, w.inward * r.dir) * r.lanes * r.len) / GAPS[r.road] : 0; }, seen: (x, z) => this.seen(x, en.city.height(x, z) || 0, z, 10) });
  }
  private b(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); return b; }
  /** Is any of a ball in the picture? What is just outside may still throw its shadow or its light in. */
  private seen(x: number, y: number, z: number, r: number) { this.ball.center.set(x, y, z); this.ball.radius = r + 25; return this.view.intersectsSphere(this.ball); }
  /** Takes in the squares of the map that have come, one in a picture, and lets go of those that are far off. */
  /** Drivers out of the picture who get no time stand still, and those in the picture would queue up behind them. Where that happens the circle becomes smaller, quickly, and larger again slowly. */
  private keep(dt: number) { const T = this.trips, share = (T.lost - this.missed) / Math.max(1, T.cars.length * dt); this.missed = T.lost; this.lag += (Math.min(1, share) - this.lag) * Math.min(1, dt); this.span = shrink(this.span, this.lag, dt); }
  private squares(x: number, z: number, reach: number) {
    const city = this.en.city, there = new Map<string, { cx: number; cz: number; lanes: Lanes[] }>(); for (const t of city.lanes(x, z, reach + 500)) there.set(`${t.cx},${t.cz}`, t);
    for (const [k, sq] of this.net.squares) { const t = there.get(k as string); if (!t) { this.net.remove(k); this.fresh.delete(sq); } }
    let next: string | null = null, least = Infinity; for (const [k, t] of there) { const old = this.net.squares.get(k); if (old && (old as Square & { of?: Lanes[] }).of === t.lanes) continue; const d = Math.hypot(t.cx - x, t.cz - z); if (d < least) { least = d; next = k; } } if (!next || least > reach + 750) return;
    const t = there.get(next)!, old = this.net.squares.get(next); if (old) this.net.remove(next); const sq = this.net.add(next, t.cx, t.cz, t.lanes) as Square & { of?: Lanes[] }; sq.of = t.lanes; if (!old || this.fresh.delete(old)) this.fresh.add(sq);
    for (const s of sq.strips) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (let k = 0; k < s.x.length; k++) { x0 = Math.min(x0, s.x[k]); x1 = Math.max(x1, s.x[k]); z0 = Math.min(z0, s.z[k]); z1 = Math.max(z1, s.z[k]); } this.known.set(s, { square: sq, x: (x0 + x1) / 2, z: (z0 + z1) / 2, r: Math.hypot(x1 - x0, z1 - z0) / 2, flat: s.lanes === t.lanes[0], inward: inward(s, (x0 + x1) / 2, (z0 + z1) / 2) }); }
  }
  /** The lines at which one has to stop on a road, along it and against it. Looked up a few roads at a time, once the signs are there. */
  private stops(t: Strip): [Line[], Line[]] | null {
    const w = this.known.get(t); if (!w) return null; if (w.stops) return w.stops; if (!w.flat) return (w.stops = [[], []]); if (performance.now() > this.enough) return null; const near = this.signs(w.x, w.z, w.r + 60); if (!near) return null; if (!near.length) return (w.stops = [[], []]);
    const { cx, cz, strips } = w.square, all = strips.filter((o) => { const k = this.known.get(o)!; return k.flat && Math.hypot(k.x - w.x, k.z - w.z) < k.r + w.r + 60; }).map((o) => [o.lanes, o] as [Lanes, Strip]); return (w.stops = [linesOn(t.lanes, t, 1, near, all, cx, cz), t.info % 32 >= 16 ? [] : linesOn(t.lanes, t, -1, near, all, cx, cz)]);
  }
  /** What is ahead of the one who drives among them: the next car in the lane and the next line. */
  private ahead(d: Driver) {
    d.gap = Infinity; d.line = null; for (const q of this.trips.cars) { const dx = q.x - d.x, dz = q.z - d.z; if (Math.abs(dx) > 90 || Math.abs(dz) > 90) continue; const on = dx * d.ux + dz * d.uz, off = Math.abs(dx * d.uz - dz * d.ux), h = Math.hypot(q.vx, q.vz); if (off < 1.7 && on > 0 && on < 85 && (h < 0.5 || (q.vx * d.ux + q.vz * d.uz) / h > 0.6)) d.gap = Math.min(d.gap, on - q.long - 0.5); }
    for (const sq of this.net.squares.values()) { if (Math.abs(d.x - sq.cx) > 520 || Math.abs(d.z - sq.cz) > 520) continue; for (const t of sq.strips) { const w = this.known.get(t)!; if (!w.flat || Math.hypot(d.x - w.x, d.z - w.z) > w.r + 20) continue; const stops = this.stops(t); if (!stops || (!stops[0].length && !stops[1].length)) continue;
      for (let k = 0; k + 1 < t.x.length; k++) { const dx = t.x[k + 1] - t.x[k], dz = t.z[k + 1] - t.z[k], L = Math.hypot(dx, dz); if (L < 0.05) continue; const on = ((d.x - t.x[k]) * dx + (d.z - t.z[k]) * dz) / L; if (on < 0 || on > L || Math.abs((d.x - t.x[k]) * dz - (d.z - t.z[k]) * dx) / L > t.wide / 8 + 1) continue; const with_ = (dx * d.ux + dz * d.uz) / L; if (Math.abs(with_) < 0.8) continue; const dir = with_ > 0 ? 1 : -1, s = dir * (t.s[k] + ((t.s[k + 1] - t.s[k]) * on) / L); for (const q of stops[dir > 0 ? 0 : 1]) if (q.s > s - 1 && (!d.line || q.s - s < d.line.left)) d.line = { on: q, left: q.s - s }; } } }
  }
  /** The painted vehicles on the roads of a square that are in the circle, as far as `want` wants them. */
  private painted(sq: Square, x: number, z: number, r: number, skip: ((w: Known) => boolean) | null, want: (x: number, z: number, q: Spot, ux: number, uz: number, mat: number) => boolean, out: Slot[]) {
    const D = U.uDrive.value, drive: [number, number, number] = [D.x, D.y, D.z], busy = U.uTraffic.value, lean = U.uLean.value; for (const t of sq.strips) {
      const w = this.known.get(t)!; if (Math.hypot(w.x - x, w.z - z) > r + w.r || skip?.(w)) continue; const n = Math.max(1, t.info % 16);
      this.list.length = 0; spots(t.mat, t.wide, t.info, t.id, t.a, t.b, drive, (dir) => filled(t.mat, n, t.id, busy, lean, w.inward * dir), this.list); for (const q of this.list) { const [X, , Z, vx, vz] = along(t, q.at); if (Math.hypot(X - x, Z - z) < r && want(X, Z, q, vx * q.dir, vz * q.dir, t.mat)) out.push({ strip: t, at: q.at, dir: q.dir as 1 | -1, side: q.side, seed: q.seed }); }
    }
  }
  /** Painted ones become models where the circle has come over them or they have driven into it; and now and then, out of sight, it is seen to that there are about as many as are painted elsewhere. */
  private meet(now: number, x: number, z: number, r: number) {
    const w = this.was, out: Slot[] = [], past = now - w.t, jump = past < 0 || past > 5 || !w.r; if (jump) this.queue.length = this.awaited = 0; if (!jump && past < 0.3 && !this.fresh.size) return this.join(now); if (jump && w.r) for (const q of [...this.trips.cars]) this.trips.drop(q); if (jump) this.trips.cars.length = 0;
    for (const sq of this.net.squares.values()) { if (jump || this.fresh.has(sq)) this.painted(sq, x, z, r, null, () => true, out); else { const least = r - 40; this.painted(sq, x, z, r, (k) => Math.hypot(k.x - x, k.z - z) + k.r < least && Math.hypot(k.x - w.x, k.z - w.z) + k.r < w.r - 40, (X, Z, _, ux, uz, mat) => { const d = this.pace[mat - STREET] * past; return Math.hypot(X - ux * d - w.x, Z - uz * d - w.z) >= w.r; }, out); } }
    if (jump || U.uTraffic.value < this.busy) this.busy = U.uTraffic.value; else if (U.uTraffic.value > this.busy + 0.06) { this.busy = U.uTraffic.value; for (const sq of this.net.squares.values()) this.painted(sq, x, z, r, null, () => true, out); /* another time of day has been chosen */ const few = out.filter((s) => { const run = this.net.runAt(s.strip, s.at, s.dir); return run && this.trips.load(run) < this.trips.want(run); }); out.length = 0; out.push(...few); }
    this.fresh.clear(); const shown: Slot[] = [], later: Slot[] = []; for (const s of out) { const [X, Y, Z] = along(s.strip, s.at); (this.seen(X, Y, Z, 10) ? shown : later).push(s); } this.queue.unshift(...shown); this.queue.push(...later); this.awaited += shown.length; this.was = { x, z, r, t: now };
    if (now - this.counted > 2 || now < this.counted) { this.counted = now; const all: Slot[] = []; for (const sq of this.net.squares.values()) this.painted(sq, x, z, r, null, () => true, all); const cars = this.trips.cars, more = all.length * 0.92 - cars.length - this.queue.length; if (more > 0) { const add: Slot[] = []; for (let k = 0; k < more * 6 && add.length < more; k++) { const s = all[Math.floor(Math.random() * all.length)], [X, Y, Z] = along(s.strip, s.at); if (this.seen(X, Y, Z, 10)) continue; const run = this.net.runAt(s.strip, s.at, s.dir); if (run && this.trips.load(run) < this.trips.want(run)) add.push(s); } this.queue.push(...add); }
      else { let less = cars.length - all.length * 1.12; for (const q of [...cars]) { if (less <= 0) break; if (Math.random() < 0.3 && !this.seen(q.x, q.y, q.z, 10)) { this.trips.drop(q); less--; } } this.trips.cars = cars.filter((q) => !q.dead); } }
    this.join(now);
  }
  /** Lets those that wait join the traffic, those in the picture first. Hundreds come at once where a flight arrives, which took up to 75 ms; what a new square has taken of this picture's time counts as well. */
  private join(now: number) { const n = this.queue.length; if (n) serve(this.queue, (s) => { const k = this.known.get(s.strip)!.square; if (this.net.squares.get(k.key) === k) this.trips.adopt([s], now); }, this.begun + 5, Math.max(30, Math.min(150, this.awaited))); this.awaited = Math.max(0, this.awaited - n + this.queue.length); }
  /** One piece of a vehicle, its middle `back` metres behind the nose. */
  private put(q: Car, back: number, now: number, model: string, color: string, seed: number, size: number): number {
    const L = MODELS[model].len, A = this.trips.place(q, back - L * 0.35, now), B = this.trips.place(q, back + L * 0.35, now), dx = A[0] - B[0], dz = A[2] - B[2], run = Math.hypot(dx, dz) || 1, f = q.off, e = f ? Math.min(1, Math.max(0, (now - f.t) / 2.5)) : 1, o = 1 - e * e * (3 - 2 * e); if (f && e === 1) q.off = undefined; const X = f ? f.x * o : 0, Z = f ? f.z * o : 0, y = (A[1] + B[1]) / 2 + 0.04 + (f ? f.y * o : 0);
    this.E.set(Math.atan2(A[1] - B[1], run), Math.atan2(-dx, -dz) - (f ? f.turn * o : 0), 0); this.Q.setFromEuler(this.E); this.M.compose(this.V.set((A[0] + B[0]) / 2 + X, y, (A[2] + B[2]) / 2 + Z), this.Q, this.S.set(size, size, size)); this.b(model).add(this.M, this.C.set(color).multiplyScalar(0.8), seed, 0); return y;
  }
  /** For cars that come out of a car park, see live/parked.ts: keeps a place in the lane where the middle of one is going to be. Null as long as there is no gap, undefined where there are no such cars here. */
  room(x: number, z: number, head: number, kind: string, seed: number, calm: number): Car | null | undefined { const w = this.was; return !this.group.visible || !w.r || Math.hypot(x - w.x, z - w.z) > w.r * 0.85 ? undefined : this.trips.keep(x, z, Math.sin(head), -Math.cos(head), MODELS[kind].len, seed, U.uTime.value, calm); }
  /** It is there now. */
  enter(q: Car, x: number, y: number, z: number, head: number, v: number, as: NonNullable<Car['as']>) { q.as = as; this.trips.go(q, x, y - 0.04, z, head, v, U.uTime.value); }
  /** Somebody who is about to turn off here into a drive, in one of the `kinds`, see Trips.turnOff. */
  turnOff(x: number, z: number, head: number, v: number, kinds: ReadonlySet<string>): Car | null | undefined { const w = this.was; return !this.group.visible || !w.r || Math.hypot(x - w.x, z - w.z) > w.r * 0.85 ? undefined : this.trips.turnOff(x, z, Math.sin(head), -Math.cos(head), v, U.uTime.value, (q) => kinds.has(this.look(q).kind)); }
  there(q: Car) { return this.trips.there(q, U.uTime.value); }
  /** It turns off now: where it is, which way it points, and what it looks like. */
  turned(q: Car): { x: number; z: number; head: number; as: NonNullable<Car['as']> } { const now = U.uTime.value, [x, , z, ux, uz] = this.trips.place(q, q.long / 2, now), { kind, paint, own } = this.look(q); this.trips.turned(q, now); return { x, z, head: Math.atan2(ux, -uz), as: { kind, paint, own } }; }
  clear(q: Car) { this.trips.clear(q); } hidden(x: number, z: number) { return !this.seen(x, Math.max(0, this.en.city.height(x, z)), z, 10); }
  private look(q: Car): Look { if (q.as) return { ...q.as, haul: '', hauled: '' }; const snow = U.uSnow.value > 0.25, l = this.looks.get(q); if (l && l.snow === snow) return l.look; const n = look(q.road, q.seed); this.looks.set(q, { snow, look: n }); return n; }
  update() {
    const en = this.en, p = en.rig.pose, reach = en.mpp < FAR * en.city.more && this.on() && !!en.city.heightData ? Math.min(1500 * en.city.quality * en.city.more, p.dist * 1.4 + 520) * this.span : 0, now = U.uTime.value; this.movers.clear(); U.uCars.value.set(p.x, p.z, reach); this.group.visible = reach > 0; this.count = 0; let beams = 0; this.begun = performance.now(); this.enough = this.begun + 2.5;
    if (!reach) { for (const q of this.trips.cars) this.trips.drop(q); this.trips.cars.length = 0; this.was.r = 0; this.guest = null; for (const b of this.batch.values()) b.flush(); return; }
    const cam = en.rig.cam, d = this.driver, lit = Math.max(U.uLamps.value, U.uWet.value * 0.35) > 0.02; this.view.setFromProjectionMatrix(this.M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); this.guest = d ? { x: d.x, z: d.z, vx: d.ux * 8, vz: d.uz * 8 } : null;
    this.squares(p.x, p.z, reach); this.meet(now, p.x, p.z, reach); const t0 = performance.now(), frame = Math.min(150, t0 - this.then); this.then = t0; this.keep(frame / 1000); this.trips.run(now, p.x, p.z, reach, 1.5, Math.max(1.5, frame * 0.07)); /* a share of the time there is, so that a slow machine does not get slow traffic */ if (d) this.ahead(d);
    const turn = (this.frame = (this.frame + 1) & 3); for (const q of this.trips.cars) {
      if (q.kept !== undefined) continue; if (q.shown < now - 1 && (q.id & 3) !== turn) continue; /* those out of the picture are looked for in turn, with room to spare round its edge */ if (!this.seen(q.x, q.y, q.z, 20)) continue; q.shown = now; const [x, y, z, ux, uz] = this.trips.place(q, q.long / 2, now); const off = Math.hypot(x - p.x, z - p.z), size = Math.min(1, (reach - off) / (reach * 0.06), this.trips.fade(q, now)); /* they dwindle at the edge of the circle, where the painted ones fade in */ if (size <= 0.02 || !this.seen(x, y, z, 0)) continue; if (d && Math.hypot(x - d.x, z - d.z) < 3) continue; const { kind, paint, haul, hauled, own } = this.look(q); this.count++;
      let h: number; if (kind === 'rig') { h = this.put(q, 3.4, now, 'tractor', paint, own, size); this.put(q, 13.6, now, haul, hauled, own, size); } else h = this.put(q, q.long / 2, now, kind, paint, own, size); this.movers.add(q.id, x, h + 0.8, z, q.long, WORDS[kind], ux, uz);
      if (lit && beams < 4000) { const A = this.trips.place(q, kind === 'rig' ? 3.4 - MODELS.tractor.len / 2 : 0, now), B = this.trips.place(q, -6, now), dx = B[0] - A[0], dz = B[2] - A[2], run = Math.hypot(dx, dz) || 1; this.E.set(Math.atan2(B[1] - A[1], run), Math.atan2(-dx, -dz), 0); this.Q.setFromEuler(this.E); this.M.compose(this.V.set(A[0], h + 0.05, A[2]), this.Q, this.S.set((kind === 'motorcycle' ? 4 : 7) * size, 1, 20 * size)); this.beams.setMatrixAt(beams++, this.M); }
    }
    this.beams.count = beams; this.beams.visible = beams > 0; this.beams.instanceMatrix.needsUpdate = beams > 0; for (const b of this.batch.values()) b.flush();
  }
}
