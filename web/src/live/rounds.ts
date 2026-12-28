import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { CITY } from '../../../shared/city.ts';
import { h21 } from './cars.ts';
import { Batch, MODELS } from './models.ts';
import { Seen, WORDS } from './movers.ts';

/**
 * Made-up garbage trucks on real streets (city.json "waste", made by tools/bake/rounds.py). Each goes along a few streets once each way, stops at the houses on its right and tips the cart that stands
 * at the curb. Which streets are served, when and by whom is not known, so the layer says that it is simulated. Everything goes by the clock, so everyone sees the same.
 */
/** [x and z of the start, how the way goes on from there, metres from one stop to the next], all in tenths of a metre */
export type RoundRow = [number, number, number[], number[]];
export interface Round { x: Float32Array; z: Float32Array; /** metres along the way at each point */ s: Float32Array; long: number; /** metres along the way of each stop, and the second it gets there */ stop: Float32Array; when: Float32Array; /** seconds of all */ all: number; box: [number, number, number, number] }
/** Seconds at a cart; how hard it speeds up and brakes; how fast it goes between two houses, and where there are none for a while. */
export const DWELL = 8.5; const GAIN = 1.1, SLOW = 5, FAST = 9;
/** Seconds for d metres from standing to standing, and how far it is after t of them. */
export function hop(d: number): number { const v = Math.min(d > 70 ? FAST : SLOW, Math.sqrt(d * GAIN)); return d / v + v / GAIN; }
export function gone(d: number, t: number): number { const v = Math.min(d > 70 ? FAST : SLOW, Math.sqrt(d * GAIN)), a = v / GAIN, T = d / v + a; if (t <= 0) return 0; if (t >= T) return d; return t < a ? (GAIN * t * t) / 2 : t > T - a ? d - (GAIN * (T - t) ** 2) / 2 : v * (t - a / 2); }

export function read([x0, z0, d, stops]: RoundRow): Round {
  const n = d.length / 2 + 1, x = new Float32Array(n), z = new Float32Array(n), s = new Float32Array(n); let a = x0, b = z0; x[0] = a / 10; z[0] = b / 10;
  for (let i = 1; i < n; i++) { a += d[i * 2 - 2]; b += d[i * 2 - 1]; x[i] = a / 10; z[i] = b / 10; s[i] = s[i - 1] + Math.hypot(x[i] - x[i - 1], z[i] - z[i - 1]); }
  const long = s[n - 1], stop = new Float32Array(stops.length), when = new Float32Array(stops.length); let at = 0, t = 0; stops.forEach((q, i) => { at += q; stop[i] = Math.min(long, at / 10); if (i) t += DWELL + hop(stop[i] - stop[i - 1]); when[i] = t; });
  let box: Round['box'] = [1e9, 1e9, -1e9, -1e9]; for (let i = 0; i < n; i++) box = [Math.min(box[0], x[i]), Math.min(box[1], z[i]), Math.max(box[2], x[i]), Math.max(box[3], z[i])];
  return { x, z, s, long, stop, when, all: t + DWELL + hop(long - stop[stop.length - 1] + stop[0]), box };
}
/** Where a truck is at a time: metres along its way, the stop it is at or came from, and the seconds since it got there. */
export function drive(r: Round, t: number): [number, number, number] {
  const u = ((t % r.all) + r.all) % r.all; let lo = 0, hi = r.when.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (r.when[m] <= u) lo = m; else hi = m - 1; }
  const w = u - r.when[lo], d = lo + 1 < r.stop.length ? r.stop[lo + 1] - r.stop[lo] : r.long - r.stop[lo] + r.stop[0]; return [(r.stop[lo] + gone(d, w - DWELL)) % r.long, lo, w];
}
/** The place so many metres along the way, which has no end. */
export function spot(r: Round, m: number, out: [number, number] = [0, 0]): [number, number] {
  const s = ((m % r.long) + r.long) % r.long; let lo = 0, hi = r.s.length - 1; while (hi - lo > 1) { const k = (lo + hi) >> 1; if (r.s[k] <= s) lo = k; else hi = k; }
  const u = (s - r.s[lo]) / (r.s[hi] - r.s[lo] || 1); out[0] = r.x[lo] + (r.x[hi] - r.x[lo]) * u; out[1] = r.z[lo] + (r.z[hi] - r.z[lo]) * u; return out;
}
const ease = (a: number, b: number, v: number) => { const k = Math.min(1, Math.max(0, (v - a) / (b - a))); return k * k * (3 - 2 * k); };
/** While it stands: how far the arm is out, and how far the cart is up and tipped, both 0 to 1. */
export function tip(w: number): [number, number] { return [ease(0.3, 1.6, w) - ease(6.8, 8.1, w), ease(1.7, 3.6, w) - ease(4.9, 6.7, w)]; }
/** They work by day, on any day, so that there is always something to see (assumed, no city's timetable). */
const HOUR = new Intl.DateTimeFormat('en-US', { timeZone: CITY.tz, hour: 'numeric', hourCycle: 'h23' });
export function atWork(ms: number): boolean { const h = Number(HOUR.format(ms)); return h >= 6 && h < 20; }

/** metres per pixel beyond which a truck, and a cart, are too small to draw; metres to the right of the truck's middle where a cart stands */
const FAR = 1.8, SMALL = 0.35, CURB = 3.1;
const PAINT = ['#e0dfd9', '#4d6b52', '#e0dfd9', '#4a5f78', '#8c6a3a'], BIN = ['#2f3a33', '#2f3a33', '#33373c', '#3a4657'];
export class Rounds {
  movers = new Seen('waste');
  group = new THREE.Group(); /** how many are drawn */ count = 0; private cells: { size: number; all: Set<string> } | null = null; private asked = false; private got = new Map<string, Round[]>(); private batch = new Map<string, Batch>(); private hour = -1; private work = false;
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private C = new THREE.Color(); private A: [number, number] = [0, 0]; private B: [number, number] = [0, 0];
  constructor(private en: Engine, private folder: string, private on: () => boolean, /** the time to show in ms */ private clock: () => number, /** told the day of the map */ private told: (asOf: string) => void) { this.group.visible = false; en.scene.add(this.group); }
  private async json(f: string) { const r = await fetch(`${this.folder}/${f}.json`, { priority: 'low' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }
  private b(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); return b; }
  private put(k: string, x: number, y: number, z: number, pitch: number, head: number, roll: number, tint: string, own: number, wide = 1) { this.Q.setFromEuler(this.E.set(pitch, -head, roll)); this.M.compose(this.V.set(x, y, z), this.Q, this.S.set(wide, 1, 1)); this.b(k).add(this.M, this.C.set(tint), own, 0); }
  /** The rounds of the squares near a place, asking for those that are not here yet. */
  private near(x: number, z: number, reach: number): Round[] {
    if (!this.asked) { this.asked = true; void this.json('index').then((d) => { this.cells = { size: d.cell, all: new Set(d.cells) }; this.told(d.asOf); }).catch(() => {}); } const c = this.cells, out: Round[] = []; if (!c) return out; const far = reach + 1500;
    for (let i = Math.floor((x - far) / c.size); i <= Math.floor((x + far) / c.size); i++) for (let j = Math.floor((z - far) / c.size); j <= Math.floor((z + far) / c.size); j++) {
      const k = `${i}_${j}`, l = this.got.get(k); if (l) out.push(...l); else if (c.all.has(k)) { this.got.set(k, []); void this.json(k).then((d: RoundRow[]) => this.got.set(k, d.map(read))).catch(() => {}); }
    } return out;
  }
  update() {
    const en = this.en, p = en.rig.pose, more = en.city.more, ms = this.clock(), h = Math.floor(ms / 60000); if (h !== this.hour) { this.hour = h; this.work = atWork(ms); }
    const show = this.on() && this.work && !!en.city.heightData && en.mpp < FAR * more; this.group.visible = show; this.count = 0; this.movers.clear(); if (!show) { for (const b of this.batch.values()) b.flush(); return; }
    const t = ms / 1000, reach = Math.min(4000 * more, p.dist * 1.6 + 300), carts = en.mpp < SMALL * more ? Math.min(450 * more, p.dist * 1.5 + 120) : 0, c = en.city, dark = U.uLamps.value > 0.1, A = this.A, B = this.B;
    for (const r of this.near(p.x, p.z, reach)) {
      if (r.box[0] > p.x + reach || r.box[2] < p.x - reach || r.box[1] > p.z + reach || r.box[3] < p.z - reach) continue; const own = h21(r.x[0], r.z[0]), [m, j, w] = drive(r, t + own * r.all), [out, up] = tip(w);
      spot(r, m + 2.6, A); spot(r, m - 2.6, B); const x = (A[0] + B[0]) / 2, z = (A[1] + B[1]) / 2, ya = c.height(A[0], A[1]), yb = c.height(B[0], B[1]), y = (ya + yb) / 2 + 0.04, head = Math.atan2(A[0] - B[0], B[1] - A[1]), sin = Math.sin(head), cos = Math.cos(head), paint = PAINT[Math.floor(own * PAINT.length)];
      if (Math.abs(x - p.x) < reach && Math.abs(z - p.z) < reach) { this.put(dark ? 'garbage' : 'rubbish', x, y, z, Math.atan2(ya - yb, 5.2), head, 0, paint, own); this.movers.add(own, x, y + 1.5, z, 9, WORDS.garbage); this.count++; }
      if (!carts) continue; const wide = CURB - 1.15;
      if (out > 0 && Math.abs(x - p.x) < carts && Math.abs(z - p.z) < carts) this.put('cartarm', x + cos * 1.1, y + 0.75 + up * 1.35, z + sin * 1.1, 0, head, 0, '#ffffff', own, (0.12 + (1 - up * 0.62) * (wide - 0.3)) * out);
      for (let i = 0; i < r.stop.length; i++) {
        spot(r, r.stop[i], A); if (Math.abs(A[0] - p.x) > carts || Math.abs(A[1] - p.z) > carts) continue; spot(r, r.stop[i] + 1.5, B); const a = Math.atan2(B[0] - A[0], A[1] - B[1]), s = Math.sin(a), n = Math.cos(a), k = i === j ? up : 0, o = h21(i, r.x[0]), side = CURB - k * 1.35, gx = A[0] + n * side, gz = A[1] + s * side;
        this.put('cart', gx, c.height(A[0] + n * CURB, A[1] + s * CURB) + 0.04 + k * 2.1, gz, 0, a, k * 2.2, BIN[Math.floor(o * BIN.length)], o); if (o > 0.55) { const fx = A[0] + n * CURB + s * 1.15, fz = A[1] + s * CURB - n * 1.15; this.put('cart', fx, c.height(fx, fz) + 0.04, fz, 0, a + (o - 0.75) * 0.5, 0, '#2f5274', o); }
      }
    }
    for (const b of this.batch.values()) b.flush();
  }
}
