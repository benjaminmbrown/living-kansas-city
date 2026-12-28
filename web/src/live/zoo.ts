import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import type { HerdFile } from './herds.ts';
import { B, Batch, MODELS } from './models.ts';
import { gear, Kit, type P3, type RGB } from './pitches.ts';
import { Seen, WORDS } from './movers.ts';

/**
 * The fences and walls of a zoo, and its made-up rides: a small train round its railway, a chairlift and a boat, from a file of tools/bake/zoo.py. The lines are
 * OpenStreetMap's; how high things stand and what they look like is the usual, and nobody reports where a ride really is. They run by day, by the clock, so everyone
 * sees the same. The animals of the file are drawn by herds.ts.
 */
export interface ZooFile extends HerdFile { /** what it is (WALLS), then x, z, x, z, .. in tenths of a metre */ bars: number[][]; /** the railway once round: x, z, and what the piece after it is: 0 open, 1 a tunnel, 2 a bridge */ rail: [number, number, number][]; /** the chairlift from station to station, a mast at each point between */ lift: [number, number][]; /** the way of the boat */ boat: [number, number][]; /** cages for birds: x, z and radius in tenths of a metre */ cages?: [number, number, number][]; /** where children drive small tractors, once round */ track?: [number, number][]; /** the way of a wagon and its two horses, there and back */ wagon?: [number, number][]; /** the tall middle of a barn that a way goes through: x, z, x, z from front to back, how wide, how high at the eaves and at the ridge, in metres */ barns?: number[][]; /** the first and the last day of the season as month and day, 401 for April 1: the tractors and the wagon run on these days */ season?: [number, number] }
const STEEL: RGB = [0.27, 0.28, 0.28], WOOD: RGB = [0.27, 0.2, 0.14], STONE: RGB = [0.4, 0.36, 0.3], PLAIN: RGB = [0.44, 0.41, 0.36], GLASS: RGB = [0.3, 0.38, 0.39], GREEN: RGB = [0.1, 0.16, 0.06], ZINC: RGB = [0.36, 0.37, 0.37], IRON: RGB = [0.045, 0.047, 0.05], CEDAR: RGB = [0.27, 0.23, 0.18];
/** Points at most `step` apart along a line, with how far along each is. */
export function steps(q: [number, number][], step: number): [number, number, number][] { const out: [number, number, number][] = []; let s = 0; q.forEach(([x, z], i) => { if (i) { const [a, b] = q[i - 1], l = Math.hypot(x - a, z - b), n = Math.max(1, Math.ceil(l / step)); for (let k = 1; k < n; k++) out.push([a + ((x - a) * k) / n, b + ((z - b) * k) / n, s + (l * k) / n]); s += l; } out.push([x, z, s]); }); return out; }
/** A fence or a wall along a line. */
export function fence(kit: Kit, kind: number, line: [number, number][], up: (x: number, z: number) => number, /** its height in metres, if it is not the usual */ tall = 0) {
  const at = steps(line, kind === 1 ? 2.4 : 3), y = at.map(([x, z]) => up(x, z)), p = (i: number, h: number): P3 => [at[i][0], y[i] + h, at[i][1]];
  if (kind < 3) {
    const high = tall || (kind === 0 ? 2.2 : 1.15), tone = kind === 0 ? STEEL : WOOD, r = kind === 0 ? 0.03 : 0.055;
    for (let i = 0; i < at.length; i++) { kit.bar(p(i, 0), p(i, high), r, tone, 4); if (!i) continue; if (kind === 0) { kit.mesh([p(i - 1, 0.03), p(i, 0.03), p(i, high), p(i - 1, high)], -0.05); kit.bar(p(i - 1, high), p(i, high), 0.02, tone, 3); } else for (const h of [0.3, 0.61, 0.91].map((s) => s * high)) kit.bar(p(i - 1, h), p(i, h), 0.035, tone, 3); } return;
  }
  if (kind === 9 || kind === 11) { /* a steel guard rail, and a railing */
    const rail = kind === 9, high = tall || (rail ? 0.72 : 1.2); for (let i = 0; i < at.length; i++) { kit.bar(p(i, 0), p(i, high), rail ? 0.07 : 0.028, rail ? ZINC : IRON, 4); if (!i) continue; if (rail) kit.board([p(i - 1, high - 0.31), p(i, high - 0.31), p(i, high), p(i - 1, high)], ZINC); else { for (const h of [0.12, high]) kit.bar(p(i - 1, h), p(i, h), 0.02, IRON, 3); for (let n = 1; n < 12; n++) { const a = p(i - 1, 0), b = p(i, 0), u = n / 12, q = (h: number): P3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u + h, a[2] + (b[2] - a[2]) * u]; kit.bar(q(0.12), q(high), 0.009, IRON, 3); } } } return;
  }
  if (kind === 12) return cliff(kit, line, up); if (kind === 15) return falls(kit, line, up, tall || 0.6); if (kind > 12) return track(kit, line, up, kind === 14);
  const high = tall || [1.9, 1.5, 1, 2.2, 1.4, 0.82, 0, 1.8][kind - 3], half = [0.12, 0.2, 0.18, 0.02, 0.4, 0.2, 0, 0.03][kind - 3], tone = [PLAIN, STONE, STONE, GLASS, GREEN, PLAIN, PLAIN, CEDAR][kind - 3];
  // a retaining wall holds the higher bank and stands a little over it; without a slope beside it, it is a low wall
  const bank = kind !== 5 || tall ? null : at.map(([x, z], i) => { const [a, b] = at[Math.max(0, i - 1)], [c, d] = at[Math.min(at.length - 1, i + 1)], l = Math.hypot(c - a, d - b) || 1, u = (-(d - b) / l) * 2.5, v = ((c - a) / l) * 2.5, g = [up(x + u, z + v), y[i], up(x - u, z - v)]; return [Math.min(...g) - y[i] - 0.3, Math.max(0.45, Math.max(...g) - y[i] + 0.2)]; });
  for (let i = 1; i < at.length; i++) {
    const l = Math.hypot(at[i][0] - at[i - 1][0], at[i][1] - at[i - 1][1]) || 1, u = (-(at[i][1] - at[i - 1][1]) / l) * half, v = ((at[i][0] - at[i - 1][0]) / l) * half, k = 0.88 + (((i * 37) % 11) / 11) * 0.24, c = tone.map((q) => q * k) as RGB, s = (j: number, h: number, e: number): P3 => [at[j][0] + u * e, y[j] + h, at[j][1] + v * e];
    const [la, ha] = bank?.[i - 1] ?? [-0.3, high], [lb, hb] = bank?.[i] ?? [-0.3, high]; for (const e of [1, -1]) kit.board([s(i - 1, la, e), s(i, lb, e), s(i, hb, e), s(i - 1, ha, e)], c); kit.board([s(i - 1, ha, 1), s(i, hb, 1), s(i, hb, -1), s(i - 1, ha, -1)], c);
  }
}
/** The track of a small train that people ride in a park, 16 inches between its rails: gravel, ties and rails on the ground, or level from end to end on a trestle. */
export function track(kit: Kit, line: [number, number][], up: (x: number, z: number) => number, trestle: boolean) {
  const at = steps(line, trestle ? 1.5 : 2), last = at[at.length - 1], y0 = up(at[0][0], at[0][1]), y1 = up(last[0], last[1]), GRAVEL: RGB = [0.3, 0.285, 0.26], TIE: RGB = [0.13, 0.1, 0.075], RAIL: RGB = [0.24, 0.22, 0.21];
  const y = at.map(([x, z, s]) => (trestle ? y0 + ((y1 - y0) * s) / (last[2] || 1) : up(x, z)) + 0.06), way = at.map((_, i) => { const [a, b] = at[Math.max(0, i - 1)], [c, d] = at[Math.min(at.length - 1, i + 1)], l = Math.hypot(c - a, d - b) || 1; return [(c - a) / l, (d - b) / l]; });
  const p = (i: number, o: number, h: number): P3 => [at[i][0] - way[i][1] * o, y[i] + h, at[i][1] + way[i][0] * o];
  for (let i = 1; i < at.length; i++) {
    const a = at[i - 1], b = at[i], l = b[2] - a[2], n = Math.max(1, Math.round(l / 0.5));
    if (!trestle) { kit.board([p(i - 1, -0.62, 0), p(i, -0.62, 0), p(i, 0.62, 0), p(i - 1, 0.62, 0)], GRAVEL); for (const e of [-1, 1]) kit.board([p(i - 1, e * 0.62, 0), p(i, e * 0.62, 0), p(i, e * 0.85, -0.25), p(i - 1, e * 0.85, -0.25)], GRAVEL); }
    else { for (const e of [-0.4, 0.4]) { kit.board([p(i - 1, e, -0.3), p(i, e, -0.3), p(i, e, 0.02), p(i - 1, e, 0.02)], TIE); if (i % 2) kit.bar([p(i, e, 0)[0], Math.min(up(b[0], b[1]) - 0.3, y[i] - 0.3), p(i, e, 0)[2]], p(i, e, 0), 0.09, TIE, 5); } }
    for (let k = 0; k < n; k++) { const u = (k + 0.5) / n, [dx, dz] = way[i], x = a[0] + (b[0] - a[0]) * u, z = a[1] + (b[1] - a[1]) * u, h = y[i - 1] + (y[i] - y[i - 1]) * u + 0.045, q = (v: number, o: number): P3 => [x + dx * v - dz * o, h, z + dz * v + dx * o]; kit.board([q(-0.07, -0.44), q(0.07, -0.44), q(0.07, 0.44), q(-0.07, 0.44)], TIE); }
    for (const e of [-0.203, 0.203]) kit.bar(p(i - 1, e, 0.075), p(i, e, 0.075), 0.026, RAIL, 4);
  }
}
/** Water that falls over a sill, down to the right of the line as one goes along it, with foam below. What is wet has 30 and more in its red, where the foam is whiter the higher it is, how far along in its green and how far down in its blue (KIT_FRAG). `how` is how high it falls in metres, and 100 for each tenth of a metre above the sea of the water below, if that is known. */
export function falls(kit: Kit, line: [number, number][], up: (x: number, z: number) => number, how: number) {
  const n = Math.round(how * 10), high = (n % 1000) / 10, level = Math.floor(n / 1000), at = steps(line, 2), SILL: RGB = [0.27, 0.255, 0.23], ROCK: RGB = [0.25, 0.225, 0.18], way = at.map((_, i) => { const [a, b] = at[Math.max(0, i - 1)], [c, d] = at[Math.min(at.length - 1, i + 1)], l = Math.hypot(c - a, d - b) || 1; return [-(d - b) / l, (c - a) / l]; }), y = at.map(([x, z], i) => { if (level) return level / 10; const g = [-1.5, 0, 1.5].map((o) => up(x + way[i][0] * o, z + way[i][1] * o)); return Math.max(...g); });
  const p = (i: number, o: number, h: number): P3 => [at[i][0] + way[i][0] * o, h, at[i][1] + way[i][1] * o], low = (i: number, o: number) => level ? level / 10 + 0.1 : Math.min(y[i], up(at[i][0] + way[i][0] * o, at[i][1] + way[i][1] * o)) + 0.14, R = [[-0.1, 1, 0.5], [0.12, 0.96, 0.56], [0.3 + high * 0.25, 0.45, 0.6], [0.45 + high * 0.4, 0, 0.7]], END = 3 + high * 3;
  for (let i = 1; i < at.length; i++) {
    if (level) { kit.board([p(i - 1, -0.55, y[i - 1] - 0.4), p(i, -0.55, y[i] - 0.4), p(i, -0.55, y[i] + high), p(i - 1, -0.55, y[i - 1] + high)], SILL); kit.board([p(i - 1, -0.55, y[i - 1] + high), p(i, -0.55, y[i] + high), p(i, -0.1, y[i] + high - 0.02), p(i - 1, -0.1, y[i - 1] + high - 0.02)], SILL); }
    const n0 = kit.pos.length / 3, rows = [...(level ? [] : [[-2 - high * 5, 0, 0.5, 0], [-0.5, 0.97, 0.5, 0]]), ...R.map(([o, h, f]) => [o, h, f, 1]), [END * 0.45, 0, 0.48, 0], [END, 0, 0.2, 0]];
    rows.forEach(([o, h, f, edge], k) => { for (const j of [i - 1, i]) { const l = low(j, o), a = p(j, o * (edge || o < 0 ? 1 : 0.8 + 0.4 * own(at[j][0], at[j][1], 3)), l + (y[j] + high - l) * h); kit.pos.push(...a); kit.nor.push(way[j][0] * (edge ? 0.5 : 0), edge ? 0.86 : 1, way[j][1] * (edge ? 0.5 : 0)); kit.col.push(30 + f, at[j][2], edge ? k * 0.35 * (0.5 + high) : o < 0 ? o : 1 + o); } });
    if (!level) for (const [j, s] of [[0, 0], [at.length - 1, 1]]) if (j === (s ? i : i - 1)) { const foot = p(j, 0, y[j] - 0.4), top = p(j, -0.1, y[j] + high + 0.05); kit.board([p(j, -2 - high * 5, y[j] - 0.4), foot, top, top], ROCK); kit.board([foot, p(j, 0.9 + high, y[j] - 0.4), top, top], ROCK); } // rock on both sides holds the water of a creek
    for (let k = 0; k + 1 < rows.length; k++) { const q = n0 + k * 2; kit.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
}
const own = (x: number, z: number, n: number) => { const s = Math.sin(x * 12.9898 + z * 78.233 + n * 37.719) * 43758.5453; return s - Math.floor(s); };
/** A rock face in uneven beds along a line, where the ground beside it falls by more than a step. The ground of the map is too smooth to have a cliff: this one stands between how high it is on both sides. */
export function cliff(kit: Kit, line: [number, number][], up: (x: number, z: number) => number) {
  const at = steps(line, 2.6), REACH = 3.6, TURF: RGB = [0.2, 0.22, 0.125], BEDS = 4;
  const lie = at.map(([x, z], i) => {
    const [a, b] = at[Math.max(0, i - 1)], [c, d] = at[Math.min(at.length - 1, i + 1)], l = Math.hypot(c - a, d - b) || 1; let u = -(d - b) / l, v = (c - a) / l; if (up(x + u * REACH, z + v * REACH) < up(x - u * REACH, z - v * REACH)) { u = -u; v = -v; } // u, v go up the hill
    return { x, z, u, v, top: up(x + u * REACH, z + v * REACH), low: up(x - u * REACH, z - v * REACH) };
  });
  const steep = (i: number) => i > 0 && i < lie.length && Math.min(lie[i - 1].top - lie[i - 1].low, lie[i].top - lie[i].low) > 0.9 && lie[i - 1].u * lie[i].u + lie[i - 1].v * lie[i].v > 0;
  for (let i = 1; i < lie.length; i++) {
    if (!steep(i)) continue; const from = i - 1; while (steep(i + 1)) i++; if (i - from < 4) continue; // a stub of rock alone on a bank is none
    const rows = lie.slice(from, i + 1).map(({ x, z, u, v, top, low }, j, all) => {
      const end = j === 0 || j === all.length - 1, mid = up(x, z), p = (o: number, y: number): P3 => [x + u * o, y, z + v * o], face: P3[] = [];
      for (let k = 0; k <= BEDS; k++) { const h = low - 0.5 + (top + 0.6 - low) * (k / BEDS) ** 0.9, o = -1.9 + (k / BEDS) * 1.1 + (own(x, z, k) - 0.5) * 0.9; face.push(p(o, end ? Math.min(h, up(x + u * o, z + v * o) - 0.05) : h)); } // it comes out of the ground and goes back into it
      return { x, z, face, tall: top - low, back: p(REACH, end ? up(x + u * REACH, z + v * REACH) - 0.05 : top + 0.04), lip: p(0.6 + own(x, z, 9) * 0.9, end ? mid - 0.05 : top + 0.12) };
    });
    for (let j = 1; j < rows.length; j++) {
      const a = rows[j - 1], b = rows[j], n = Math.max(1, Math.min(BEDS, Math.round(b.tall / 1.2)));
      for (let k = 0; k < BEDS; k++) { const t = 0.72 + own(b.x, b.z, k + 20) * 0.4 - (k % 2) * 0.12, w = own(0, Math.round(a.face[k][1] / 1.5), n); kit.board([a.face[k], b.face[k], b.face[k + 1], a.face[k + 1]], [0.43 * t, (0.385 + w * 0.02) * t, (0.3 + w * 0.03) * t]); }
      kit.board([a.face[BEDS], b.face[BEDS], b.lip, a.lip], [0.36, 0.33, 0.265]); kit.board([a.lip, b.lip, b.back, a.back], TURF);
    }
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
/** a small tractor with pedals, and the child on it, who has no face */
export function pedal() { const b = new B(); b.box(0, 0.24, -0.12, 0.2, 0.2, 0.62, '#ffffff', { tint: 1 }).box(0, 0.36, 0.3, 0.3, 0.06, 0.26, '#2b2d2f').box(0, 0.44, -0.12, 0.04, 0.2, 0.04, '#2b2d2f').box(0, 0.62, -0.08, 0.26, 0.03, 0.03, '#2b2d2f'); for (const e of [-0.24, 0.24]) b.box(e, 0, 0.3, 0.08, 0.42, 0.42, '#26282a').box(e * 0.7, 0, -0.36, 0.06, 0.22, 0.22, '#26282a').box(e * 0.42, 0.3, 0.08, 0.1, 0.12, 0.42, '#3a4656').box(e * 0.75, 0.62, 0.1, 0.07, 0.09, 0.34, '#b08a6c'); return b.box(0, 0.42, 0.28, 0.26, 0.4, 0.18, '#7d8b98').box(0, 0.83, 0.27, 0.18, 0.2, 0.18, '#a37d62').box(0, 0.98, 0.29, 0.2, 0.08, 0.2, '#4b382b'); }
/** a hay wagon with benches along its sides, and its pole */
export function wagon() { const b = new B(); b.box(0, 0.86, 0.3, 1.9, 0.12, 5, '#6b4a30').box(0, 0.6, 0.3, 0.3, 0.26, 4.6, '#3b2c20').box(0, 0.62, -3.6, 0.09, 0.09, 3.4, '#5b4230').box(0, 1.5, -1.95, 1.5, 0.06, 0.45, '#5b4230').box(0, 0.98, -1.95, 0.08, 0.52, 0.3, '#3b2c20'); for (const e of [-0.92, 0.92]) { b.box(e, 1.35, 0.3, 0.06, 0.1, 5, '#7d3a2c').box(e, 1.6, 0.3, 0.06, 0.1, 5, '#7d3a2c').box(e * 0.72, 0.98, 0.5, 0.42, 0.38, 4.2, '#a48d55'); for (const z of [-2.15, -0.5, 1.15, 2.75]) b.box(e, 0.98, z, 0.07, 0.74, 0.07, '#5b4230'); for (const z of [-1.45, 1.95]) b.tube(e * 1.05, [[z - 0.5, 0.02, 0.5], [z - 0.35, 0.36, 0.5], [z, 0.5, 0.5], [z + 0.35, 0.36, 0.5], [z + 0.5, 0.02, 0.5]].map(([q, r, y]): [number, number, number, number] => [q, r * 0.12, y, r ? 8.3 : 1]), 6, '#4b3a2a'); } return b; }
/** The tall middle of a barn over a way through it: red boards, a gray roof that reaches over, white trim, and at both ends two sliding doors with white crosses beside the way in. */
export function barn(kit: Kit, [x0, z0, x1, z1, wide, eave, ridge]: number[], up: (x: number, z: number) => number) {
  const L = Math.hypot(x1 - x0, z1 - z0), u = (x1 - x0) / L, v = (z1 - z0) / L, y0 = up((x0 + x1) / 2, (z0 + z1) / 2), W = wide / 2, RED: RGB = [0.15, 0.04, 0.033], TRIM: RGB = [0.62, 0.61, 0.58], ROOF: RGB = [0.2, 0.19, 0.18], DARK: RGB = [0.035, 0.03, 0.028], PANE: RGB = [0.1, 0.12, 0.14];
  const p = (a: number, s: number, h: number): P3 => [x0 + u * a - v * s, y0 + h, z0 + v * a + u * s];
  for (const s of [-1, 1]) {
    kit.board([p(0, s * W, -0.4), p(L, s * W, -0.4), p(L, s * W, eave), p(0, s * W, eave)], RED);
    const o = (a: number, d: number): [P3, P3] => [p(a, 0, ridge + d), p(a, s * (W + 0.9), eave - ((ridge - eave) / W) * 0.9 + d)], [a, b] = o(-1.1, 0.12), [c, d] = o(L + 1.1, 0.12); kit.board([a, b, d, c], ROOF); for (const [e, f] of [[a, b], [c, d]]) kit.bar(e, f, 0.14, TRIM, 4);
  }
  for (const [a, out] of [[0, -1], [L, 1]]) {
    const q = (s: number, h: number, t = 0) => p(a + out * t, s, h), rect = (s: number, h: number, w: number, g: number, c: RGB, t: number) => kit.board([q(s - w / 2, h, t), q(s + w / 2, h, t), q(s + w / 2, h + g, t), q(s - w / 2, h + g, t)], c), line = (s: number, h: number, r: number, g: number, t: number) => kit.bar(q(s, h, t), q(r, g, t), 0.06, TRIM, 4);
    kit.board([q(-W, -0.4), q(W, -0.4), q(W, eave), q(-W, eave)], RED); kit.board([q(-W, eave), q(W, eave), q(0, ridge), q(0, ridge)], RED); rect(0, 0, 5, 3.4, DARK, 0.03);
    const door = (s: number, h: number, w: number, g: number) => { for (const e of [-1, 1]) { const m = s + (e * w) / 4, l = m - w / 4, r = m + w / 4; line(l, h, r, h, 0.1); line(l, h + g, r, h + g, 0.1); line(l, h, l, h + g, 0.1); line(r, h, r, h + g, 0.1); line(l, h, r, h + g, 0.1); line(r, h, l, h + g, 0.1); } };
    for (const s of [-1, 1]) { door(s * (2.5 + (W - 2.5) / 2), 0.1, W - 2.9, 3.2); for (const w of [0.28, 0.72]) { rect(s * W * w, 4.5, 1.1, 1.6, PANE, 0.04); for (const e of [-0.55, 0.55]) line(s * W * w + e, 4.5, s * W * w + e, 6.1, 0.08); line(s * W * w - 0.55, 4.5, s * W * w + 0.55, 4.5, 0.08); line(s * W * w - 0.55, 6.1, s * W * w + 0.55, 6.1, 0.08); } }
    line(-W, 3.7, W, 3.7, 0.12); door(0, eave - 1.2, 1.9, 1.9);
  }
}
/** if a day, as month and day, is in the season */
export const inSeason = (md: number, s?: [number, number]) => !s || (s[0] <= s[1] ? md >= s[0] && md <= s[1] : md >= s[0] || md <= s[1]);
function chair() { return new B().box(0, -2.1, 0, 0.05, 2.1, 0.05, '#565a5d').box(0, -2.65, -0.12, 1.3, 0.07, 0.5, '#3f6b57').box(0, -2.6, 0.12, 1.3, 0.55, 0.06, '#3f6b57').box(-0.62, -2.6, -0.05, 0.05, 0.6, 0.05, '#565a5d').box(0.62, -2.6, -0.05, 0.05, 0.6, 0.05, '#565a5d').box(0, -2.12, 0.05, 1.3, 0.05, 0.05, '#565a5d').box(0, -2.35, -0.45, 1.3, 0.04, 0.04, '#565a5d'); }

/** metres per pixel beyond which none of it is seen */
const FAR = 1.6, CABLE = 9.5, APART = 15, SIDE = 2.1;
export class Zoo {
  movers = new Seen('zoolife');
  group = new THREE.Group(); private file: ZooFile | null = null; private built = false; private rail: Run | null = null; private hid: number[] = []; private lift: Run | null = null; private boat: Run | null = null; private track: Run | null = null; private way: Run | null = null; private mid = [0, 0, 0]; private batch = new Map<string, Batch>(); private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private C = new THREE.Color();
  constructor(private en: Engine, private on: () => boolean, /** the time to show in ms */ private clock: () => number, /** the day to show as month and day, 401 for April 1 */ private day: () => number) { this.group.visible = false; en.scene.add(this.group); }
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
    if (f.track && f.track.length > 2) this.track = new Run(steps([...f.track, f.track[0]], 2).slice(0, -1).map(([x, z]): P3 => [x, up(x, z), z]), true);
    if (f.wagon && f.wagon.length > 1) this.way = new Run(steps(f.wagon, 4).map(([x, z]): P3 => [x, up(x, z), z]));
    for (const b of f.barns ?? []) barn(kit, b, up);
    for (const c of f.cages ?? []) { const [x, z, r] = c.map((v) => v / 10), n = 10, P = (i: number, h: number, q = r): P3 => { const a = (i / n) * Math.PI * 2, u = x + Math.sin(a) * q, v = z + Math.cos(a) * q; return [u, up(u, v) + h, v]; }; fence(kit, 0, Array.from({ length: n + 1 }, (_, i) => { const p = P(i, 0); return [p[0], p[2]]; }), up, 2.8); for (let i = 0; i < n; i++) { kit.bar(P(i, 0), P(i, 2.8), 0.05, WOOD, 4); kit.bar(P(i, 2.8), [x, up(x, z) + 4.1, z], 0.04, WOOD, 4); kit.bar(P(i, 2.8), P(i + 1, 2.8), 0.04, WOOD, 4); } kit.bar([x - r * 0.6, up(x - r * 0.6, z) + 1.7, z], [x + r * 0.6, up(x + r * 0.6, z) + 1.9, z], 0.05, WOOD, 5); }
    const m = gear(), mesh = (mat: THREE.Material, idx: number[], order: number, a: Record<string, [number[], number]>) => { if (!idx.length) return; const g = new THREE.BufferGeometry(); for (const [k, [v, n]] of Object.entries(a)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); g.setIndex(idx); g.computeBoundingSphere(); const o = new THREE.Mesh(g, mat); o.renderOrder = order; o.matrixAutoUpdate = false; this.group.add(o); };
    mesh(m[0], kit.idx, 7, { position: [kit.pos, 3], normal: [kit.nor, 3], tone: [kit.col, 3] }); mesh(m[1], kit.nidx, 9, { position: [kit.net, 3], weave: [kit.uv, 4] });
  }
  private put(k: string, p: P3, to: P3, paint = '#ffffff') { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(SHAPES(k), false, this.group, (o) => this.en.casters.push(o)))); const x = to[0] - p[0], z = to[2] - p[2], l = Math.hypot(x, z) || 1; this.E.set(k === 'chair' ? 0 : Math.atan2(to[1] - p[1], l), -Math.atan2(x, -z), 0); this.M.compose(this.V.set(...p), this.Q.setFromEuler(this.E), ONE); b.add(this.M, this.C.set(paint), 0.5, 0); }
  update() {
    const f = this.file, en = this.en, q = en.rig.pose, show = !!f && this.on() && !!en.city.heightData && en.mpp < FAR * en.city.more && Math.hypot(q.x - this.mid[0], q.z - this.mid[1]) < this.mid[2] + 900 + q.dist * 0.6; this.group.visible = show; this.movers.clear(); if (!f || !show) return;
    if (!this.built) { this.built = true; this.build(f); }
    const open = U.uLamps.value < 0.35, t = this.clock() / 1000;
    if (this.rail) { const R = this.rail, head = open ? round(t, R.len, 3, 75) : 0; for (let k = 0; k <= COACHES; k++) { const s = (((head - k * (COACH + GAP)) % R.len) + R.len) % R.len, [p, i] = R.at(s); if (this.hid[i] === 1) continue; const [n] = R.at((s + 1) % R.len); this.put(k ? 'coach' : 'engine', p, n, ['#7a4a42', '#a08a58', '#4f6377'][k % 3]); this.movers.add(k, p[0], p[1] + 1, p[2], 4, WORDS.railway); } }
    if (this.lift) { const R = this.lift, n = Math.floor((2 * R.len) / APART), move = open ? (t * 1.1) % APART : 0; for (let k = 0; k < n; k++) { const s = k * APART + move, back = s > R.len, a = back ? 2 * R.len - s : s; if (a < 0) continue; const [p] = R.at(a), [o] = R.at(Math.min(R.len, a + 0.5)), [m] = R.at(Math.max(0, a - 0.5)), l = Math.hypot(o[0] - m[0], o[2] - m[2]) || 1, u = (-(o[2] - m[2]) / l) * (back ? -SIDE : SIDE), v = ((o[0] - m[0]) / l) * (back ? -SIDE : SIDE), e = back ? -1 : 1; const at: P3 = [p[0] + u, p[1], p[2] + v]; this.movers.add(100 + k, at[0], at[1] - 1.5, at[2], 2.4, WORDS.chair); this.put('chair', at, [at[0] + (o[0] - m[0]) * e, at[1], at[2] + (o[2] - m[2]) * e]); } }
    if (this.boat) { const R = this.boat, [s, way] = open ? shuttle(t, R.len, 1.6, 150) : ([0, 1] as const), [p] = R.at(s), [o] = R.at(Math.min(R.len, s + 1)), [m] = R.at(Math.max(0, s - 1)), y = Math.max(0, en.city.height(p[0], p[2])) + 0.1; this.movers.add(50, p[0], y + 1, p[2], 7, WORDS.pontoon); this.put('pontoon', [p[0], y, p[2]], [p[0] + (o[0] - m[0]) * way, y, p[2] + (o[2] - m[2]) * way]); }
    const runs = open && inSeason(this.day(), f.season);
    if (this.track && runs) for (let k = 0; k < 4; k++) { const R = this.track, s = (((t * (0.9 + k * 0.03) + (k * R.len) / 4) % R.len) + R.len) % R.len, [p] = R.at(s), [n] = R.at((s + 0.7) % R.len); this.movers.add(60 + k, p[0], p[1] + 0.6, p[2], 2.5, WORDS.pedal); this.put('pedal', p, n, ['#3f7a3a', '#a33a2e', '#3b5f8c', '#c29a35'][k]); }
    if (this.way && runs) {
      const R = this.way, [s0, dir] = shuttle(t, R.len - 14, 1.3, 240), s = s0 + 7, p = R.at(s)[0], n = R.at(s + dir * 3)[0], l = Math.hypot(n[0] - p[0], n[2] - p[2]) || 1, u = (n[0] - p[0]) / l, v = (n[2] - p[2]) / l; this.put('wagon', p, n); this.movers.add(70, p[0], p[1] + 1, p[2], 6, WORDS.wagon);
      const moves = s0 > 0 && s0 < R.len - 14, at = (ahead: number, side: number, h: number): P3 => { const x = p[0] + u * ahead - v * side, z = p[2] + v * ahead + u * side; return [x, Math.max(0, en.city.height(x, z)) + h, z]; };
      for (const e of [-0.62, 0.62]) { const go = (k: string, q: P3, tip = 0) => this.put(k, q, [q[0] + u, q[1] + tip, q[2] + v]); go('bay', at(4.1, e, 0)); go('bayhead', at(4.88, e, 1.32), 0.25); for (const [ahead, side, k] of [[0.66, 0.2, 1], [0.66, -0.2, -1], [-0.7, 0.2, -1], [-0.7, -0.2, 1]]) go('bayleg', at(4.1 + ahead, e + side, 0.88), moves ? Math.sin(t * 4.2) * 0.34 * k : 0); }
    }
    for (const b of this.batch.values()) b.flush();
  }
}
const ONE = new THREE.Vector3(1, 1, 1), shapes: Record<string, THREE.BufferGeometry> = {}, SHAPES = (k: string) => (shapes[k] ??= k === 'engine' ? engine().build() : k === 'coach' ? coach().build() : k === 'chair' ? chair().build() : k === 'pedal' ? pedal().build() : k === 'wagon' ? wagon().build() : MODELS[k].geo);
