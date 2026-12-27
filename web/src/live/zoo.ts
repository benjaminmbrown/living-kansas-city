import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import type { HerdFile } from './herds.ts';
import { B, Batch, MODELS } from './models.ts';
import { gear, Kit, type P3, type RGB } from './pitches.ts';

/**
 * The fences and walls of a zoo, and its made-up rides: a small train round its railway, a chairlift and a boat, from a file of tools/bake/zoo.py. The lines are
 * OpenStreetMap's; how high things stand and what they look like is the usual, and nobody reports where a ride really is. They run by day, by the clock, so everyone
 * sees the same. The animals of the file are drawn by herds.ts.
 */
export interface ZooFile extends HerdFile { /** what it is (WALLS), then x, z, x, z, .. in tenths of a metre */ bars: number[][]; /** the railway once round: x, z, and what the piece after it is: 0 open, 1 a tunnel, 2 a bridge */ rail: [number, number, number][]; /** the chairlift from station to station, a mast at each point between */ lift: [number, number][]; /** the way of the boat */ boat: [number, number][] }
const STEEL: RGB = [0.27, 0.28, 0.28], WOOD: RGB = [0.27, 0.2, 0.14], STONE: RGB = [0.4, 0.36, 0.3], PLAIN: RGB = [0.44, 0.41, 0.36], GLASS: RGB = [0.3, 0.38, 0.39], GREEN: RGB = [0.1, 0.16, 0.06];
/** Points at most `step` apart along a line, with how far along each is. */
export function steps(q: [number, number][], step: number): [number, number, number][] { const out: [number, number, number][] = []; let s = 0; q.forEach(([x, z], i) => { if (i) { const [a, b] = q[i - 1], l = Math.hypot(x - a, z - b), n = Math.max(1, Math.ceil(l / step)); for (let k = 1; k < n; k++) out.push([a + ((x - a) * k) / n, b + ((z - b) * k) / n, s + (l * k) / n]); s += l; } out.push([x, z, s]); }); return out; }
/** A fence or a wall along a line. */
export function fence(kit: Kit, kind: number, line: [number, number][], up: (x: number, z: number) => number, /** its height in metres, if it is not the usual */ tall = 0) {
  const at = steps(line, kind === 1 ? 2.4 : 3), y = at.map(([x, z]) => up(x, z)), p = (i: number, h: number): P3 => [at[i][0], y[i] + h, at[i][1]];
  if (kind < 3) {
    const high = tall || (kind === 0 ? 2.2 : 1.15), tone = kind === 0 ? STEEL : WOOD, r = kind === 0 ? 0.03 : 0.055;
    for (let i = 0; i < at.length; i++) { kit.bar(p(i, 0), p(i, high), r, tone, 4); if (!i) continue; if (kind === 0) { kit.mesh([p(i - 1, 0.03), p(i, 0.03), p(i, high), p(i - 1, high)], -0.05); kit.bar(p(i - 1, high), p(i, high), 0.02, tone, 3); } else for (const h of [0.3, 0.61, 0.91].map((s) => s * high)) kit.bar(p(i - 1, h), p(i, h), 0.035, tone, 3); } return;
  }
  const high = tall || [1.9, 1.5, 1, 2.2, 1.4][kind - 3], half = [0.12, 0.2, 0.18, 0.02, 0.4][kind - 3], tone = [PLAIN, STONE, STONE, GLASS, GREEN][kind - 3];
  // a retaining wall holds the higher bank and stands a little over it; without a slope beside it, it is a low wall
  const bank = kind !== 5 || tall ? null : at.map(([x, z], i) => { const [a, b] = at[Math.max(0, i - 1)], [c, d] = at[Math.min(at.length - 1, i + 1)], l = Math.hypot(c - a, d - b) || 1, u = (-(d - b) / l) * 2.5, v = ((c - a) / l) * 2.5, g = [up(x + u, z + v), y[i], up(x - u, z - v)]; return [Math.min(...g) - y[i] - 0.3, Math.max(0.45, Math.max(...g) - y[i] + 0.2)]; });
  for (let i = 1; i < at.length; i++) {
    const l = Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]) || 1, u = (-(at[i][1] - at[i - 1][1]) / l) * half, v = ((at[i][0] - at[i - 1][0]) / l) * half, k = 0.88 + (((i * 37) % 11) / 11) * 0.24, c = tone.map((q) => q * k) as RGB, s = (j: number, h: number, e: number): P3 => [at[j][0] + u * e, y[j] + h, at[j][1] + v * e];
    const [la, ha] = bank?.[i - 1] ?? [-0.3, high], [lb, hb] = bank?.[i] ?? [-0.3, high]; for (const e of [1, -1]) kit.board([s(i - 1, la, e), s(i, lb, e), s(i, hb, e), s(i - 1, ha, e)], c); kit.board([s(i - 1, ha, 1), s(i, hb, 1), s(i, hb, -1), s(i - 1, ha, -1)], c);
  }
}
/** A line to run along: how high it is at each point is given, and it goes back to its start if `ring`. */
export class Run {
  s: number[] = [0]; len: number;
  constructor(public q: P3[], ring = false) { if (ring) this.q = [...q, q[0]]; for (let i = 1; i < this.q.length; i++) this.s.push(this.s[i - 1] + Math.hypot(this.q[i][0] - this.q[i - 1][0], this.q[i][2] - this.q[i - 1][2])); this.len = this.s[this.s.length - 1]; }
  /** Where it is at `s` metres, and on which piece. */
  at(s: number): [P3, number] { let a = 0, b = this.s.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (this.s[m] <= s) a = m; else b = m; } const u = Math.min(1, Math.max(0, (s - this.s[a]) / (this.s[a + 1] - this.s[a] || 1))), p = this.q[a], q = this.q[a + 1]; return [[p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + (q[2] - p[2]) * u], a]; }
}
/** How far something has come at `t` seconds that goes round `len` metres at `v` and rests `wait` seconds each time at its start. */
export const round = (t: number, len: number, v: number, wait: number) => { const T = len / v + wait, u = ((t % T) + T) % T; return u < wait ? 0 : (u - wait) * v; };
/** The same for something that goes there and back: how far along, and which way it faces. */
export function shuttle(t: number, len: number, v: number, wait: number): [number, 1 | -1] { const T = len / v + wait, u = ((t % (2 * T)) + 2 * T) % (2 * T), back = u >= T, w = Math.max(0, (back ? u - T : u) - wait) * v; return back ? [len - w, -1] : [w, 1]; }

const COACH = 3.1, GAP = 0.35, COACHES = 5;
export function engine() { const b = new B(); b.box(0, 0.22, 0, 0.95, 0.24, 3.2, '#24272a').box(0, 0.46, -0.35, 0.72, 0.62, 1.9, '#2f5a3c').box(0, 0.46, 1, 0.95, 1.15, 0.95, '#2f5a3c').box(0, 1.61, 1, 1.12, 0.07, 1.15, '#24272a').drum(0, 1.06, -1, 0.12, 0.42, 8, '#24272a').box(0, 0.7, -1.32, 0.24, 0.24, 0.06, '#e8dfc0', { glow: 2 }); for (const z of [-1.05, -0.35, 0.95]) for (const s of [-0.36, 0.36]) b.box(s, 0, z, 0.08, 0.42, 0.42, '#3a3d40'); return b; }
export function coach() { const b = new B(); b.box(0, 0.2, 0, 1.05, 0.14, COACH, '#5b4230').box(0, 1.62, 0, 1.2, 0.06, COACH, '#ffffff', { tint: 1 }); for (const z of [-1.2, -0.4, 0.4, 1.2]) b.box(0, 0.34, z, 1, 0.3, 0.32, '#8a6a45').box(0, 0.64, z + 0.16, 1, 0.34, 0.05, '#8a6a45'); for (const s of [-0.52, 0.52]) { b.box(s, 0.34, 0, 0.04, 0.3, COACH, '#ffffff', { tint: 1 }); for (const z of [-1.5, 0, 1.5]) b.box(s, 0.6, z, 0.05, 1.03, 0.05, '#4a4d50'); } for (const z of [-1.1, 1.1]) b.box(0, 0, z, 0.5, 0.22, 0.5, '#2c2e30'); return b; }
function chair() { return new B().box(0, -2.1, 0, 0.05, 2.1, 0.05, '#565a5d').box(0, -2.65, -0.12, 1.3, 0.07, 0.5, '#3f6b57').box(0, -2.6, 0.12, 1.3, 0.55, 0.06, '#3f6b57').box(-0.62, -2.6, -0.05, 0.05, 0.6, 0.05, '#565a5d').box(0.62, -2.6, -0.05, 0.05, 0.6, 0.05, '#565a5d').box(0, -2.12, 0.05, 1.3, 0.05, 0.05, '#565a5d').box(0, -2.35, -0.45, 1.3, 0.04, 0.04, '#565a5d'); }

/** metres per pixel beyond which none of it is seen */
const FAR = 1.6, CABLE = 9.5, APART = 15, SIDE = 2.1;
export class Zoo {
  group = new THREE.Group(); private file: ZooFile | null = null; private built = false; private rail: Run | null = null; private hid: number[] = []; private lift: Run | null = null; private boat: Run | null = null; private mid = [0, 0, 0]; private batch = new Map<string, Batch>(); private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private C = new THREE.Color();
  constructor(private en: Engine, private on: () => boolean, /** the time to show in ms */ private clock: () => number) { this.group.visible = false; en.scene.add(this.group); }
  load(f: ZooFile) { this.file = f; const x = f.bars.flatMap((b) => b.filter((_, i) => i % 2)).map((v) => v / 10), z = f.bars.flatMap((b) => b.filter((_, i) => i && i % 2 === 0)).map((v) => v / 10), X = [Math.min(...x), Math.max(...x)], Z = [Math.min(...z), Math.max(...z)]; this.mid = [(X[0] + X[1]) / 2, (Z[0] + Z[1]) / 2, Math.hypot(X[1] - X[0], Z[1] - Z[0]) / 2]; }
  private build(f: ZooFile) {
    const up = (x: number, z: number) => Math.max(0, this.en.city.height(x, z)), kit = new Kit();
    for (const b of f.bars) { const q: [number, number][] = []; for (let i = 1; i + 1 < b.length; i += 2) q.push([b[i] / 10, b[i + 1] / 10]); fence(kit, b[0], q, up); }
    if (f.rail.length > 3) {
      const q: P3[] = [], h: number[] = []; f.rail.forEach(([x, z, k], i) => { const [a, b] = f.rail[(i + 1) % f.rail.length], n = k ? 1 : Math.max(1, Math.ceil(Math.hypot(a - x, b - z) / 4)); for (let j = 0; j < n; j++) { const u = x + ((a - x) * j) / n, v = z + ((b - z) * j) / n; q.push([u, up(u, v) + 0.18, v]); h.push(k); } }); this.rail = new Run(q, true); this.hid = h; // a bridge goes straight from bank to bank
      for (let s = 0; s < this.rail.len; s += 0.9) { const [p, i] = this.rail.at(s); if (h[i] === 1) continue; const [n] = this.rail.at(Math.min(this.rail.len, s + 0.9)), l = Math.hypot(n[0] - p[0], n[2] - p[2]) || 1, u = -(n[2] - p[2]) / l, v = (n[0] - p[0]) / l, W: RGB = [0.24, 0.19, 0.15]; kit.board([[p[0] + u * 0.45, p[1] - 0.05, p[2] + v * 0.45], [p[0] - u * 0.45, p[1] - 0.05, p[2] - v * 0.45], [p[0] - u * 0.45 + v * 0.2, p[1] - 0.05, p[2] - v * 0.45 - u * 0.2], [p[0] + u * 0.45 + v * 0.2, p[1] - 0.05, p[2] + v * 0.45 - u * 0.2]], W); for (const e of [-0.2, 0.2]) kit.bar([p[0] + u * e, p[1], p[2] + v * e], [n[0] + u * e, n[1], n[2] + v * e], 0.03, STEEL, 3); if (h[i] === 2) for (const e of [-0.9, 0.9]) { kit.bar([p[0] + u * e, p[1], p[2] + v * e], [p[0] + u * e, p[1] + 1, p[2] + v * e], 0.04, WOOD, 4); kit.bar([p[0] + u * e, p[1] + 1, p[2] + v * e], [n[0] + u * e, n[1] + 1, n[2] + v * e], 0.04, WOOD, 4); } }
    }
    if (f.lift.length > 1) {
      const L = f.lift.length - 1, near = (i: number) => Math.min(Math.hypot(f.lift[i][0] - f.lift[0][0], f.lift[i][1] - f.lift[0][1]), Math.hypot(f.lift[i][0] - f.lift[L][0], f.lift[i][1] - f.lift[L][1])); this.lift = new Run(f.lift.map(([x, z], i): P3 => [x, up(x, z) + (near(i) < 14 ? 4 : CABLE), z]));
      this.lift.q.forEach((p, i) => { const a = this.lift!.q[Math.max(0, i - 1)], b = this.lift!.q[Math.min(L, i + 1)], l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, u = -(b[2] - a[2]) / l, v = (b[0] - a[0]) / l; if (i % L === 0 || near(i) > 6) { kit.bar([p[0], up(p[0], p[2]) - 0.3, p[2]], [p[0], p[1] + 0.25, p[2]], 0.2, PLAIN, 7); kit.bar([p[0] + u * SIDE, p[1] + 0.1, p[2] + v * SIDE], [p[0] - u * SIDE, p[1] + 0.1, p[2] - v * SIDE], 0.11, PLAIN, 5); } if (i < L) { const n = this.lift!.q[i + 1]; for (const e of [SIDE, -SIDE]) kit.bar([p[0] + u * e, p[1], p[2] + v * e], [n[0] + u * e, n[1], n[2] + v * e], 0.025, STEEL, 3); } });
    }
    if (f.boat.length > 1) this.boat = new Run(steps(f.boat, 10).map(([x, z]): P3 => [x, 0, z]));
    const m = gear(), mesh = (mat: THREE.Material, idx: number[], order: number, a: Record<string, [number[], number]>) => { if (!idx.length) return; const g = new THREE.BufferGeometry(); for (const [k, [v, n]] of Object.entries(a)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); g.setIndex(idx); g.computeBoundingSphere(); const o = new THREE.Mesh(g, mat); o.renderOrder = order; o.matrixAutoUpdate = false; this.group.add(o); };
    mesh(m[0], kit.idx, 7, { position: [kit.pos, 3], normal: [kit.nor, 3], tone: [kit.col, 3] }); mesh(m[1], kit.nidx, 9, { position: [kit.net, 3], weave: [kit.uv, 4] });
  }
  private put(k: string, p: P3, to: P3, paint = '#ffffff') { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(SHAPES(k), false, this.group, (o) => this.en.casters.push(o)))); const x = to[0] - p[0], z = to[2] - p[2], l = Math.hypot(x, z) || 1; this.E.set(k === 'chair' ? 0 : Math.atan2(to[1] - p[1], l), -Math.atan2(x, -z), 0); this.M.compose(this.V.set(...p), this.Q.setFromEuler(this.E), ONE); b.add(this.M, this.C.set(paint), 0.5, 0); }
  update() {
    const f = this.file, en = this.en, q = en.rig.pose, show = !!f && this.on() && !!en.city.heightData && en.mpp < FAR * en.city.more && Math.hypot(q.x - this.mid[0], q.z - this.mid[1]) < this.mid[2] + 900 + q.dist * 0.6; this.group.visible = show; if (!f || !show) return;
    if (!this.built) { this.built = true; this.build(f); }
    const open = U.uLamps.value < 0.35, t = this.clock() / 1000;
    if (this.rail) { const R = this.rail, head = open ? round(t, R.len, 3, 75) : 0; for (let k = 0; k <= COACHES; k++) { const s = (((head - k * (COACH + GAP)) % R.len) + R.len) % R.len, [p, i] = R.at(s); if (this.hid[i] === 1) continue; const [n] = R.at((s + 1) % R.len); this.put(k ? 'coach' : 'engine', p, n, ['#7a4a42', '#a08a58', '#4f6377'][k % 3]); } }
    if (this.lift) { const R = this.lift, n = Math.floor((2 * R.len) / APART), move = open ? (t * 1.1) % APART : 0; for (let k = 0; k < n; k++) { const s = k * APART + move, back = s > R.len, a = back ? 2 * R.len - s : s; if (a < 0) continue; const [p] = R.at(a), [o] = R.at(Math.min(R.len, a + 0.5)), [m] = R.at(Math.max(0, a - 0.5)), l = Math.hypot(o[0] - m[0], o[2] - m[2]) || 1, u = (-(o[2] - m[2]) / l) * (back ? -SIDE : SIDE), v = ((o[0] - m[0]) / l) * (back ? -SIDE : SIDE), e = back ? -1 : 1; const at: P3 = [p[0] + u, p[1], p[2] + v]; this.put('chair', at, [at[0] + (o[0] - m[0]) * e, at[1], at[2] + (o[2] - m[2]) * e]); } }
    if (this.boat) { const R = this.boat, [s, way] = open ? shuttle(t, R.len, 1.6, 150) : ([0, 1] as const), [p] = R.at(s), [o] = R.at(Math.min(R.len, s + 1)), [m] = R.at(Math.max(0, s - 1)), y = Math.max(0, en.city.height(p[0], p[2])) + 0.1; this.put('pontoon', [p[0], y, p[2]], [p[0] + (o[0] - m[0]) * way, y, p[2] + (o[2] - m[2]) * way]); }
    for (const b of this.batch.values()) b.flush();
  }
}
const ONE = new THREE.Vector3(1, 1, 1), shapes: Record<string, THREE.BufferGeometry> = {}, SHAPES = (k: string) => (shapes[k] ??= k === 'engine' ? engine().build() : k === 'coach' ? coach().build() : k === 'chair' ? chair().build() : MODELS[k].geo);
