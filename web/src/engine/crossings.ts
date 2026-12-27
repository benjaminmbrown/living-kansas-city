/**
 * Crossings for people on foot, painted where the map says they are (tools/bake/crossings.py): bars, two lines or both, only on the road itself, and at each kerb a ramp
 * with a pad of raised dots. A crossing without paint has the ramps alone. Metres in the tile's own frame.
 */
import { place, type Line } from './joins.ts';
import { PLAIN } from './sidewalks.ts';

/** The width, in 1/4 m, that marks paint across a road: one less than that of a crossing's shape. The ground's shader knows it. */
export const PAINTED = 254;
/** In the low bits of a sidewalk's lamps: the pad at a kerb. */
export const PAD = 9;
const WALK = 27, STREET = 30, HIGHWAY = 32, STEP = 0.25, HALF = 500, CELL = 8000, /** a strip between two roads narrower than this is crossed in one go */ ISLE = 4.5, G = 24, WIDE = { paint: 1.5, ramp: 0.75 };
type P3 = [number, number, number];
export interface Laid { mat: number; wide: number; info: number; /** the four corners: left and right at the start, then at the end */ at: [P3, P3, P3, P3]; /** metres along the crossing at its start and its end */ s: [number, number] }

/** The rows of a square's file that touch a tile, in its own metres: both ends and the paint. */
export function crossingsIn(rows: number[], tx: number, ty: number): number[][] {
  const out: number[][] = [], ox = Math.floor((tx * 1000) / CELL) * CELL - tx * 1000 - 500, on = Math.floor((ty * 1000) / CELL) * CELL - ty * 1000 - 500;
  for (let k = 0; k + 4 < rows.length; k += 5) { const r = [rows[k] / 10 + ox, -(rows[k + 1] / 10 + on), rows[k + 2] / 10 + ox, -(rows[k + 3] / 10 + on), rows[k + 4]]; if (Math.min(Math.abs(r[0]), Math.abs(r[2])) < HALF + 40 && Math.min(Math.abs(r[1]), Math.abs(r[3])) < HALF + 40) out.push(r); }
  return out;
}

export function crossings(rows: number[][], lines: Line[]): Laid[] {
  const near = new Map<number, [number, number][]>(), key = (x: number, z: number) => Math.floor(x / G) * 4096 + Math.floor(z / G), out: Laid[] = [];
  lines.forEach((l, n) => { if (l.mat < STREET || l.mat > HIGHWAY) return; for (let k = 0; k + 1 < l.x.length; k++) for (let u = Math.floor((Math.min(l.x[k], l.x[k + 1]) - l.half) / G); u <= Math.floor((Math.max(l.x[k], l.x[k + 1]) + l.half) / G); u++) for (let v = Math.floor((Math.min(l.z[k], l.z[k + 1]) - l.half) / G); v <= Math.floor((Math.max(l.z[k], l.z[k + 1]) + l.half) / G); v++) { const c = u * 4096 + v, q = near.get(c); if (q) q.push([n, k]); else near.set(c, [[n, k]]); } });
  /** The road a spot lies on, and how high it is there. */
  const road = (x: number, z: number): { l: Line; y: number } | null => { let best: { l: Line; y: number } | null = null; for (const [n, k] of near.get(key(x, z)) ?? []) { const l = lines[n], dx = l.x[k + 1] - l.x[k], dz = l.z[k + 1] - l.z[k], L = Math.hypot(dx, dz) || 1, t = Math.min(1, Math.max(0, ((x - l.x[k]) * dx + (z - l.z[k]) * dz) / (L * L))); if (Math.hypot(x - l.x[k] - dx * t, z - l.z[k] - dz * t) < l.half && (!best || l.mat > best.l.mat)) best = { l, y: place(l, l.s[k] + t * L)[1] }; } return best; };
  for (const [x0, z0, x1, z1, paint] of rows) {
    const L = Math.hypot(x1 - x0, z1 - z0); if (L < 2) continue; const ux = (x1 - x0) / L, uz = (z1 - z0) / L, N = Math.round(L / STEP), at = (s: number): [number, number] => [x0 + ux * s, z0 + uz * s];
    const band = (from: number, to: number, y: [number, number], half: number, mat: number, wide: number, info: number) => { const c = (s: number, h: number, q: number): P3 => { const [x, z] = at(s); return [x + uz * half * q, h, z - ux * half * q]; }; out.push({ mat, wide, info, at: [c(from, y[0], 1), c(from, y[0], -1), c(to, y[1], 1), c(to, y[1], -1)], s: [from, to] }); };
    const on = Array.from({ length: N + 1 }, (_, k) => road(...at((k / N) * L)));
    for (let k = 1, last = -1; k <= N; k++) if (on[k]) { if (last >= 0 && k - last > 1 && (k - last) * STEP < ISLE) on.fill(on[last], last + 1, k); last = k; } else if (on[k - 1]) last = k - 1; // too narrow to stand on
    for (let k = 0; k <= N; ) {
      if (!on[k]) { k++; continue; } let e = k; while (e < N && on[e + 1]) e++; /* the kerb itself, between the last spot on the road and the next */ const kerb = (i: number, d: 1 | -1) => { let p = (i / N) * L, q = ((i + d) / N) * L; if (i + d < 0 || i + d > N) return p; for (let n = 0; n < 5; n++) { const m = (p + q) / 2; if (road(...at(m))) p = m; else q = m; } return p; }, a = kerb(k, -1), b = kerb(e, 1), main = on.slice(k, e + 1).reduce((p, q) => (q!.l.mat > p!.l.mat ? q : p))!, lamps = main.l.lamps; if (b - a < 2.5) { k = e + 1; continue; }
      // a square's border may run through it: each tile paints its own part, and the bars go on from the one to the other
      const inside = (s: number) => { const [x, z] = at(s); return Math.abs(x) <= HALF && Math.abs(z) <= HALF; };
      if (paint) { let lo = k; while (lo <= e && !inside((lo / N) * L)) lo++; let hi = e; while (hi >= lo && !inside((hi / N) * L)) hi--; if (hi > lo) band(lo === k ? a + 0.3 : (lo / N) * L, hi === e ? b - 0.3 : (hi / N) * L, [on[lo]!.y, on[hi]!.y], WIDE.paint, STREET, PAINTED, lamps | paint); }
      // the ramps, where there is ground beyond the kerb and not another road
      for (const [edge, dir, end, y] of [[a, -1, 0, on[k]!.y], [b, 1, L, on[e]!.y]] as const) { if (!inside(edge)) continue; const free = [0.6, 1.2].every((d) => !road(...at(edge + dir * d))); if (!free) continue; const reach = Math.min(2.6, Math.max(1.4, Math.abs(end - edge))), put = (from: number, to: number, info: number) => band(Math.min(edge + dir * from, edge + dir * to), Math.max(edge + dir * from, edge + dir * to), [y, y], WIDE.ramp, WALK, 6, lamps | info); put(-0.05, reach, PLAIN); put(0.2, 0.8, PAD); }
      k = e + 1;
    }
  }
  return out;
}
