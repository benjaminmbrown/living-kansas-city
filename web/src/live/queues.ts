import type { Lanes } from '../engine/roads.ts';
import { lampOn, RAIL, SIGNAL, STOP, type Sign } from './signs.ts';

/**
 * How the simulated traffic waits at red lights, stop signs and closed railroad crossings. On a road without signals a vehicle goes on at the pace of its lane for ever (live/cars.ts). On one that has some, each follows the one ahead, keeps
 * its distance, stops for a light that is not green unless it is too near to, and for a moment at a stop sign. When a light is green is made up, as the lamps are (live/signs.ts). No browser parts in here. x is east, z south, in metres.
 */
export interface Piece { from: number; to: number; mat: number; wide: number; info: number; a: number; b: number }
/** A line to stop at: metres along the road, counted the way one drives on it (so against a road that is drawn the other way they are negative). */
export interface Line { s: number; kind: number; value: number; /** of a stop sign: where it is on the map, and the way one drives there */ at?: { x: number; z: number; ux: number; uz: number }; /** of a railroad crossing: is it closed? One that is open is as if it were not there */ shut?: () => boolean }
/** One on the road as others see them: where, and metres a second each way. */
export interface Mover { x: number; z: number; vx: number; vz: number }

const /** m/s² to get away and to brake with */ AWAY = 2.2, BRAKE = 2.6, /** the hardest one brakes for a yellow light */ HARD = 3.4, /** metres left between two that stand, and seconds between two that drive */ ROOM = 2.4, APART = 1.1, /** seconds in one step, and in one of those that go before the first picture */ STEP = 0.1, FIRST = 0.4, WARM = 100, /** seconds one stands at a stop sign */ DWELL = 1.2, /** and at most, however busy the street ahead is */ PATIENCE = 14, /** metres past the line that count as the crossing, and seconds one looks ahead */ DEEP = 30, AHEAD = 3.8, /** seconds between somebody on foot and a car that goes by before or after them */ MISS = 2.2;
interface Car { /** its nose */ s: number; v: number; long: number; c: number; /** the stop sign it has stood at, and for how long */ ok?: Line; stood?: number }
/** May one who has stood at a stop sign go? Not while the way of somebody who is moving crosses theirs in the next few seconds. */
export function clear(l: Line, others: Iterable<Mover>, /** oneself, if among them */ me?: Mover | null): boolean {
  const a = l.at; if (!a) return true;
  for (const o of others) { if (o === me) continue; const v = Math.hypot(o.vx, o.vz); if (v < 1) continue; const D = a.ux * o.vz - a.uz * o.vx; if (Math.abs(D) < 0.5 * v) continue; const x = o.x - a.x, z = o.z - a.z, on = (x * o.vz - z * o.vx) / D, t = (x * a.uz - z * a.ux) / D; if (on > 0 && on < DEEP && t > -5 / v && t < AHEAD) return false; }
  return true;
}
/** May somebody on foot step off the curb at `a` to go over to `b` (x, z)? Not while a vehicle that moves would be where they are within a second or two of them. */
export function crossable(a: [number, number], b: [number, number], others: Iterable<Mover>, pace = 1.4): boolean {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1) return true; const ux = (b[0] - a[0]) / L, uz = (b[1] - a[1]) / L;
  for (const o of others) { const v = Math.hypot(o.vx, o.vz); if (v < 1) continue; const D = ux * o.vz - uz * o.vx; if (Math.abs(D) < 0.3 * v) continue; const x = o.x - a[0], z = o.z - a[1], on = (x * o.vz - z * o.vx) / D, t = (x * uz - z * ux) / D; if (on > -0.5 && on < L + 0.5 && Math.abs(t - on / pace) < MISS) return false; }
  return true;
}
/** What the lane is fed from: the place of the car of number `c` if none ever waited, at the time of the call, or null for a gap; the numbers fall from the front to the back. */
export interface Feed { place: (c: number) => number | null; number: (s: number) => number; long: (c: number) => number }

/** One lane of a road with signals, over time. */
export class Lane {
  cars: Car[] = []; private t = NaN; private next = 0; private was = NaN;
  /** `a` and `b` are where the lane begins and ends. It is run from a little before a line that lies before its beginning, so that nobody comes out of a crossing while the light is red. */
  constructor(private lines: readonly Line[], a: number, private b: number) { this.a = Math.min(a, ...lines.map((l) => l.s - 45)); }
  private a: number;
  /** Brings it to the time `now`. Seen for the first time, or again after a while, it begins some way back, so that the queues are there. */
  run(now: number, v: number, feed: Feed, gone: number, /** whether the street ahead of a stop sign is free */ free: (l: Line) => boolean = () => true) {
    let past = now - this.t; if (past < -3500) past += 3600; const same = past >= 0 && past < 4 && Math.abs(gone - this.was - v * past) < 20; this.was = gone; this.t = now;
    if (!same) { this.cars = []; const back = WARM * v; for (let c = feed.number(this.b + back); ; c--) { const s = feed.place(c); if (s != null && s - back < this.a) { this.next = c; break; } if (s == null) { if (c < feed.number(this.a + back) - 2) { this.next = c; break; } continue; } if (s - back <= this.b) this.cars.push({ s: s - back, v, long: feed.long(c), c }); } for (let left = WARM; left > 1e-6; left -= FIRST) this.step(now - left + FIRST, FIRST, v, feed, left - FIRST); return; }
    for (let left = past; left > 1e-6; left -= STEP) { const dt = Math.min(STEP, left); this.step(now - left + dt, dt, v, feed, left - dt, free); }
  }
  /** To the time `t`, which is `ago` seconds before the feed's. */
  private step(t: number, dt: number, v0: number, feed: Feed, ago: number, free: (l: Line) => boolean = () => true) {
    let tail = Infinity, fast = 0;
    for (const q of this.cars) {
      const room = (gap: number, dv: number) => { const want = ROOM + Math.max(0, q.v * APART + (q.v * dv) / (2 * Math.sqrt(AWAY * BRAKE))); return (want / Math.max(0.1, gap)) ** 2; }; let r = tail < Infinity ? room(tail - q.s, q.v - fast) : 0;
      for (const l of this.lines) if (l.s > q.s) { if (l.shut && !l.shut()) continue; if (l.kind === STOP) { if (q.ok === l) continue; const gap = l.s - q.s; if (gap < 80) r = Math.max(r, room(gap + 1.6, q.v)); if (gap < 3 && q.v < 0.4 && (q.stood = (q.stood ?? 0) + dt) > DWELL && (q.stood > PATIENCE || free(l))) { q.ok = l; q.stood = 0; } break; } const gap = l.s - q.s; if (gap < 120 && (l.shut || lampOn(l.value, (t + 3600) % 3600) !== 2) && (q.v * q.v) / (2 * HARD) < gap) r = Math.max(r, room(gap + 1.6, q.v)); break; }
      const pull = AWAY * (1 - (q.v / v0) ** 4 - r); q.v = Math.min(v0, Math.max(0, q.v + Math.max(-7, pull) * dt)); q.s = Math.max(q.s, Math.min(q.s + q.v * dt, tail - 1.2)); tail = q.s - q.long; fast = q.v;
    }
    while (this.cars.length && this.cars[0].s - this.cars[0].long > this.b) this.cars.shift();
    for (let n = 0; n < 40; n++) { const s = feed.place(this.next); if (s == null) { if (this.next < feed.number(this.a) - 3) break; this.next--; continue; } if (s - v0 * ago < this.a) break; const long = feed.long(this.next); if (tail > this.a + ROOM) { this.cars.push({ s: this.a, v: Math.min(v0, Math.max(0, (tail - this.a) / 2)), long, c: this.next }); tail = this.a - long; } this.next--; /* one that finds no room stays away */ }
  }
}

const NEAR = 48, /** metres from the edge of the street that is crossed to the line, with the crosswalk between them */ BEFORE = 5.4;
/** The signals and stop signs along a piece of road, one way (`dir` 1) or the other. A signal's pole stands on the far right corner, so its line is before the streets that are crossed there. `others` are the roads around. */
export function linesOn(l: Lanes, w: Piece, dir: 1 | -1, signs: Iterable<Sign>, others: readonly [Lanes, Piece][], cx: number, cz: number): Line[] {
  const out: Line[] = [], P = l.at, half = w.wide / 8;
  for (const g of signs) {
    if (g.kind !== SIGNAL && g.kind !== STOP && g.kind !== RAIL) continue; const X = g.x - cx, Z = g.z - cz, hx = Math.sin(g.head), hz = -Math.cos(g.head); let best: { s: number; off: number; ux: number; uz: number; x: number; z: number } | null = null;
    for (let k = w.from; k + 1 < w.to; k++) {
      const i = k * 4, dx = P[i + 4] - P[i], dz = P[i + 6] - P[i + 2], L = Math.hypot(dx, dz); if (L < 0.05) continue; const ux = (dx / L) * dir, uz = (dz / L) * dir; if (ux * hx + uz * hz < 0.86) continue;
      const on = ((X - P[i]) * dx + (Z - P[i + 2]) * dz) / L, lo = k === w.from ? -NEAR : -1, hi = k + 2 === w.to ? L + NEAR : L + 1; if (on < lo || on > hi) continue;
      const x = P[i] + (dx / L) * on, z = P[i + 2] + (dz / L) * on, off = (Z - z) * ux - (X - x) * uz; if (off < half - 2 || off > half + 7 || (best && best.off < off)) continue; best = { s: dir * (P[i + 3] + ((P[i + 7] - P[i + 3]) * on) / L), off, ux, uz, x, z };
    }
    if (!best) continue; const a = dir > 0 ? w.a : -w.b, b = dir > 0 ? w.b : -w.a; if (g.kind === RAIL) { if (best.s > a + 1 && best.s < b + 2) out.push({ s: Math.min(b, best.s) - 1.8, kind: RAIL, value: 0, shut: g.shut }); continue; } if (g.kind === STOP) { if (best.s > a + 6 && best.s < b + 2) out.push({ s: Math.min(b, best.s), kind: STOP, value: 0, at: { x: best.x + cx, z: best.z + cz, ux: best.ux, uz: best.uz } }); continue; }
    // the streets crossed before the pole: the nearest one, and those within a carriageway of it
    const hits: [number, number][] = []; for (const [m, o] of others) {
      if (o === w) continue; const r = o.wide / 8; for (let k = o.from; k + 1 < o.to; k++) {
        const i = k * 4, ax = m.at[i] - best.x, az = m.at[i + 2] - best.z, dx = m.at[i + 4] - m.at[i], dz = m.at[i + 6] - m.at[i + 2], L = Math.hypot(dx, dz) || 1, D = best.ux * dz - best.uz * dx, sin = Math.abs(D) / L; if (sin < 0.55) continue;
        const back = (ax * dz - az * dx) / D, along = (ax * best.uz - az * best.ux) / D; if (back > 4 || back < -NEAR || along * L < -half - 6 || (along - 1) * L > half + 6) continue; hits.push([back - r / sin, back]);
      }
    }
    hits.sort((p, q) => q[1] - p[1]); let edge = hits.length ? hits[0][0] : -18, last = hits.length ? hits[0][1] : 0; for (const [e, c] of hits) { if (last - c > 26) break; last = c; edge = Math.min(edge, e); }
    const s = best.s + edge - BEFORE; if (best.s > a - 1 && s < b + 0.5) out.push({ s, kind: SIGNAL, value: g.value });
  }
  return out.sort((p, q) => p.s - q.s).filter((q, k, l) => !k || q.s - l[k - 1].s > 6 || q.kind !== l[k - 1].kind);
}
