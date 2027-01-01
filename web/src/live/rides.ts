import * as THREE from 'three';
import type { Circle } from '../engine/clearing.ts';
import type { Listing } from '../engine/listings.ts';
import type { Engine } from '../engine/engine.ts';
import { bulbMaterial, SHOWS, showOf } from '../engine/decor.ts';
import { U } from '../engine/env.ts';
import { B, Batch } from './models.ts';
import { gear, Kit, type P3, type RGB } from './pitches.ts';
import { shelter } from './parkland.ts';
import { coach, engine, fence, round, Run } from './zoo.ts';
import { Seen, WORDS } from './movers.ts';

/**
 * A theme park: roller coasters with their trains, a railway, water slides and the other rides, from a file of tools/bake/rides.py. Where they are is OpenStreetMap's
 * and how high the tracks run is a laser survey's; frames, colors and the shapes of the small rides are the usual. Everything that moves is made up. It runs by day, by the
 * clock, so everyone sees the same.
 */
export interface Coaster { n: string; /** 1 if the track closes */ ring: number; /** what it stands on: 0 posts, 1 a wooden frame, 2 a lattice of steel, 3 posts, with the train under the track */ look: number; /** colors of the track and of the frame */ paint: string[]; /** 1 if its hills are made up */ made: number; /** first and last point in the station */ st: [number, number]; /** x, z and height over the ground, x, z, .. in tenths of a metre, about 1 m apart */ p: number[] }
export interface RidesFile {
  asOf: string; coasters: Coaster[]; /** the railway once round: x, z, and what the piece after it is: 0 open, 1 a tunnel, 2 a bridge */ rail: [number, number, number][];
  /** 0 a slide or 1 a flume, its highest point, then x, z, height, .. in tenths of a metre */ slides: number[][];
  /** kind, x, z, radius and height in tenths of a metre, a number of its own, degrees */ flat: number[][]; /** as those of a zoo */ bars: number[][]; /** stations that are houses in the tiles and become open roofs, and what is needed for their posts, as in parkland.ts */ looks?: NonNullable<Listing['looks']>; roofs?: number[][];
}
type Up = (x: number, z: number) => number;
const G = 9.81, STEEL: RGB = [0.27, 0.28, 0.28], DECK: RGB = [0.34, 0.31, 0.27], WATER: RGB = [0.1, 0.19, 0.2], TUBES: RGB[] = [[0.12, 0.27, 0.32], [0.45, 0.36, 0.13], [0.38, 0.14, 0.1], [0.5, 0.49, 0.45]];
const rgb = (hex: string): RGB => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };

/** A coaster's track in the air: points about 1 m apart, which way is up for the train at each, how far along they are, and how fast a train passes. */
export interface Course { q: P3[]; up: P3[]; side: P3[]; h: number[]; s: number[]; v: number[]; /** point where the train rests */ rest: number }
export function course(c: Coaster, ground: Up): Course {
  const n = Math.floor(c.p.length / 3), wrap = (i: number) => (c.ring ? ((i % (n - 1)) + n - 1) % (n - 1) : Math.max(0, Math.min(n - 1, i))), h = Array.from({ length: n }, (_, i) => c.p[i * 3 + 2] / 10), foot = h.map((_, i) => ground(c.p[i * 3] / 10, c.p[i * 3 + 1] / 10));
  const mean = (a: number[], i: number, r: number) => { let t = 0; for (let k = -r; k <= r; k++) t += a[wrap(i + k)]; return t / (2 * r + 1); }, y = h.map((v, i) => v + mean(foot, i, 3)), q = h.map((_, i): P3 => [c.p[i * 3] / 10, y[i], c.p[i * 3 + 1] / 10]);
  const s = [0]; for (let i = 1; i < n; i++) s.push(s[i - 1] + Math.hypot(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1], q[i][2] - q[i - 1][2]));
  const rest = Math.round((c.st[0] + c.st[1]) / 2), top = y.indexOf(Math.max(...y)), from = Math.max(y[0], y[n - 1]) + 1, along = (i: number) => (i - rest + n - 1) % (n - 1), lift = along(top);
  // hauled up to the top, then what it falls is what it gains, less a little for every metre; slow again on the way into the station
  const v = y.map((a, i) => { if (!c.ring) return Math.max(2.5, Math.sqrt(2 * G * Math.max(0, from - a))); const k = along(i); if (k <= lift) return k < 6 ? 1.5 : 3.2; const E = y[top] + 1 - (y[top] - y[rest]) * 0.55 * ((k - lift) / (n - lift)); return Math.min(Math.max(4, Math.sqrt(2 * G * Math.max(0, E - a))), 3 + Math.max(0, n - 1 - k - 12) * 0.35); });
  const turn = q.map((_, i) => { const a = q[wrap(i - 4)], b = q[i], d = q[wrap(i + 4)], t = Math.atan2(d[2] - b[2], d[0] - b[0]) - Math.atan2(b[2] - a[2], b[0] - a[0]); return Math.atan2(Math.sin(t), Math.cos(t)) / 4; }), lean = turn.map((k, i) => Math.max(-1.15, Math.min(1.15, Math.atan((k * v[i] * v[i]) / G) * 0.8))), up: P3[] = [], side: P3[] = [];
  const T = new THREE.Vector3(), S = new THREE.Vector3(), W = new THREE.Vector3();
  for (let i = 0; i < n; i++) { const a = q[wrap(i - 1)], b = q[wrap(i + 1)], l = mean(lean, i, 5); T.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(); S.set(-T.z, 0, T.x).normalize(); W.crossVectors(S, T); const co = Math.cos(l), si = Math.sin(l); side.push([S.x * co - W.x * si, S.y * co - W.y * si, S.z * co - W.z * si]); up.push([W.x * co + S.x * si, W.y * co + S.y * si, W.z * co + S.z * si]); }
  return { q, up, side, h, s, v, rest };
}
/** When a train is where: seconds from the start at each point it passes, in turn. */
export function table(c: Coaster, k: Course): { at: number[]; t: number[] } {
  const n = k.q.length, at: number[] = [], t: number[] = []; let now = 0; const go = (i: number, j: number, v?: number) => { const d = j > i ? 1 : -1; for (let a = i; a !== j; a += d) { at.push(k.s[a]); t.push(now); now += Math.abs(k.s[a + d] - k.s[a]) / (v ?? Math.max(1.5, (k.v[a] + k.v[a + d]) / 2)); } }, hold = (i: number, sec: number) => { at.push(k.s[i]); t.push(now); now += sec; };
  if (c.ring) { const len = k.s[n - 1]; for (let i = 0; i < n; i++) { const a = k.rest + i, r = a % (n - 1), b = (a + 1) % (n - 1); if (i === n - 1) break; at.push(k.s[r] + (a >= n - 1 ? len : 0)); t.push(now); now += Math.max(0.05, Math.abs((b ? k.s[b] : len) - k.s[r])) / ((k.v[r] + k.v[b]) / 2); } at.push(k.s[k.rest] + len); t.push(now); return { at, t }; }
  const e = 9; go(k.rest, e, 3); hold(e, 2); go(e, n - 1 - e); hold(n - 1 - e, 3); go(n - 1 - e, e); hold(e, 2); go(e, k.rest, 3); at.push(k.s[k.rest]); t.push(now); return { at, t }; // pulled back, let go, caught at the other end, and the same backwards
}
const find = (a: number[], v: number) => { let lo = 0, hi = a.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m; else hi = m; } return lo; };
/** How far along the track the middle of a train is, `sec` seconds after it leaves. */
export const spot = (w: { at: number[]; t: number[] }, sec: number) => { const i = find(w.t, sec), d = w.t[i + 1] - w.t[i] || 1, u = Math.min(1, Math.max(0, (sec - w.t[i]) / d)); return w.at[i] + (w.at[i + 1] - w.at[i]) * u; };

/** The track and what it stands on. */
export function frame(kit: Kit, c: Coaster, k: Course, ground: Up) {
  const n = k.q.length, wood = c.look === 1, under = c.look === 3, track = rgb(c.paint[0] ?? '#8a4a34'), post = rgb(c.paint[1] ?? '#a9a69c');
  const on = (i: number, across: number, high: number): P3 => { const q = k.q[i], s = k.side[i], u = k.up[i]; return [q[0] + s[0] * across + u[0] * high, q[1] + s[1] * across + u[1] * high, q[2] + s[2] * across + u[2] * high]; }, spine = under ? 0.55 : -0.42;
  for (let i = 0; i + 1 < n; i += 2) {
    const j = Math.min(n - 1, i + 2); for (const e of [-0.55, 0.55]) kit.bar(on(i, e, 0), on(j, e, 0), 0.075, track, 4);
    if (wood) { kit.bar(on(i, -1.35, -0.14), on(i, 1.35, -0.14), 0.08, post, 3); for (const e of [-1.3, 1.3]) { kit.bar(on(i, e, 0.95), on(j, e, 0.95), 0.045, post, 3); if (i % 4 === 0) kit.bar(on(i, e, -0.14), on(i, e, 0.95), 0.045, post, 3); } } else { kit.bar(on(i, 0, spine), on(j, 0, spine), under ? 0.32 : 0.15, track, under ? 4 : 5); for (const a of [i, Math.min(n - 1, i + 1)]) for (const e of [-0.55, 0.55]) kit.bar(on(a, e, 0), on(a, 0, spine), 0.045, track, 3); }
  }
  /** whether a lower piece of track runs through where a post would stand */
  const fine = (i: number, x: number, z: number, room: number) => { for (let j = 0; j < n; j += 2) if (Math.abs(i - j) > 8 && Math.abs(i - j) < n - 8 && k.q[j][1] < k.q[i][1] - 0.5 && Math.hypot(k.q[j][0] - x, k.q[j][2] - z) < room) return false; return true; };
  if (wood || c.look === 2) {
    const step = wood ? 3 : 9, deep = wood ? 3 : 6, half = wood ? 1.15 : 1.5, lean = wood ? 0.2 : 0.07, r = wood ? 0.1 : 0.13, sides = wood ? 3 : 4; let last: { l: P3[]; r: P3[] } | null = null;
    for (let i = 0; i < n - 1; i += step) {
      const q = k.q[i], a = k.side[i], l = Math.hypot(a[0], a[2]) || 1, u = a[0] / l, v = a[2] / l, tall = q[1] - ground(q[0], q[2]); if (tall < 1.2 || !fine(i, q[0], q[2], 3)) { last = null; continue; }
      const top = q[1] - (wood ? 0.25 : 0.6), leg = (e: number, w: number, y: number): P3 => { const o = e * (w + (top - y) * lean); return [q[0] + u * o, y, q[2] + v * o]; }, L: P3[] = [], R: P3[] = [], base = Math.min(ground(q[0] - u * 3, q[2] - v * 3), ground(q[0] + u * 3, q[2] + v * 3)) - 0.4;
      for (let y = top; y > base + deep * 0.4; y -= deep) { L.push(leg(-1, half, y)); R.push(leg(1, half, y)); } L.push(leg(-1, half, base)); R.push(leg(1, half, base)); kit.bar(L[0], L[L.length - 1], r, post, sides); kit.bar(R[0], R[R.length - 1], r, post, sides);
      if (wood && tall > 4) for (const e of [-0.4, 0.4]) kit.bar([q[0] + u * e, top, q[2] + v * e], [q[0] + u * e, base, q[2] + v * e], 0.075, post, 3);
      for (let m = 0; m < L.length - 1; m++) { kit.bar(L[m], R[m], r * 0.75, post, 3); if (wood) { if (m % 2) kit.bar(L[m], R[m + 1], r * 0.6, post, 3); else kit.bar(R[m], L[m + 1], r * 0.6, post, 3); } else { kit.bar(L[m], R[m + 1], r * 0.5, post, 3); kit.bar(R[m], L[m + 1], r * 0.5, post, 3); } }
      if (last) for (const [A, D] of [[last.l, L], [last.r, R]]) for (let m = 1; m < D.length - 1; m++) { const y = D[m][1], z = A.findIndex((p) => p[1] <= y + deep / 2); if (z < 1) continue; kit.bar(A[z], D[m], r * 0.65, post, 3); if ((m + i / step) % 2 === 0 && A[z + 1]) kit.bar(D[m], A[z + 1], r * 0.5, post, 3); }
      last = { l: L, r: R };
    } return;
  }
  for (let i = 5; i < n - 1; i += 1) { // posts stand where they find room, about 13 m apart
    const q = k.q[i], a = k.side[i], l = Math.hypot(a[0], a[2]) || 1, u = a[0] / l, v = a[2] / l, out = k.up[i][0] * u + k.up[i][2] * v > 0 ? -1 : 1, beside = under ? out * 2.3 : 0, x = q[0] + u * beside, z = q[2] + v * beside, g = ground(x, z), tall = q[1] - g; if (tall < 1.5) { i += 6; continue; } if (!fine(i, x, z, 2.2)) continue;
    const head = on(i, 0, spine), top: P3 = under ? [x, head[1] + 0.2, z] : head; kit.bar([top[0], g - 0.3, top[2]], top, tall > 14 ? 0.32 : 0.24, post, 7); if (under) kit.bar(top, head, 0.2, post, 6);
    if (tall > 11) { const o = beside + out * tall * 0.3, X = q[0] + u * o, Z = q[2] + v * o; if (fine(i, X, Z, 2.2)) kit.bar([X, ground(X, Z) - 0.3, Z], [top[0], top[1] - 0.6, top[2]], 0.22, post, 6); } i += 12;
  }
}
/** A trough that water runs down, on posts. */
export function trough(kit: Kit, l: number[], seed: number, ground: Up) {
  const flume = l[0] === 1, w = flume ? 0.95 : 0.6, c = flume ? DECK : TUBES[seed % TUBES.length], q: P3[] = []; for (let i = 2; i + 2 < l.length; i += 3) q.push([l[i] / 10, ground(l[i] / 10, l[i + 1] / 10) + l[i + 2] / 10, l[i + 1] / 10]);
  const e = q.map((p, i): P3[] => { const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, u = -(b[2] - a[2]) / d, v = (b[0] - a[0]) / d; return ([[-w, 0.5], [-w * 0.6, 0], [w * 0.6, 0], [w, 0.5]] as const).map(([o, y]): P3 => [p[0] + u * o, p[1] + y, p[2] + v * o]); });
  for (let i = 1; i < q.length; i++) { for (let k = 0; k < 3; k++) kit.board([e[i - 1][k], e[i][k], e[i][k + 1], e[i - 1][k + 1]], k === 1 ? (flume ? WATER : (c.map((v) => v * 0.75 + 0.03) as RGB)) : c); if (i % 6 === 3 && q[i][1] - ground(q[i][0], q[i][2]) > 0.8) kit.bar([q[i][0], ground(q[i][0], q[i][2]) - 0.2, q[i][2]], q[i], 0.11, flume ? DECK : STEEL, 5); }
}
/** What of a small ride stands still; the rest turns, see `part`. */
function stand(kit: Kit, f: number[], ground: Up) {
  const [kind, X, Z, R, H] = f, x = X / 10, z = Z / 10, r = Math.max(2.5, Math.min(13, R / 10)), y = ground(x, z), h = H / 10, disc = (a: number, hi: number, c: RGB) => { for (let i = 0; i < 16; i++) { const p = (k: number): [number, number] => [x + Math.cos((k / 16) * 6.2832) * a, z + Math.sin((k / 16) * 6.2832) * a], [q, s] = [p(i), p(i + 1)]; kit.board([[q[0], y + hi, q[1]], [s[0], y + hi, s[1]], [x, y + hi, z], [x, y + hi, z]], c); kit.board([[q[0], y - 0.4, q[1]], [s[0], y - 0.4, s[1]], [s[0], y + hi, s[1]], [q[0], y + hi, q[1]]], c); } };
  if (kind === 1) { const a = (f[6] * Math.PI) / 180, d = [Math.cos(a), Math.sin(a)]; for (const e of [-1.6, 1.6]) for (const s of [-1, 1]) kit.bar([x - d[1] * e + d[0] * s * r * 0.55, y - 0.3, z + d[0] * e + d[1] * s * r * 0.55], [x - d[1] * e, y + r + 1.6, z + d[0] * e], 0.2, STEEL, 6); kit.bar([x - d[1] * 1.9, y + r + 1.6, z + d[0] * 1.9], [x + d[1] * 1.9, y + r + 1.6, z - d[0] * 1.9], 0.25, STEEL, 7); return; }
  if (kind >= 5) { const tall = kind === 5 ? h || 40 : 8, w = kind === 5 ? 0.95 : 0.4; for (const a of [-w, w]) for (const b of [-w, w]) kit.bar([x + a, y - 0.3, z + b], [x + a, y + tall, z + b], kind === 5 ? 0.13 : 0.08, [0.52, 0.52, 0.5], 4); const st = kind === 5 ? 2.4 : 1.6; for (let q = 0; q + st <= tall + 0.1; q += st) for (const [a, b, c, d] of [[-w, -w, w, -w], [w, -w, w, w], [w, w, -w, w], [-w, w, -w, -w]]) { kit.bar([x + a, y + q, z + b], [x + c, y + q, z + d], 0.05, [0.5, 0.5, 0.48], 3); kit.bar([x + a, y + q, z + b], [x + c, y + q + st, z + d], 0.045, [0.5, 0.5, 0.48], 3); } disc(kind === 5 ? 4.2 : 2, 0.35, DECK); return; }
  disc(r, 0.4, DECK); if (kind !== 4) kit.bar([x, y, z], [x, y + (kind === 3 ? 6.4 : kind === 2 ? 4.6 : 1.4), z], kind === 3 ? 0.4 : 0.55, STEEL, 9);
}

const CAR = 2.6, APART = 2.9;
function car() { const b = new B(); b.box(0, 0.1, 0, 1.2, 0.16, CAR, '#26282a').box(0, 0.26, 0, 1.26, 0.42, CAR - 0.1, '#ffffff', { tint: 1 }); for (const z of [-0.65, 0.55]) b.box(0, 0.62, z + 0.35, 1.05, 0.62, 0.16, '#2d2f31').box(0, 0.62, z - 0.12, 1.05, 0.06, 0.1, '#8d9092'); for (const s of [-0.55, 0.55]) for (const z of [-0.95, 0.95]) b.box(s, -0.06, z, 0.12, 0.2, 0.34, '#1d1e20'); return b; }
function nose() { return new B().box(0, 0.2, -0.35, 1.2, 0.5, 0.7, '#ffffff', { tint: 1, tx: 0.22, tz: 0.2, dz: 0.18 }); }
function hung() { const b = new B(); b.box(0, 0.02, 0, 0.9, 0.12, CAR, '#26282a').box(0, -0.55, 0, 0.16, 0.6, 1.4, '#3a3d40'); for (const s of [-0.95, -0.32, 0.32, 0.95]) b.box(s, -1.75, 0.18, 0.5, 1.15, 0.2, '#ffffff', { tint: 1 }).box(s, -1.75, -0.15, 0.5, 0.16, 0.5, '#2d2f31').box(s, -1.25, -0.22, 0.42, 0.5, 0.12, '#8d9092'); b.box(0, -0.65, 0.12, 2.4, 0.14, 0.4, '#3a3d40'); return b; }
/** The part of a small ride that turns, for a radius of 5 m. */
function part(kind: number) {
  const b = new B(), P = ['#8c4a3c', '#b59a55', '#4d6b78', '#9b9484']; const ring = (n: number, r: number, f: (x: number, z: number, i: number) => void) => { for (let i = 0; i < n; i++) f(Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r, i); };
  if (kind === 2) { ring(16, 1, (x, z, i) => { const a = (i / 16) * 6.2832, c = ((i + 1) / 16) * 6.2832; b.fin([[0, 5.6, 0], [Math.cos(a) * 4.9, 4.2, Math.sin(a) * 4.9], [Math.cos(c) * 4.9, 4.2, Math.sin(c) * 4.9]], P[i % 2 ? 3 : 0]); }); for (const r of [2.7, 4.1]) ring(r > 3 ? 14 : 9, r, (x, z, i) => b.box(x, 0.4, z, 0.06, 3.9, 0.06, '#b8a565').box(x, 1.05 + (i % 3) * 0.18, z, 0.32, 0.5, 0.75, ['#8a7a66', '#d3cabb', '#4b3f38'][i % 3])); }
  else if (kind === 3) { ring(16, 1, (x, z, i) => { const a = (i / 16) * 6.2832, c = ((i + 1) / 16) * 6.2832; b.fin([[0, 7.1, 0], [Math.cos(a) * 3.2, 6.2, Math.sin(a) * 3.2], [Math.cos(c) * 3.2, 6.2, Math.sin(c) * 3.2]], P[i % 2 ? 1 : 2]); }); ring(16, 4.6, (x, z, i) => { b.fin([[x * 0.65, 6.2, z * 0.65], [x * 0.66, 6.2, z * 0.66], [x, 2.2, z]], '#5c5f61'); b.box(x, 1.75, z, 0.45, 0.5, 0.4, P[i % 4]); }); }
  else if (kind === 4) ring(6, 3.3, (x, z, i) => b.drum(x, 0.45, z, 1, 0.75, 10, P[i % 4]).drum(x, 1.2, z, 0.3, 0.12, 8, '#a8a49a'));
  else if (kind === 5) b.box(0, 0, 0, 4.2, 0.5, 4.2, '#4b4f52').box(0, 0.5, 2, 3.8, 0.9, 0.35, P[0]).box(0, 0.5, -2, 3.8, 0.9, 0.35, P[0]).box(2, 0.5, 0, 0.35, 0.9, 3.8, P[0]).box(-2, 0.5, 0, 0.35, 0.9, 3.8, P[0]);
  else if (kind === 6) b.box(0, 0, 0.75, 1.9, 1.1, 0.5, P[1]);
  else { b.drum(0, 0.9, 0, 0.62, 1, 12, '#8c4a3c'); ring(8, 1, (x, z, i) => { const at = (r: number, e: number, h: number): P3 => [x * r - z * e, h, z * r + x * e]; b.fin([at(0.3, -0.16, 1.75), at(3.5, -0.1, 1.2), at(3.5, 0.1, 1.2), at(0.3, 0.16, 1.75)], '#6b6e70'); for (const e of [-1, 1]) b.fin([at(0.3, e * 0.16, 1.75), at(3.5, e * 0.1, 1.2), at(3.5, e * 0.1, 1.02), at(0.3, e * 0.16, 1.35)], '#54575a'); b.drum(x * 4.1, 0.55, z * 4.1, 0.72, 0.62, 10, P[i % 4]).drum(x * 4.1, 1.17, z * 4.1, 0.56, 0.02, 10, '#2f3032').box(x * 4.45, 1.0, z * 4.45, 0.55, 0.62, 0.55, P[(i + 1) % 4]); }); }
  return b;
}
/** The wheel of a radius of 8 m, standing across z, and one of its cabins. */
function wheel() { const b = new B(), n = 16; for (let i = 0; i < n; i++) { const a = (i / n) * 6.2832, c = ((i + 1) / n) * 6.2832; for (const z of [-0.8, 0.8]) for (const r of [8, 7.1]) { const p = [Math.cos(a) * r, Math.sin(a) * r], q = [Math.cos(c) * r, Math.sin(c) * r], k = (r - 0.14) / r; b.fin([[p[0], p[1], z], [q[0], q[1], z], [q[0] * k, q[1] * k, z], [p[0] * k, p[1] * k, z]], '#b9b7b0'); } for (const z of [-0.8, 0.8]) b.fin([[-Math.sin(a) * 0.05, Math.cos(a) * 0.05, z], [Math.cos(a) * 8 - Math.sin(a) * 0.05, Math.sin(a) * 8 + Math.cos(a) * 0.05, z], [Math.cos(a) * 8 + Math.sin(a) * 0.05, Math.sin(a) * 8 - Math.cos(a) * 0.05, z], [Math.sin(a) * 0.05, -Math.cos(a) * 0.05, z]], '#a3a29c'); } return b; }
function cabin() { return new B().box(0, -1.5, 0, 1.1, 0.75, 1.2, '#ffffff', { tint: 1 }).box(0, -0.35, 0, 1.25, 0.1, 1.35, '#d5d0c4').box(-0.5, -0.8, 0, 0.05, 0.5, 0.05, '#77797a').box(0.5, -0.8, 0, 0.05, 0.5, 0.05, '#77797a'); }

/** A ride of 100 seconds in every 150 that begins and ends at rest: how many turns of `n` it has made. */
export const turns = (t: number, n: number) => { const u = Math.min(1, (((t % 150) + 150) % 150) / 100); return n * (u < 0.15 ? (u * u) / 0.255 : u > 0.85 ? 1 - ((1 - u) * (1 - u)) / 0.255 : (u - 0.075) / 0.85); };
/** How high the car of a drop tower of height 1 hangs. */
export const drop = (t: number) => { const u = ((t % 90) + 90) % 90; return u < 30 ? 0 : u < 60 ? (u - 30) / 30 : u < 64 ? 1 : u < 67 ? 1 - 0.75 * ((u - 64) / 3) ** 2 : Math.max(0, 0.25 * (1 - (u - 67) / 6)); };

/** A house number whose string plays one of the shows of decor.ts, the `nth` such. */
export const player = (show: (typeof SHOWS)[number][0], nth = 0) => { const i = SHOWS.findIndex((s) => s[0] === show), lo = i ? SHOWS[i - 1][1] : 0; for (let h = 0, n = 0; h < 256; h++) { const s = showOf(h); if (s >= lo + 0.004 && s < SHOWS[i][1] - 0.004 && n++ === nth) return h; } return 0; };
/** Bulbs a step apart along a line, x, y, z and the number that decor.ts reads. */
export function string(q: P3[], step: number, house: number): number[] { const out: number[] = []; let left = 0, k = 0; for (let i = 1; i < q.length; i++) { const a = q[i - 1], b = q[i], d = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); for (; left <= d && d; left += step) { const u = left / d; out.push(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, house * 128 + (k++ % 96)); } left -= d; } return out; }
/** The same bulbs in an order that a part of them, from the first, is every eighth, every fourth or every second; and how many those are. */
export function thinned(b: number[]): { at: number[]; upto: number[] } { const by: number[][] = [[], [], [], []]; for (let i = 0; i < b.length; i += 4) { const k = i / 4; by[k % 8 === 0 ? 0 : k % 4 === 0 ? 1 : k % 2 === 0 ? 2 : 3].push(...b.slice(i, i + 4)); } let n = 0; return { at: by.flat(), upto: by.map((l) => (n += l.length / 4)) }; }
/** The strings along both sides of a coaster's track. */
export function strung(c: Coaster, k: Course, house: number): number[] { const out: number[] = [], w = c.look === 1 ? 1.3 : 0.8, up = c.look === 1 ? 1 : c.look === 3 ? 0.35 : 0.12; for (const e of [-w, w]) out.push(...string(k.q.map((q, i): P3 => { const s = k.side[i], u = k.up[i]; return [q[0] + s[0] * e + u[0] * up, q[1] + s[1] * e + u[1] * up, q[2] + s[2] * e + u[2] * up]; }), 1.3, house)); return out; }
const circle = (x: number, y: number, z: number, r: number): P3[] => Array.from({ length: 33 }, (_, i) => [x + Math.cos((i / 32) * 6.2832) * r, y, z + Math.sin((i / 32) * 6.2832) * r]);
/** The strings of a small ride that stands still: round its deck, its canopy, or up its tower. */
export function hangs(f: number[], y: number, house: number): number[] {
  const x = f[1] / 10, z = f[2] / 10, r = Math.max(2.5, Math.min(13, f[3] / 10)), s = r / 5; if (f[0] === 1) return []; if (f[0] >= 5) { const w = f[0] === 5 ? 1.05 : 0.5, h = f[0] === 5 ? f[4] / 10 || 40 : 8; return [[-w, -w], [w, -w], [w, w], [-w, w]].flatMap(([a, b]) => string([[x + a, y + 0.5, z + b], [x + a, y + h, z + b]], 0.9, house)); }
  const out = string(circle(x, y + 0.5, z, r + 0.05), 0.8, house); if (f[0] === 2) out.push(...string(circle(x, y + 4.2 * s, z, 4.95 * s), 0.5, house)); if (f[0] === 3) out.push(...string(circle(x, y + 6.2 * s, z, 3.25 * s), 0.5, house)); return out;
}
/** what each coaster's lights do, in turn */ const ACTS = ['chase', 'rainbow', 'fill up', 'colour change', 'sparkle', 'alternate', 'twinkle'] as const;

/** metres per pixel beyond which none of it is seen */
const FAR = 3, NEAR = 1.2, PAINTS = ['#7a3a36', '#3f5a6b', '#8a7440', '#4d4f55', '#5d6b4a'];
export class Rides {
  movers = new Seen('rides');
  group = new THREE.Group(); /** posts of the stations: they stay when the layer is off, or the roofs would hang in the air */ private kept = new THREE.Group(); private still: { o: THREE.Object3D; near: boolean }[] = []; private file: RidesFile | null = null; private todo: (() => void)[] = []; private planned = false; private runs: { c: Coaster; k: Course; w: { at: number[]; t: number[] } }[] = []; private rail: Run | null = null; private strings: { o: THREE.Points; upto: number[]; low: boolean }[] = []; private rim: THREE.Points | null = null; private hid: number[] = []; private mid = [0, 0, 0]; private mats: THREE.ShaderMaterial[] | null = null; private shade: THREE.ShaderMaterial | null = null;
  private batch = new Map<string, Batch>(); private M = new THREE.Matrix4(); private N = new THREE.Matrix4(); private C = new THREE.Color(); private X = new THREE.Vector3(); private Y = new THREE.Vector3(); private Z = new THREE.Vector3();
  constructor(private en: Engine, private on: () => boolean, /** the time to show in ms */ private clock: () => number, /** whether the rides are strung with holiday lights */ private festive: () => boolean = () => false) { this.group.visible = this.kept.visible = false; en.scene.add(this.group, this.kept); }
  /** Takes a file in, and says where no tree of the map may stand, as the survey took the tracks for trees, and which house is really a tower. */
  load(f: RidesFile): Circle[] {
    const out: Circle[] = [], X: number[] = [], Z: number[] = [], add = (x: number, z: number, r: number, trees?: 1) => { out.push([x, z, r, trees]); X.push(x); Z.push(z); };
    for (const c of f.coasters) for (let i = 0; i + 2 < c.p.length; i += 9) add(c.p[i] / 10, c.p[i + 1] / 10, 1.8, 1); for (const l of f.slides) for (let i = 2; i + 2 < l.length; i += 6) add(l[i] / 10, l[i + 1] / 10, 0.8, 1); for (const r of f.flat) add(r[1] / 10, r[2] / 10, Math.min(13, r[3] / 10) - 1, r[0] >= 5 ? undefined : 1); // a tower is a house in the tiles
    this.file = f; const lo = [Math.min(...X), Math.min(...Z)], hi = [Math.max(...X), Math.max(...Z)]; this.mid = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) / 2]; return out;
  }
  private add(kit: Kit, cast: boolean, near: boolean, to = this.group) {
    this.mats ??= gear(); this.shade ??= new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'void main(){}', colorWrite: false });
    const mesh = (mat: THREE.Material, idx: number[], order: number, a: Record<string, [number[], number]>) => { if (!idx.length) return; const g = new THREE.BufferGeometry(); for (const [k, [v, n]] of Object.entries(a)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); g.setIndex(idx); g.computeBoundingSphere(); const o = new THREE.Mesh(g, mat); o.renderOrder = order; o.matrixAutoUpdate = false; to.add(o); if (to === this.group) this.still.push({ o, near }); if (cast && order === 7) { o.userData.depth = this.shade; this.en.casters.push(o); this.en.sDirty = true; } };
    mesh(this.mats[0], kit.idx, 7, { position: [kit.pos, 3], normal: [kit.nor, 3], tone: [kit.col, 3] }); mesh(this.mats[1], kit.nidx, 9, { position: [kit.net, 3], weave: [kit.uv, 4] });
  }
  /** What is to be put together, a piece in each frame. */
  private plan(f: RidesFile) {
    const up: Up = (x, z) => Math.max(0, this.en.city.height(x, z)); for (const c of f.coasters) this.todo.push(() => { const k = course(c, up), kit = new Kit(); frame(kit, c, k, up); this.add(kit, true, false); const i = this.runs.length, act = i % ACTS.length; this.runs.push({ c, k, w: table(c, k) }); this.hang(strung(c, k, player(ACTS[act], Math.floor(i / ACTS.length)))); });
    this.todo.push(() => { const kit = new Kit(); f.slides.forEach((l, i) => trough(kit, l, i, up)); for (const r of f.flat) stand(kit, r, up); this.add(kit, true, false); const low: number[] = [], high: number[] = []; f.flat.forEach((r, i) => { (r[0] >= 5 ? high : low).push(...hangs(r, up(r[1] / 10, r[2] / 10), player(ACTS[i % ACTS.length], 1))); }); this.hang(low, true); this.hang(high); if (f.flat.some((r) => r[0] === 1)) { const b: number[] = [], h = player('rainbow', 1); for (const z of [-0.85, 0.85]) { b.push(...string(circle(0, 0, 0, 8).map(([x, , y]): P3 => [x, y, z]), 0.55, h)); for (let i = 0; i < 16; i += 2) b.push(...string([[0, 0, z], [Math.cos((i / 16) * 6.2832) * 8, Math.sin((i / 16) * 6.2832) * 8, z]], 0.8, h)); } this.rim = this.hang(b, false, true); } });
    this.todo.push(() => { const kit = new Kit(); for (const b of f.bars) { const q: [number, number][] = []; for (let i = 1; i + 1 < b.length; i += 2) q.push([b[i] / 10, b[i + 1] / 10]); fence(kit, b[0], q, up); } this.add(kit, false, true); });
    if (f.rail.length > 3) this.todo.push(() => { const q: P3[] = []; f.rail.forEach(([x, z, k], i) => { const [a, b] = f.rail[(i + 1) % f.rail.length], n = k ? 1 : Math.max(1, Math.ceil(Math.hypot(a - x, b - z) / 5)); for (let j = 0; j < n; j++) { const u = x + ((a - x) * j) / n, v = z + ((b - z) * j) / n; q.push([u, up(u, v) + 0.25, v]); this.hid.push(k); } }); this.rail = new Run(q, true); });
  }
  /** Hangs bulbs, x, y, z and number, about a middle of their own. */
  private hang(b: number[], low = false, turns = false) {
    if (!b.length) return null; const { at, upto } = thinned(b), m = turns ? [0, 0, 0] : [at[0], 0, at[2]]; let far = 0; for (let i = 0; i < at.length; i += 4) { for (let j = 0; j < 3; j++) at[i + j] = (at[i + j] - m[j]) * 16; far = Math.max(far, Math.hypot(at[i], at[i + 1], at[i + 2]) / 16); }
    const g = new THREE.BufferGeometry(), a = new THREE.Float32BufferAttribute(at, 4); for (let i = 0; i < a.array.length; i++) a.array[i] /= 32767; /* as bulbMaterial reads them */ g.setAttribute('bulb', a); g.setAttribute('position', a); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), far + 5); const o = new THREE.Points(g, bulbMaterial); o.position.set(m[0], m[1], m[2]); o.renderOrder = 10; o.matrixAutoUpdate = false; o.updateMatrix(); o.visible = false; o.userData.upto = upto; this.group.add(o); o.updateMatrixWorld(true); this.strings.push({ o, upto, low }); return o;
  }
  private shape(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(SHAPES(k), false, this.group, (o) => this.en.casters.push(o)))); return b; }
  private put(k: string, paint: string) { this.shape(k).add(this.M, this.C.set(paint), 0.5, 0); }
  /** Something that stands upright at a place, turned by `a` about its post. */
  private turned(k: string, x: number, y: number, z: number, a: number, scale: number, paint = '#ffffff') { this.M.makeRotationY(-a).scale(this.X.set(scale, scale, scale)).setPosition(x, y, z); this.put(k, paint); }
  /** for the sounds: whether the park runs, the middle of each train, and where people are */ open = false; trains: { x: number; y: number; z: number }[] = []; spots: [number, number][] = [];
  update() {
    this.open = false; this.trains.length = 0; this.movers.clear(); const f = this.file, en = this.en, q = en.rig.pose, seen = !!f && !!en.city.heightData && en.mpp < FAR * en.city.more && Math.hypot(q.x - this.mid[0], q.z - this.mid[1]) < this.mid[2] + 1800 + q.dist * 0.6, show = seen && this.on(); if (seen && f?.roofs && !this.kept.children.length) { const kit = new Kit(); for (const r of f.roofs) shelter(kit, kit, r, (x, z) => Math.max(0, en.city.height(x, z)), true); this.add(kit, true, false, this.kept); } this.kept.visible = seen; if (this.group.visible !== show) { this.group.visible = show; en.sDirty = true; } if (!f || !show) return;
    if (!this.planned) { this.planned = true; this.plan(f); } this.todo.shift()?.(); const near = en.mpp < NEAR * en.city.more; for (const s of this.still) s.o.visible = near || !s.near;
    const glow = this.festive() && U.uLamps.value > 0.02, fine = en.mpp < 0.35 ? 3 : en.mpp < 0.8 ? 2 : en.mpp < 1.6 ? 1 : 0; for (const { o, upto, low } of this.strings) { o.visible = glow; if (!glow) continue; o.geometry.setDrawRange(0, upto[fine]); if (low && near) en.city.strings.push(o); }
    const open = U.uLamps.value < 0.35, t = this.clock() / 1000;
    this.open = open; if (!this.spots.length) { const m = new Map<string, [number, number, number]>(); for (const r of f.flat) { const k = `${Math.floor(r[1] / 1500)},${Math.floor(r[2] / 1500)}`, q = m.get(k) ?? [0, 0, 0]; m.set(k, [q[0] + r[1] / 10, q[1] + r[2] / 10, q[2] + 1]); } this.spots = [...m.values()].map(([x, z, n]) => [x / n, z / n]); }
    this.runs.forEach(({ c, k, w }, r) => {
      const len = k.s[k.s.length - 1], full = w.t[w.t.length - 1], cycle = full + 50, cars = c.ring ? (c.look === 1 ? 6 : 7) : 6, two = c.ring && len > 900 ? 2 : 1;
      for (let m = 0; m < two; m++) { // the second train is half a round behind; at night they rest one after the other
        const u = open ? (((t + r * 37 + (m * cycle) / two) % cycle) + cycle) % cycle : 0, mid = (u < 50 ? k.s[k.rest] : spot(w, u - 50)) - (open ? 0 : m * (cars + 1) * APART);
        for (let i = 0; i < cars; i++) {
          let s = mid + ((cars - 1) / 2 - i) * APART; if (c.ring) s = ((s % len) + len) % len; else s = Math.max(0, Math.min(len, s)); const a = find(k.s, s), v = Math.min(1, (s - k.s[a]) / (k.s[a + 1] - k.s[a] || 1)), p = k.q[a], o = k.q[a + 1], y = k.up[a];
          this.Z.set(p[0] - o[0], p[1] - o[1], p[2] - o[2]).normalize(); this.Y.set(...y); this.X.crossVectors(this.Y, this.Z).normalize(); this.Y.crossVectors(this.Z, this.X); const lift = c.look === 3 ? -0.12 : 0.12; this.M.makeBasis(this.X, this.Y, this.Z).setPosition(p[0] + (o[0] - p[0]) * v + y[0] * lift, p[1] + (o[1] - p[1]) * v + y[1] * lift, p[2] + (o[2] - p[2]) * v + y[2] * lift); if (i === cars >> 1) { this.trains.push({ x: p[0], y: p[1], z: p[2] }); } this.movers.add(r * 100 + m * 10 + i, p[0], p[1] + 0.6, p[2], 3.2, WORDS.coaster);
          this.put(c.look === 3 ? 'hung' : 'car', PAINTS[(r * 2 + m) % PAINTS.length]); if (!i && c.look !== 3) { this.M.multiply(this.N.makeTranslation(0, 0, -CAR / 2)); this.put('nose', PAINTS[(r * 2 + m) % PAINTS.length]); }
        }
      }
    });
    if (this.rail) { const R = this.rail, head = open ? round(t, R.len, 4, 90) : 0, B = 1.55; for (let k = 0; k <= 5; k++) { const s = (((head - k * 3.45 * B) % R.len) + R.len) % R.len, [p, i] = R.at(s); if (this.hid[i] === 1) continue; const [n] = R.at((s + 1) % R.len); this.Z.set(p[0] - n[0], p[1] - n[1], p[2] - n[2]).normalize(); this.X.crossVectors(this.Y.set(0, 1, 0), this.Z).normalize(); this.Y.crossVectors(this.Z, this.X); this.M.makeBasis(this.X, this.Y, this.Z).scale(this.X.set(B, B, B)).setPosition(...p); this.movers.add(9000 + k, p[0], p[1] + 1.5, p[2], 6, WORDS.railway); this.put(k ? 'coach' : 'engine', ['#7a4a42', '#a08a58', '#4f6377'][k % 3]); } }
    if (near) for (const [kind, X, Z, R, H, seed, deg] of f.flat) {
      const x = X / 10, z = Z / 10, y = Math.max(0, en.city.height(x, z)), r = Math.max(2.5, Math.min(13, R / 10)), tt = open ? t + seed : 100;
      if (kind === 1) { const a = turns(tt, 5) * Math.PI * 2, b = (deg * Math.PI) / 180, h = y + r + 1.6; this.M.makeRotationY(-b).multiply(this.N.makeRotationZ(a)).scale(this.X.set(r / 8, r / 8, 1)).setPosition(x, h, z); this.put('wheel', '#ffffff'); if (this.rim) { this.rim.matrix.copy(this.M); this.rim.updateMatrixWorld(true); } for (let i = 0; i < 16; i++) { const g = a + (i / 16) * Math.PI * 2, o = Math.cos(g) * r; this.M.makeRotationY(-b).setPosition(x + Math.cos(b) * o, h + Math.sin(g) * r, z + Math.sin(b) * o); this.movers.add(X * 1e6 + Z * 100 + i, x + Math.cos(b) * o, h + Math.sin(g) * r, z + Math.sin(b) * o, 2.4, WORDS.cabin); this.put('cabin', PAINTS[i % PAINTS.length]); } }
      else if (kind >= 5) { const tall = (kind === 5 ? H / 10 || 40 : 8) - 2.5; this.M.makeTranslation(x, y + 0.6 + drop(tt) * tall, z); this.put(`part${kind}`, '#ffffff'); this.movers.add(X * 1e6 + Z * 100, x, y + 1.5 + drop(tt) * tall, z, 5, WORDS.drop); }
      else this.turned(`part${kind}`, x, y, z, turns(tt, kind === 2 ? 9 : 14) * Math.PI * 2, r / 5);
    }
    for (const b of this.batch.values()) b.flush();
  }
}
const shapes: Record<string, THREE.BufferGeometry> = {}, MAKE: Record<string, () => B> = { car, nose, hung, wheel, cabin, engine, coach };
export const MODELS = [...Object.keys(MAKE), ...[0, 2, 3, 4, 5, 6].map((k) => `part${k}`)], SHAPES = (k: string) => (shapes[k] ??= (MAKE[k]?.() ?? part(+k.slice(4))).build());
