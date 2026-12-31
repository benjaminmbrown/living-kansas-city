/**
 * The ways out of car parks: from every place on the aisles and service roads of a tile along the shortest way to a street, and a little along that street. For the made-up cars that pull in and
 * out of the stalls (live/parking.ts); nobody is told to drive that way. Metres in the tile's own frame.
 */
import type { Line } from './joins.ts';
import { place } from './joins.ts';

const SERVICE = 29, HIGHWAY = 32, /** metres from one place to the next: on drives, on streets */ STEP = 3, FAR = 6, /** drives this near one another meet */ MEET = 2.6, /** nothing at another height does */ LEVEL = 1.5, /** half a tile */ HALF = 500, /** what leaving over the edge of the tile costs against reaching a street, metres */ EDGE = 120;
/** numbers for each place: x, z, the number of the next place (-1 at the end, -2 where no street is reached), metres to the right of the middle to drive, and what it is: 0 on a drive, 1 on a street whose way back may not be driven, 2 on any other street */
export const WAY = 5;

export function waysOut(lines: Line[]): Float32Array {
  const X: number[] = [], Y: number[] = [], Z: number[] = [], next: number[] = [], off: number[] = [], one: number[] = [], to: number[][] = [], put = (x: number, y: number, z: number, o: number, w: number) => { X.push(x); Y.push(y); Z.push(z); next.push(-2); off.push(o); one.push(w); return X.length - 1; };
  const end = (l: Line) => l.s[l.s.length - 1], G = 3, grid = new Map<number, number[]>(), cell = (x: number, z: number) => Math.floor(x / G) * 4096 + Math.floor(z / G);
  for (const l of lines) if (l.mat === SERVICE) { const n = Math.max(1, Math.ceil(end(l) / STEP)); for (let k = 0; k <= n; k++) { const [x, y, z] = place(l, (end(l) * k) / n), q = put(x, y, z, Math.min(0.9, l.half * 0.4), 0); to.push([]); if (k) { to[q].push(q - 1); to[q - 1].push(q); } } }
  const drives = X.length; if (!drives) return new Float32Array(0);
  for (let q = 0; q < drives; q++) { const x = Math.floor(X[q] / G), z = Math.floor(Z[q] / G); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const o of grid.get((x + u) * 4096 + z + v) ?? []) if (Math.hypot(X[o] - X[q], Z[o] - Z[q]) < MEET && Math.abs(Y[o] - Y[q]) < LEVEL && !to[q].includes(o)) { to[q].push(o); to[o].push(q); } const c = cell(X[q], Z[q]), l = grid.get(c); if (l) l.push(q); else grid.set(c, [q]); }
  // where a drive runs into a street: the nearest street to each place that has one
  const best = new Map<number, { d: number; l: Line; s: number }>(); for (const l of lines) if (l.mat > SERVICE && l.mat < HIGHWAY && !l.link) for (let k = 0; k + 1 < l.x.length; k++) {
    const dx = l.x[k + 1] - l.x[k], dz = l.z[k + 1] - l.z[k], L = Math.hypot(dx, dz), r = l.half + 1.5, seen = new Set<number>(); for (let s = 0; s <= L; s += G) { const cx = Math.floor((l.x[k] + (dx * s) / L) / G), cz = Math.floor((l.z[k] + (dz * s) / L) / G), n = Math.ceil(r / G); for (let u = -n; u <= n; u++) for (let v = -n; v <= n; v++) for (const q of grid.get((cx + u) * 4096 + cz + v) ?? []) seen.add(q); }
    for (const q of seen) { const t = Math.min(1, Math.max(0, ((X[q] - l.x[k]) * dx + (Z[q] - l.z[k]) * dz) / (L * L))), d = Math.hypot(X[q] - l.x[k] - dx * t, Z[q] - l.z[k] - dz * t); if (d < r && Math.abs(l.y[k] + (l.y[k + 1] - l.y[k]) * t - Y[q]) < LEVEL && d < (best.get(q)?.d ?? 1e9)) best.set(q, { d, l, s: l.s[k] + L * t }); }
  }
  const far = new Float32Array(drives).fill(Infinity), line: number[] = [], streets = new Map<Line, [number, number]>();
  /** The places along a street, first one way, then the other. */
  const street = (l: Line) => { let v = streets.get(l); if (v) return v; const n = Math.max(1, Math.ceil(end(l) / FAR)), w = l.one ? l.half * 0.4 : l.half * 0.5, a = X.length; for (let k = 0; k <= n; k++) { const [x, y, z] = place(l, (end(l) * k) / n); next[put(x, y, z, w, l.one ? 1 : 2)] = k < n ? a + k + 1 : -1; } const b = X.length; if (!l.one) for (let k = 0; k <= n; k++) { const [x, y, z] = place(l, end(l) * (1 - k / n)); next[put(x, y, z, w, 2)] = k < n ? b + k + 1 : -1; } streets.set(l, (v = [a, b])); return v; };
  for (const [q, { l, s }] of best) { // turn right, or the way it is driven
    const [cx, , cz, ux, uz] = place(l, s); let dx = cx - X[q], dz = cz - Z[q]; if (Math.hypot(dx, dz) < 1.5) { const o = to[q].find((k) => !best.has(k)) ?? to[q][0]; dx = X[q] - X[o]; dz = Z[q] - Z[o]; }
    const ahead = l.one || -dz * ux + dx * uz > 0, n = Math.max(1, Math.ceil(end(l) / FAR)), [a, b] = street(l), k = ((ahead ? s : end(l) - s) / end(l)) * n; far[q] = 0; next[q] = (ahead ? a : b) + Math.min(n, Math.ceil(k + 0.6)); line.push(q);
  }
  for (let q = 0; q < drives; q++) if (far[q] && Math.max(Math.abs(X[q]), Math.abs(Z[q])) > HALF + 2) { far[q] = EDGE; next[q] = -1; line.push(q); }
  for (let h = 0; h < line.length; h++) { const q = line[h]; for (const o of to[q]) { const d = far[q] + Math.hypot(X[o] - X[q], Z[o] - Z[q]); if (d < far[o] - 0.01) { far[o] = d; next[o] = q; line.push(o); } } }
  const out = new Float32Array(X.length * WAY); for (let q = 0; q < X.length; q++) out.set([X[q], Z[q], next[q], off[q], one[q]], q * WAY); return out;
}
