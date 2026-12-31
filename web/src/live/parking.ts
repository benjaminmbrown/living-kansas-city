/**
 * How a made-up car leaves its stall or comes to it: backwards out of it and away along the aisle to a street, or from there and in; some back in and drive straight out. The way is from
 * engine/drives.ts. Only the ways themselves are here, live/parked.ts says whose turn it is.
 */
import { WAY } from '../engine/drives.ts';

/** One stretch without a change of gear: x, z, metres and seconds from its start, and metres a second there, five each. */
export interface Leg { p: number[]; back: boolean; /** metres */ L: number; /** seconds */ T: number }
export interface Trip { legs: Leg[]; /** seconds */ T: number; /** seconds after which one who leaves stands at the mouth of the drive to look for a gap, and after which they are in their lane; not there where the way has no such place */ halt?: number; joins?: number; /** for one who comes: seconds after which it is on the street close to the drive, and after which it is off the street */ turns?: number; off?: number }
const /** metres a second each second */ PULL = 1.5, /** the same to the side, in a bend */ LEAN = 2, ROW = 5, SLOW = 1.5, FAST = 6, /** seconds to change gear */ SHIFT = 1.1, /** metres it is followed at most */ MOST = 330, /** from the aisle to where the curve into the stall is over */ BEND = 4.6, G = 8, /** metres from the middle of the car to the lane while it waits at the street, and along the lane until it is straight */ WAIT = 5.5, INTO = 9;
/** no trip takes longer, in seconds */
export const LONGEST = 120;

const grids = new WeakMap<Float32Array, Map<number, number[]>>();
/** The place on a drive nearest to one in the tile, within `r` metres, from which a street is reached. */
export function nearest(w: Float32Array, x: number, z: number, r: number): number {
  let g = grids.get(w); if (!g) { grids.set(w, (g = new Map())); for (let q = 0; q * WAY < w.length; q++) if (w[q * WAY + 2] !== -2) { const c = Math.floor(w[q * WAY] / G) * 4096 + Math.floor(w[q * WAY + 1] / G), l = g.get(c); if (l) l.push(q); else g.set(c, [q]); } }
  let best = -1; const u = Math.floor(x / G), v = Math.floor(z / G), n = Math.ceil(r / G); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const q of g.get((u + a) * 4096 + v + b) ?? []) { const d = Math.hypot(w[q * WAY] - x, w[q * WAY + 1] - z); if (d < r) { r = d; best = q; } } return best;
}
function leg(at: [number, number][], back: boolean, v: number, stop: [boolean, boolean], /** the lane of the street is reached here: it stops before it */ lane?: [number, number], /** it comes from there */ comes = false): Leg & { halt?: number; joins?: number; turns?: number; off?: number } {
  const p: number[] = []; let L = 0; for (let k = 0; k < at.length; k++) { const [bx, bz] = at[k], [ax, az] = at[Math.max(0, k - 1)], D = Math.hypot(bx - ax, bz - az), n = k ? Math.ceil(D) : 1; if (k && D < 0.02) continue; for (let j = 1; j <= n; j++) { L += k ? D / n : 0; p.push(ax + ((bx - ax) * j) / n, az + ((bz - az) * j) / n, L, 0, v); } }
  // slow in the bends, and no quicker away or to a stand than a calm driver
  const N = p.length / ROW, V = (k: number) => k * ROW + 4, S = (k: number) => p[k * ROW + 2]; for (let k = 2; k + 2 < N; k++) { const i = k * ROW, h = i - 2 * ROW, j = i + 2 * ROW, c = Math.abs(Math.atan2((p[i] - p[h]) * (p[j + 1] - p[i + 1]) - (p[i + 1] - p[h + 1]) * (p[j] - p[i]), (p[i] - p[h]) * (p[j] - p[i]) + (p[i + 1] - p[h + 1]) * (p[j + 1] - p[i + 1]))); if (c > 0.02) p[i + 4] = Math.min(v, Math.max(1.2, Math.sqrt((LEAN * (S(k + 2) - S(k - 2))) / 2 / c))); }
  let h = -1, m = -1; if (lane) { let d = 3; for (let k = 0; k < N; k++) { const e = Math.hypot(p[k * ROW] - lane[0], p[k * ROW + 1] - lane[1]); if (e < d) { d = e; m = k; } } if (comes) { if (S(m) < INTO + 2 || L - S(m) < WAIT + 3) m = -1; } else if (m >= 0 && S(m) > WAIT + 2 && L - S(m) > INTO + 3) { h = m; while (S(m) - S(h) < WAIT) h--; p[V(h)] = 0; } }
  if (stop[0]) p[4] = 0; if (stop[1]) p[V(N - 1)] = 0; for (let k = 1; k < N; k++) p[V(k)] = Math.min(p[V(k)], Math.sqrt(p[V(k - 1)] ** 2 + 2 * PULL * (S(k) - S(k - 1)))); for (let k = N - 2; k >= 0; k--) p[V(k)] = Math.min(p[V(k)], Math.sqrt(p[V(k + 1)] ** 2 + 2 * PULL * (S(k + 1) - S(k))));
  for (let k = 1; k < N; k++) p[k * ROW + 3] = p[k * ROW - ROW + 3] + (2 * (S(k) - S(k - 1))) / Math.max(0.2, p[V(k)] + p[V(k - 1)]); if (comes && m >= 0) { let i = m, j = m; while (S(m) - S(i) < INTO) i--; while (S(j) - S(m) < WAIT + 2) j++; return { p, back, L, T: p[(N - 1) * ROW + 3], turns: p[i * ROW + 3], off: p[j * ROW + 3] }; } if (h < 0) return { p, back, L, T: p[(N - 1) * ROW + 3] }; let j = m; while (S(j) - S(m) < INTO) j++; return { p, back, L, T: p[(N - 1) * ROW + 3], halt: p[h * ROW + 3], joins: p[j * ROW + 3] };
}
/** Corners cut twice over; its ends stay. */
const round = (at: [number, number][]) => { for (let n = 0; n < 2; n++) { const o: [number, number][] = [at[0]]; for (let k = 0; k + 1 < at.length; k++) { const [a, b] = [at[k], at[k + 1]]; o.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]); } o.push(at[at.length - 1]); at = o; } return at; };

/** The way of a car between the stall at x, z, which points to `head` away from its aisle, and a street; null where no drive leads out. `nose`: it stands with its front to the end of the stall. */
export function trip(w: Float32Array, x: number, z: number, head: number, arrives: boolean, nose: boolean): Trip | null {
  const ix = Math.sin(head), iz = -Math.cos(head), q0 = nearest(w, x - ix * 6, z - iz * 6, 7); if (q0 < 0) return null;
  // the way from the aisle outwards
  const mid: [number, number, number, number][] = []; let L = 0; let near = false; for (let q = q0; q >= 0 && L < MOST; ) { const k = q * WAY; if (arrives && w[k + 4] > 0 && !near) { /* one who comes is on this side of the street already and turns right: from the places before the drive, back along the street */ const up: [number, number, number, number][] = []; let far = 0; for (let j = q - 2; j >= 0 && w[(j + 1) * WAY + 4] > 0 && w[j * WAY + 2] === j + 1 && w[j * WAY + 4] > 0 && L + far < MOST; j--) { const i = j * WAY; if (up.length) far += Math.hypot(w[i] - up[up.length - 1][0], w[i + 1] - up[up.length - 1][1]); up.push([w[i], w[i + 1], w[i + 3], w[i + 4]]); } if (far > 20) { mid.push(...up); near = true; break; } } if (arrives && w[k + 4] === 1) break; if (mid.length) L += Math.hypot(w[k] - mid[mid.length - 1][0], w[k + 1] - mid[mid.length - 1][1]); mid.push([w[k], w[k + 1], w[k + 3], w[k + 4]]); q = w[k + 2]; } if (mid.length < 4) return null;
  const deep = Math.min(8.5, Math.max(4.6, (x - mid[0][0]) * ix + (z - mid[0][1]) * iz)), far = mid[Math.min(3, mid.length - 1)], side = (far[0] - mid[0][0]) * -iz + (far[1] - mid[0][1]) * ix > 0 ? 1 : -1, /* along the aisle, outwards */ ax = -iz * side, az = ix * side, way = arrives ? -1 : 1;
  const lane = mid.map(([mx, mz, o], k): [number, number] => { const a = mid[Math.max(0, k - 1)], b = mid[Math.min(mid.length - 1, k + 1)], dx = (b[0] - a[0]) * way, dz = (b[1] - a[1]) * way, n = Math.hypot(dx, dz) || 1; return [mx - (dz / n) * o, mz + (dx / n) * o]; });
  const at = mid.findIndex((m) => m[3] > 0), mouth = at > 0 && (!arrives || near) ? lane[at] : undefined;
  /* where the stall's middle line meets the lane */ const off = mid[0][2], cx = x - ix * deep - az * way * off, cz = z - iz * deep + ax * way * off, from = (s: number): [number, number] => [cx + ax * s, cz + az * s];
  while (lane.length > 1 && (lane[0][0] - cx) * ax + (lane[0][1] - cz) * az < BEND + 1.5) { lane.shift(); if (Math.hypot(lane[0][0] - cx, lane[0][1] - cz) > 25) break; } if (lane.length < 2) return null;
  /** from the middle of the stall into the aisle, to face `s` metres along it */ const bend = (s: number) => { const o: [number, number] = [x - ix * (deep - 3), z - iz * (deep - 3)], e = from(s), out: [number, number][] = [[x, z]]; for (let k = 0; k <= 8; k++) { const t = k / 8, a = (1 - t) * (1 - t), b = 2 * t * (1 - t), c = t * t; out.push([o[0] * a + cx * b + e[0] * c, o[1] * a + cz * b + e[1] * c]); } return out; };
  const out = round([from(BEND), ...lane]), legs = arrives ? (nose ? [leg([...out.reverse(), ...bend(BEND).reverse().slice(1)], false, FAST * 0.8, [false, true], mouth, true)] : [leg([...out.reverse(), from(0), from(-BEND)], false, FAST * 0.8, [false, true], mouth, true), leg(bend(-BEND).reverse(), true, SLOW, [true, true])])
    : nose ? [leg(bend(-BEND), true, SLOW, [true, true]), leg([from(-BEND), from(0), ...out], false, FAST, [true, false], mouth)] : [leg([...bend(BEND), ...out.slice(1)], false, FAST, [true, false], mouth)];
  const T = legs.reduce((s, l) => s + l.T, (legs.length - 1) * SHIFT); const last: { T: number; halt?: number; joins?: number } = legs[legs.length - 1], t0 = T - last.T; return T < LONGEST ? { legs, T, ...(last.halt === undefined ? {} : { halt: t0 + last.halt, joins: t0 + last.joins! }), ...((({ turns, off }: { turns?: number; off?: number }) => (turns === undefined ? {} : { turns, off }))(legs[0])) } : null;
}
const lots = new WeakMap<Float32Array, Map<number, number[]>>();
/** Whether a trip from the stall at x, z would go over another one: `at` has five numbers for each stall, of which x, height, z and the way it points come first (middles() in engine/stalls.ts). */
export function crosses(o: Trip, at: Float32Array, x: number, z: number): boolean {
  let g = lots.get(at); if (!g) { lots.set(at, (g = new Map())); for (let i = 0; i < at.length; i += 5) { const c = Math.floor(at[i] / G) * 4096 + Math.floor(at[i + 2] / G), l = g.get(c); if (l) l.push(i); else g.set(c, [i]); } }
  for (const { p } of o.legs) for (let k = 0; k < p.length; k += ROW) { const u = Math.floor(p[k] / G), v = Math.floor(p[k + 1] / G); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const i of g.get((u + a) * 4096 + v + b) ?? []) { const dx = p[k] - at[i], dz = p[k + 1] - at[i + 2]; if (Math.abs(at[i] - x) + Math.abs(at[i + 2] - z) < 0.5) continue; const s = Math.sin(at[i + 3]), c = -Math.cos(at[i + 3]), along = Math.min(1.5, Math.max(-1.5, dx * s + dz * c)); if (Math.hypot(dx - s * along, dz - c * along) < 1.45) return true; } }
  return false;
}
/** The last row of a stretch whose number `c` is not above v. */
const upto = (p: number[], c: number, v: number) => { let lo = 0, hi = p.length / ROW - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (p[m * ROW + c] <= v) lo = m; else hi = m; } return lo * ROW; };
/** How far along a stretch after t seconds. */
export function gone({ p, L, T }: Leg, t: number): number { if (t <= 0) return 0; if (t >= T) return L; const i = upto(p, 3, t), d = p[i + ROW + 3] - p[i + 3] || 1, u = t - p[i + 3]; return Math.min(p[i + ROW + 2], p[i + 2] + p[i + 4] * u + ((p[i + ROW + 4] - p[i + 4]) * u * u) / d / 2); }
/** A place on it, and straight on before its start and past its end. */
function spot({ p }: Leg, s: number): [number, number] { const i = upto(p, 2, s), j = i + ROW, u = (s - p[i + 2]) / (p[j + 2] - p[i + 2] || 1); return [p[i] + (p[j] - p[i]) * u, p[i + 1] + (p[j + 1] - p[i + 1]) * u]; }
/** Where the car is t seconds after it started, and which way it points (radians, clockwise from north). `long`: metres between its axles. */
export function where(o: Trip, t: number, long = 2.8): [number, number, number] {
  let n = 0; while (n + 1 < o.legs.length && t > o.legs[n].T + SHIFT / 2) t -= o.legs[n++].T + SHIFT; const l = o.legs[n], s = gone(l, t), a = spot(l, s + long / 2), b = spot(l, s - long / 2), g = l.back ? -1 : 1; return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, Math.atan2((a[0] - b[0]) * g, (b[1] - a[1]) * g)];
}
/** Metres a second it drives then. */
export function speed(o: Trip, t: number): number { let n = 0; while (n + 1 < o.legs.length && t > o.legs[n].T + SHIFT / 2) t -= o.legs[n++].T + SHIFT; return (gone(o.legs[n], t + 0.05) - gone(o.legs[n], t - 0.05)) / 0.1; }
