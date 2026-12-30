/**
 * The simulated street traffic near the camera, as small models instead of paint on the road. Which spots of which lanes have a vehicle, and how they move, is the same as in
 * the ground shader (engine/ground.ts), which goes on painting them farther off; `uCars` says where the one ends and the other begins. All of it is made up: no real vehicle is shown.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { THROUGH, type Lanes } from '../engine/roads.ts';
import { Batch, MODELS } from './models.ts';
import { clear, crossable, Lane, type Line, linesOn, type Mover } from './queues.ts';
import type { Sign } from './signs.ts';
import { Outing, Streets } from './outing.ts';
import { Seen, WORDS } from './movers.ts';

const STREET = 30, HIGHWAY = 32;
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
export interface Spot { /** metres along the road of its middle */ at: number; /** 1 along the road, -1 against it */ dir: number; /** metres to the right of the middle of the road */ side: number; /** 0 to 1, its own number for the kind, the paint and the rest */ seed: number; /** metres a second, if not the pace of the road */ v?: number }
/** What makes those on a piece of road wait: the signals each way (1 or -1), the time in seconds, the metres a second of the road as it is now, how long the vehicle of a number is, and its lanes with who is on them. */
export interface Hold { lines: (dir: number) => readonly Line[]; now: number; pace: number; long: (seed: number) => number; lanes: Map<number, Lane>; /** whether the street ahead of a stop sign is free */ free?: (l: Line) => boolean }
/** Every vehicle on the piece of road from `a` to `b` metres. `drive` metres driven so far on streets, avenues and highways; `den` the share of full spots by direction. */
export function spots(mat: number, w8: number, info: number, id: number, a: number, b: number, drive: [number, number, number], den: (dir: number) => number, out: Spot[], hold?: Hold) {
  const n = Math.max(1, info % 16), one = info % 32 >= 16, r = mat - STREET, lw = (w8 / 4 - [2, 1.6, 2.4][r]) / n, gap = [74, 38, 42][r];
  for (let ln = 0; ln < n; ln++) {
    const dir = one || ln >= n / 2 ? 1 : -1, own = 0.9 + 0.2 * h11(ln + 3), gone = drive[r] * own, d = den(dir), s0 = (dir > 0 ? a : -b) - gone, s1 = (dir > 0 ? b : -a) - gone;
    const spot = (c: number) => (h21(c + ln * 17 + id * 61, info + 7 + id * 3) >= d ? null : (c + 0.5) * gap + (h11(c * 3.7 + ln) - 0.5) * gap * 0.4), seed = (c: number) => h21(c * 1.7 + ln * 5 + 3, id * 7 + info + 11), side = (ln + 0.5 - n / 2) * lw, lines = hold?.lines(dir);
    if (hold && lines?.length) {
      let l = hold.lanes.get(ln); if (!l) hold.lanes.set(ln, (l = new Lane(lines, s0 + gone, s1 + gone))); l.run(hold.now, hold.pace * own, { place: (c) => { const s = spot(c); return s == null ? null : s + gone; }, number: (s) => Math.floor((s - gone) / gap), long: (c) => hold.long(seed(c)) }, gone, hold.free);
      for (const q of l.cars) { const s = q.s - q.long / 2 - gone; if (s >= s0 && s <= s1) out.push({ at: dir * (s + gone), dir, side, seed: seed(q.c), v: q.ok && q.s - q.ok.s < 8 ? Math.max(3, q.v) : q.v }); } continue;
    }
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
interface Way { /** its signals either way, once looked up, and its lanes */ stops?: [Line[], Line[]]; lanes?: Map<number, Lane>; from: number; to: number; mat: number; wide: number; info: number; id: number; a: number; b: number; x: number; z: number; r: number }
export class Cars {
  movers = new Seen('traffic'); /** seed, kind of road and speed of each of those */ private more: [number, number, number][] = [];
  /** the one that somebody follows. It has a way of its own from there on, round corners and to where the streets end, instead of leaving with its piece of road */ private led: { out: Outing; key: number; look: Look; driver: NonNullable<Cars['driver']>; /** metres from its way when it set out, which it makes up for */ off: [number, number]; since: number; last: number; start: [number, number, number, number, number] } | null = null; private streets = new Streets((x, z, r) => this.en.city.lanes(x, z, r));
  group = new THREE.Group(); /** how many are drawn */ count = 0; /** someone who drives among them: no car is drawn where they are, `gap` is how far off the next one in their lane is, and `line` the next line to stop at on their road, `left` metres away */ driver: { x: number; z: number; ux: number; uz: number; gap: number; line: { on: Line; left: number } | null } | null = null; private batch = new Map<string, Batch>(); private beams: THREE.InstancedMesh; private ways = new WeakMap<Lanes, Way[]>(); private list: Spot[] = []; /** those on the ground, as they were in the last picture and as they are now */ private was: Mover[] = []; private are: Mover[] = []; private free = (l: Line) => clear(l, this.was); /** the one who drives among them, as they see them */ private me: Mover | null = null; /** the same as `free`, for that one */ freeForMe = (l: Line) => clear(l, this.was, this.me); crossable = (a: [number, number], b: [number, number]) => crossable(a, b, this.was);
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private C = new THREE.Color(); private A = [0, 0, 0]; private B = [0, 0, 0]; private view = new THREE.Frustum(); private ball = new THREE.Sphere();
  /** seconds of the clock the lamps go by, and how fast each kind of road is now */ pace: [number, number, number] = [7.5, 10, 24]; /** when it is enough of looking up signals and filling lanes for one picture */ private enough = 0;
  constructor(private en: Engine, private on: () => boolean, /** the signals and signs round a spot; null until they are there */ private signs: (x: number, z: number, r: number) => Sign[] | null = () => null) {
    const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); q.translate(0, 0, -0.5);
    this.beams = new THREE.InstancedMesh(q, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: 'varying vec2 vU; void main(){ vU=vec2(position.x*2.,-position.z); gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); gl_Position.z-=.0012*gl_Position.w; }', fragmentShader: 'precision highp float; uniform float uLamps,uWet; varying vec2 vU; void main(){ float w=.22+.6*max(0.,vU.y), x=abs(vU.x)/w; gl_FragColor=vec4(vec3(1.,.94,.80)*exp(-x*x*2.)*smoothstep(0.,.06,vU.y)*pow(max(0.,1.-vU.y),1.6)*(1.-smoothstep(.8,1.,abs(vU.x)))*max(uLamps,uWet*.35)*.55,1.); }' }), 4000);
    this.movers.followed = (i) => this.follow(i); this.beams.frustumCulled = false; this.beams.renderOrder = 7; this.beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(this.beams); this.group.visible = false; en.scene.add(this.group);
  }
  private b(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); return b; }
  private of(l: Lanes): Way[] {
    let w = this.ways.get(l); if (w) return w; w = [];
    for (let k = 0; k < l.ways.length; k += 6) { const [from, to, mat, wide, info, id] = l.ways.subarray(k, k + 6), i = from * 4, j = (to - 1) * 4, a = l.at[i + 3], b = l.at[j + 3]; if (b > a) w.push({ from, to, mat, wide, info, id, a, b, x: (l.at[i] + l.at[j]) / 2, z: (l.at[i + 2] + l.at[j + 2]) / 2, r: (b - a) / 2 }); }
    this.ways.set(l, w); return w;
  }
  /** The lines at which one has to stop on a road, along it and against it. Looked up a few roads at a time, once the signs are there. */
  private stops(l: Lanes, w: Way, cx: number, cz: number): [Line[], Line[]] | null {
    if (w.stops) return (w.lanes?.size || !(w.stops[0].length || w.stops[1].length) || performance.now() < this.enough) ? w.stops : null; if (performance.now() > this.enough) return null; const near = this.signs(cx + w.x, cz + w.z, w.r + 60); if (!near) return null; if (!near.length) return (w.stops = [[], []]);
    const all = this.of(l).filter((o) => Math.hypot(o.x - w.x, o.z - w.z) < o.r + w.r + 60).map((o) => [l, o] as [Lanes, Way]); return (w.stops = [linesOn(l, w, 1, near, all, cx, cz), w.info % 32 >= 16 ? [] : linesOn(l, w, -1, near, all, cx, cz)]);
  }
  /** If the driver is on this road, the next line for them. */
  private ahead(d: NonNullable<Cars['driver']>, l: Lanes, w: Way, cx: number, cz: number, stops: [Line[], Line[]]) {
    if (!stops[0].length && !stops[1].length) return; const x = d.x - cx, z = d.z - cz, P = l.at; if (Math.hypot(x - w.x, z - w.z) > w.r + 20) return;
    for (let k = w.from; k + 1 < w.to; k++) { const i = k * 4, dx = P[i + 4] - P[i], dz = P[i + 6] - P[i + 2], L = Math.hypot(dx, dz); if (L < 0.05) continue; const on = ((x - P[i]) * dx + (z - P[i + 2]) * dz) / L; if (on < 0 || on > L || Math.abs((x - P[i]) * dz - (z - P[i + 2]) * dx) / L > w.wide / 8 + 1) continue;
      const with_ = (dx * d.ux + dz * d.uz) / L; if (Math.abs(with_) < 0.8) continue; const dir = with_ > 0 ? 1 : -1, s = dir * (P[i + 3] + ((P[i + 7] - P[i + 3]) * on) / L); for (const q of stops[dir > 0 ? 0 : 1]) if (q.s > s - 1 && (!d.line || q.s - s < d.line.left)) d.line = { on: q, left: q.s - s }; }
  }
  /** The place `s` metres along a road, kept on it. */
  private place(l: Lanes, w: Way, s: number, out: number[]) {
    const P = l.at; let lo = w.from, hi = w.to - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (P[m * 4 + 3] <= s) lo = m; else hi = m; }
    const i = lo * 4, j = hi * 4, u = (s - P[i + 3]) / (P[j + 3] - P[i + 3] || 1); for (let k = 0; k < 3; k++) out[k] = P[i + k] + (P[j + k] - P[i + k]) * u;
  }
  /** One piece of a vehicle, its middle `s` metres along the road. */
  private put(l: Lanes, w: Way, q: Spot, s: number, cx: number, cz: number, model: string, color: string, seed: number): number {
    const L = MODELS[model].len, A = this.A, B = this.B; this.place(l, w, s + q.dir * L * 0.35, A); this.place(l, w, s - q.dir * L * 0.35, B);
    const dx = A[0] - B[0], dz = A[2] - B[2], run = Math.hypot(dx, dz) || 1, side = q.side * q.dir, x = cx + (A[0] + B[0]) / 2 - (dz / run) * side, z = cz + (A[2] + B[2]) / 2 + (dx / run) * side, y = (A[1] + B[1]) / 2 + 0.04;
    this.E.set(Math.atan2(A[1] - B[1], run), Math.atan2(-dx, -dz), 0); this.Q.setFromEuler(this.E); this.M.compose(this.V.set(x, y, z), this.Q, this.S.set(1, 1, 1)); this.b(model).add(this.M, this.C.set(color).multiplyScalar(0.8), seed, 0); return y;
  }
  private drop() { if (this.driver === this.led?.driver) this.driver = null; this.led = null; }
  /** Somebody follows one of those drawn: it gets a way of its own, from where it is. */
  private follow(i: number) {
    const m = this.movers, key = m.key[i], [seed, road, v] = this.more[i], x = m.x[i], z = m.z[i], ux = m.ux[i], uz = m.uz[i]; if (this.led?.key === key) return; this.drop(); if (this.driver) return; const arm = this.streets.under(x, z, ux, uz); if (!arm) return;
    const out = new Outing(this.streets, 'drive', arm), p = out.point(0), driver = { x, z, ux, uz, gap: Infinity, line: null }; out.speed = v; out.free = this.freeForMe; this.driver = driver; this.led = { out, key, look: look(road, seed), driver, off: [x - p.x, z - p.z], since: 0, last: U.uTime.value, start: [p.x, p.y, p.z, ux, uz] };
  }
  /** Where the followed one is, `ahead` metres from its middle. */
  private spot(ahead: number, out: number[]) {
    const g = this.led!, d = g.out.at + ahead, k = Math.exp(-g.since * 0.9), s = g.start; if (d < 0) { out[0] = s[0] + s[3] * d; out[1] = s[1]; out[2] = s[2] + s[4] * d; } else { const p = g.out.point(Math.min(d, g.out.end)); out[0] = p.x; out[1] = p.y; out[2] = p.z; } out[0] += g.off[0] * k; out[2] += g.off[1] * k;
  }
  private lead(reach: number, lit: boolean, beams: number): number {
    const g = this.led; if (!g) return beams; const now = U.uTime.value, dt = Math.min(0.1, Math.max(0, now - g.last)), A = this.A, B = this.B, k = g.look, P = this.en.rig.pose; g.last = now; g.since += dt; g.out.gap = g.driver.gap; g.out.line = g.driver.line; g.out.clock = now;
    if (!g.out.step(dt)) { this.drop(); return beams; } this.spot(2, A); this.spot(-2, B); const run = Math.hypot(A[0] - B[0], A[2] - B[2]) || 1, d = g.driver; d.x = (A[0] + B[0]) / 2; d.z = (A[2] + B[2]) / 2; d.ux = (A[0] - B[0]) / run; d.uz = (A[2] - B[2]) / run; if (Math.hypot(d.x - P.x, d.z - P.z) > reach) { this.drop(); return beams; }
    const piece = (model: string, color: string, at: number) => { const L = MODELS[model].len * 0.35; this.spot(at + L, A); this.spot(at - L, B); const dx = A[0] - B[0], dz = A[2] - B[2], r = Math.hypot(dx, dz) || 1; this.E.set(Math.atan2(A[1] - B[1], r), Math.atan2(-dx, -dz), 0); this.Q.setFromEuler(this.E); this.M.compose(this.V.set((A[0] + B[0]) / 2, (A[1] + B[1]) / 2 + 0.04, (A[2] + B[2]) / 2), this.Q, this.S.set(1, 1, 1)); this.b(model).add(this.M, this.C.set(color).multiplyScalar(0.8), k.own, 0); };
    const rig = k.kind === 'rig'; if (rig) { piece(k.haul, k.hauled, -2.6); piece('tractor', k.paint, 7.6); } else piece(k.kind, k.paint, 0); this.count++; this.movers.add(g.key, d.x, this.V.y + 0.8, d.z, rig ? 22 : MODELS[k.kind].len, WORDS[k.kind], d.ux, d.uz); this.more[this.movers.n - 1] = [0, 0, g.out.speed];
    if (lit && beams < 4000) { const front = rig ? 7.6 + MODELS.tractor.len / 2 : MODELS[k.kind].len / 2; this.spot(front, A); this.M.compose(this.V.set(A[0], A[1] + 0.09, A[2]), this.Q, this.S.set(k.kind === 'motorcycle' ? 4 : 7, 1, 20)); this.beams.setMatrixAt(beams++, this.M); } return beams;
  }
  /** Is any of a ball in the picture? What is just outside may still throw its shadow or its light in. */
  private seen(x: number, y: number, z: number, r: number) { this.ball.center.set(x, y, z); this.ball.radius = r + 25; return this.view.intersectsSphere(this.ball); }
  update() {
    const en = this.en, p = en.rig.pose, reach = en.mpp < FAR * en.city.more && this.on() && !!en.city.heightData ? Math.min(1500 * en.city.quality * en.city.more, p.dist * 1.4 + 180) : 0; this.movers.clear(); U.uCars.value.set(p.x, p.z, reach); this.group.visible = reach > 0; this.count = 0; let beams = 0; this.enough = performance.now() + 2.5;
    if (this.led && (!reach || this.driver !== this.led.driver)) this.drop(); if (!reach) { this.was.length = this.are.length = 0; /* nobody waits for cars that are not there */ for (const b of this.batch.values()) b.flush(); return; }
    [this.was, this.are] = [this.are, this.was]; this.are.length = 0; this.me = null; if (this.driver) { this.driver.gap = Infinity; this.driver.line = null; this.was.push((this.me = { x: this.driver.x, z: this.driver.z, vx: this.driver.ux * 8, vz: this.driver.uz * 8 })); } const D = U.uDrive.value, drive: [number, number, number] = [D.x, D.y, D.z], busy = U.uTraffic.value, lean = U.uLean.value, lit = Math.max(U.uLamps.value, U.uWet.value * 0.35) > 0.02, cam = en.rig.cam; this.view.setFromProjectionMatrix(this.M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const t of en.city.lanes(p.x, p.z, reach)) for (const l of t.lanes) for (const w of this.of(l)) { const flat = l === t.lanes[0];
      if (Math.hypot(t.cx + w.x - p.x, t.cz + w.z - p.z) > reach + w.r || !this.seen(t.cx + w.x, l.at[w.from * 4 + 1], t.cz + w.z, w.r)) continue;
      const i = w.from * 4, j = (w.to - 1) * 4, ux = l.at[j] - l.at[i], uz = l.at[j + 2] - l.at[i + 2], gx = t.cx + w.x, gz = t.cz + w.z, far = Math.hypot(gx, gz) || 1, inward = (-(ux * gx + uz * gz) / (far * (Math.hypot(ux, uz) || 1))) * step(1500, 5000, far), n = Math.max(1, w.info % 16);
      const stops = flat ? this.stops(l, w, t.cx, t.cz) : null; if (stops && this.driver) this.ahead(this.driver, l, w, t.cx, t.cz, stops); this.list.length = 0; spots(w.mat, w.wide, w.info, w.id, w.a, w.b, drive, (dir) => filled(w.mat, n, w.id, busy, lean, inward * dir), this.list, stops && (stops[0].length || stops[1].length) ? { lines: (dir) => stops[dir > 0 ? 0 : 1], now: U.uTime.value, pace: this.pace[w.mat - STREET], long: (seed) => longOf(w.mat - STREET, seed), lanes: (w.lanes ??= new Map()), free: this.free } : undefined);
      for (const q of this.list) {
        this.place(l, w, q.at, this.A); if (flat) { const h = ((q.v ?? this.pace[w.mat - STREET]) * q.dir) / (Math.hypot(ux, uz) || 1); this.are.push({ x: t.cx + this.A[0], z: t.cz + this.A[2], vx: ux * h, vz: uz * h }); } if (Math.hypot(t.cx + this.A[0] - p.x, t.cz + this.A[2] - p.z) > reach || !this.seen(t.cx + this.A[0], this.A[1], t.cz + this.A[2], 0)) continue;
        if (this.driver) { const v = this.driver, h = Math.hypot(ux, uz) || 1, dx = t.cx + this.A[0] - (uz / h) * q.side * 1 - v.x, dz = t.cz + this.A[2] + (ux / h) * q.side * 1 - v.z, on = dx * v.ux + dz * v.uz, off = Math.abs(dx * v.uz - dz * v.ux); if (off < 1.9 && Math.abs(on) < 7) continue; if (off < 1.7 && on > 0 && on < 60 && (ux * v.ux + uz * v.uz) * q.dir > 0.6 * h) v.gap = Math.min(v.gap, on - 3); }
        if (this.led?.key === w.id + q.seed) continue; const { kind, paint, haul, hauled, own: u } = look(w.mat - STREET, q.seed); this.count++;
        let front = MODELS[kind === 'rig' ? 'tractor' : kind].len / 2, y: number;
        if (kind === 'rig') { y = this.put(l, w, q, q.at + q.dir * 7.6, t.cx, t.cz, 'tractor', paint, u); front += 7.6; this.put(l, w, q, q.at - q.dir * 2.6, t.cx, t.cz, haul, hauled, u); }
        else y = this.put(l, w, q, q.at, t.cx, t.cz, kind, paint, u);
        const go = q.dir / (Math.hypot(ux, uz) || 1); this.more[this.movers.n] = [q.seed, w.mat - STREET, q.v ?? this.pace[w.mat - STREET]]; this.movers.add(w.id + q.seed, this.V.x, y + 0.8, this.V.z, kind === 'rig' ? 22 : MODELS[kind].len, WORDS[kind], ux * go, uz * go);
        if (lit && beams < 4000) { this.place(l, w, q.at, this.A); this.place(l, w, q.at + q.dir * (front + 6), this.B); const dx = this.B[0] - this.A[0], dz = this.B[2] - this.A[2], run = Math.hypot(dx, dz) || 1, side = q.side * q.dir; this.E.set(Math.atan2(this.B[1] - this.A[1], run), Math.atan2(-dx, -dz), 0); this.Q.setFromEuler(this.E); this.M.compose(this.V.set(t.cx + this.A[0] + (dx * front - dz * side) / run, y + 0.05, t.cz + this.A[2] + (dz * front + dx * side) / run), this.Q, this.S.set(kind === 'motorcycle' ? 4 : 7, 1, 20)); this.beams.setMatrixAt(beams++, this.M); }
      }
    }
    beams = this.lead(reach, lit, beams); this.beams.count = beams; this.beams.visible = beams > 0; this.beams.instanceMatrix.needsUpdate = beams > 0; for (const b of this.batch.values()) b.flush();
  }
}
