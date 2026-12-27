/**
 * Roundabouts as they are built: an apron of red pavers round the middle for the wheels of long trucks, a planted bed in it, and islands of the same
 * pavers between the ways in and out, with a gap where people cross. Found from the roads of a tile: one-way pieces that go round in a circle.
 * Sizes are taken from aerial pictures of real ones. Metres in the tile's own frame.
 */
import type { Line } from './joins.ts';
import { place } from './joins.ts';

export const PAVERS = 42, BED = 41, WALK = 27; const SERVICE = 29;
const /** ends this near are one */ END = 1.6, /** the longest way round, metres */ AROUND = 215, /** middles smaller than this are all pavers, larger ones are parks */ LEAST = 3, MOST = 26, /** how far an island reaches out */ OUT = 35, /** where people cross it, metres from its near end */ CROSS = [6, 8.5], STEP = 1.5;
export interface Circle { x: number; y: number; z: number; /** the mean radius of the lane's middle */ r: number; half: number; /** its lines, in the order driven */ on: number[]; /** clockwise seen from above, as where people drive on the left */ clock: boolean }
/** Triangles to lay on the road: corners of x, height, z; and plants, rows as gardens() gives them. */
export interface Laid { mat: number; at: [number, number, number][]; tri: number[] }

/** The roads that end on a circle, `d` metres from its middle or so: which, and which end. */
const ends = (l: Line, x: number, z: number, r: number, y: number) => ([1, -1] as const).filter((dir) => { const k = dir > 0 ? 0 : l.x.length - 1; return Math.abs(Math.hypot(l.x[k] - x, l.z[k] - z) - r) <= Math.max(END, r * 0.3) && Math.abs(l.y[k] - y) <= 2; });
/** Whether a line turns by more than 40 degrees, all one way and in small steps, as a piece of a circle does. */
const bent = (l: Line) => { let sum = 0, most = 0; for (let k = 1; k + 1 < l.x.length; k++) { const ax = l.x[k] - l.x[k - 1], az = l.z[k] - l.z[k - 1], bx = l.x[k + 1] - l.x[k], bz = l.z[k + 1] - l.z[k], t = Math.atan2(ax * bz - az * bx, ax * bx + az * bz); sum += t; most = Math.max(most, Math.abs(t)); } return Math.abs(sum) > 0.7 && most < 1.3; };
const length = (l: Line) => l.s[l.s.length - 1];
/** `any` finds those too that the map does not say are driven one way, which a circle that three roads or more run into always is. */
export function circles(lines: Line[], any = false): Circle[] {
  const cell = (x: number, z: number) => Math.floor(x / 8) * 4096 + Math.floor(z / 8), starts = new Map<number, number[]>(), out: Circle[] = [], used = new Set<number>();
  lines.forEach((l, n) => { if (l.mat === SERVICE /* the lane round a bank or a school's door is no roundabout */ || !(l.one || (any && bent(l))) || l.link || length(l) > AROUND) return; const c = cell(l.x[0], l.z[0]), q = starts.get(c); if (q) q.push(n); else starts.set(c, [n]); });
  const after = (l: Line) => { const x = l.x[l.x.length - 1], z = l.z[l.z.length - 1], to: number[] = []; for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (const n of starts.get(cell(x + i * 8, z + k * 8)) ?? []) if (Math.hypot(lines[n].x[0] - x, lines[n].z[0] - z) < END) to.push(n); return to; };
  const round = (on: number[]): Circle | null => {
    const P: number[][] = []; for (const n of on) { const l = lines[n]; for (let k = 0; k + 1 < l.x.length; k++) P.push([l.x[k], l.z[k], l.y[k], l.s[k + 1] - l.s[k]]); } const n = P.length; if (n < 6) return null;
    let x = 0, z = 0, w = 0, area = 0; for (let k = 0; k < n; k++) { const a = P[k], b = P[(k + 1) % n]; x += (a[0] + b[0]) / 2 * a[3]; z += (a[1] + b[1]) / 2 * a[3]; w += a[3]; area += a[0] * b[1] - b[0] * a[1]; } x /= w; z /= w;
    const d = P.map((p) => Math.hypot(p[0] - x, p[1] - z)), r = d.reduce((s, v) => s + v, 0) / n; if (d.some((v) => v < r * 0.72 || v > r * 1.3) || Math.abs(area) / 2 < 0.75 * Math.PI * r * r) return null;
    return { x, z, y: P.reduce((s, p) => s + p[2], 0) / n, r, half: Math.max(...on.map((k) => lines[k].half)), on: [...on], clock: area > 0 };
  };
  const go = (on: number[], far: number): boolean => {
    for (const n of after(lines[on[on.length - 1]])) { if (n === on[0]) { const c = round(on); if (c) { out.push(c); for (const k of on) used.add(k); return true; } continue; } if (on.includes(n) || used.has(n) || on.length > 11 || far + length(lines[n]) > AROUND) continue; on.push(n); if (go(on, far + length(lines[n]))) return true; on.pop(); }
    return false;
  };
  for (const q of starts.values()) for (const n of q) if (!used.has(n) && length(lines[n]) <= AROUND) go([n], length(lines[n]));
  // a street that goes round is a roundabout only where roads meet at it; with one road it is the end of a cul-de-sac
  return out.filter((c) => { if (c.clock && c.on.some((n) => !lines[n].one)) return false; const at: number[] = []; lines.forEach((l, n) => { if (c.on.includes(n)) return; for (const dir of ends(l, c.x, c.z, c.r, c.y)) { const k = dir > 0 ? 0 : l.x.length - 1, a = Math.atan2(l.z[k] - c.z, l.x[k] - c.x); if (!at.some((b) => Math.cos(a - b) > 0.9)) at.push(a); } }); return at.length > 2; });
}
/** Marks the roads of roundabouts as driven one way where the map left that out, in the corners of the ground's strips. */
export function oneWay(a: Uint8Array, lines: Line[]): void {
  for (const c of circles(lines, true)) for (const n of c.on) { const l = lines[n]; if (l.one) continue; for (let v = l.from; v < l.to; v++) a[v * 4 + 3] = (a[v * 4 + 3] & 0xe0) | 16 | (l.half > 4.6 ? 2 : 1); }
}

/** What is laid on the road at one of them, lowest first. */
export function layout(c: Circle, lines: Line[]): { laid: Laid[]; plants: number[] } {
  const laid: Laid[] = [], plants: number[] = [], ring: [number, number, number, number][] = []; // the edge of the lane towards the middle: its way, how far, its height
  for (const n of c.on) { const l = lines[n], N = Math.max(2, Math.ceil(length(l) / STEP)); for (let k = 0; k < N; k++) { const [x, y, z] = place(l, length(l) * k / N), d = Math.hypot(x - c.x, z - c.z); ring.push([(x - c.x) / d, (z - c.z) / d, d - l.half + 0.1, y]); } }
  const inner = c.r - c.half, hoop = (mat: number, a: (d: number) => number, b: (d: number) => number) => { const o: Laid = { mat, at: [], tri: [] }; ring.forEach(([dx, dz, d, y], k) => { for (const q of [a(d), b(d)]) o.at.push([c.x + dx * q, q ? y : c.y, c.z + dz * q]); const v = k * 2, w = ((k + 1) % ring.length) * 2; o.tri.push(v, w, v + 1, v + 1, w, w + 1); }); laid.push(o); };
  if (inner > 0.6 && inner <= MOST) {
    const wide = Math.min(4, inner * 0.28), bed = (inner - wide) * 0.72;
    if (inner < LEAST) hoop(PAVERS, (d) => d, () => 0); else {
      hoop(WALK, (d) => d, (d) => d - wide - 0.35); hoop(PAVERS, (d) => d, (d) => d - wide); hoop(BED, (d) => Math.max(0, (d - wide) * 0.72), () => 0);
      const n = Math.min(60, Math.round(bed * bed * 0.75)), own = Math.abs(Math.sin(c.x * 12.9898 + c.z * 78.233) * 43758.5453) % 1; // spread as the seeds of a sunflower are, larger ones in the middle
      for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, d = (bed - 0.6) * Math.sqrt(t), a = k * 2.39996 + own * 6.28, h = Math.abs(Math.sin((k + 1) * 91.7 + own * 311.7) * 43758.5453) % 1; plants.push(c.x + Math.cos(a) * d, c.z + Math.sin(a) * d, (t < 0.35 ? 0.62 : 0.42) + 0.2 * h, t < 0.3 ? (h < 0.5 ? 0 : 2) : h < 0.35 ? 3 : h < 0.7 ? 4 : 0, (h * 7.3 + own) % 1); }
    }
  }
  // the ways in and out
  const edge = c.r + c.half + 1, arms: { l: Line; at: number; dir: 1 | -1; angle: number; from: number; len: number; in: boolean; both: boolean }[] = [];
  lines.forEach((l, n) => { if (c.on.includes(n) || l.link) return; for (const dir of ends(l, c.x, c.z, c.r, c.y)) {
    const L = length(l), at = dir > 0 ? 0 : L; let from = 0; while (from < L && from < 40) { const [x, , z] = place(l, at + dir * from); if (Math.hypot(x - c.x, z - c.z) > edge) break; from += 0.5; } if (from >= L - 3 || from >= 40) continue;
    const [x, , z] = place(l, at + dir * from); arms.push({ l, at, dir, from, len: L - from, angle: Math.atan2(z - c.z, x - c.x), in: l.one && dir < 0, both: !l.one });
  } });
  const island = (left: (s: number) => [number, number, number], right: (s: number) => [number, number, number] | null, far: number) => {
    const rows: [number, [number, number, number], [number, number, number]][] = []; for (let s = 0; s <= far + 1e-6; s += 0.5) { const a = left(s), b = right(s); if (!b) break; rows.push([s, a, b]); }
    const part = (mat: number, a: number, b: number) => { const o: Laid = { mat, at: [], tri: [] }; for (const [s, p, q] of rows) if (s >= a - 1e-6 && s <= b + 1e-6) { const v = o.at.push(p, q) - 2; if (v) o.tri.push(v - 2, v - 1, v, v - 1, v + 1, v); } if (o.tri.length) laid.push(o); };
    if (rows.length < 5) return; const end = rows[rows.length - 1][0]; if (end < CROSS[1] + 4) part(PAVERS, 0, end); else { part(PAVERS, 0, CROSS[0]); part(WALK, CROSS[0], CROSS[1]); part(PAVERS, CROSS[1], end); }
  };
  for (const a of arms) {
    if (a.both) { const w = Math.min(1.4, a.l.half - 2.6); if (w < 0.5) continue; const far = Math.min(18, a.len - 2), side = (q: number) => (s: number): [number, number, number] => { const [x, y, z, dx, dz] = place(a.l, a.at + a.dir * (a.from + s)), o = q * w * (1 - s / far); return [x - dz * o, y, z + dx * o]; }; if (far > 6) island(side(1), side(-1), far); continue; }
    if (!a.in) continue; // the way out that lies next to it, on the side the traffic comes round to last
    let b: typeof a | null = null, least = 1.9; for (const o of arms) { if (o.both || o.in) continue; const t = ((c.clock ? a.angle - o.angle : o.angle - a.angle) + 4 * Math.PI) % (2 * Math.PI); if (t < least) { least = t; b = o; } } if (!b) continue; const e = b;
    const pair = (s: number) => { const p = place(a.l, a.at + a.dir * (a.from + s)), q = place(e.l, e.at + e.dir * (e.from + s)), one = (u: typeof p, v: typeof p, half: number): [number, number, number] => { const nx = -u[4], nz = u[3], g = Math.sign((v[0] - u[0]) * nx + (v[2] - u[2]) * nz) || 1; return [u[0] + nx * g * (half - 0.1), u[1], u[2] + nz * g * (half - 0.1)]; }; return { p, q, i: one(p, q, a.l.half), o: one(q, p, e.l.half) }; };
    const gap = (s: number) => { const { p, q, i, o } = pair(s), d = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1; return ((o[0] - i[0]) * (q[0] - p[0]) + (o[2] - i[2]) * (q[2] - p[2])) / d; }, far = Math.min(OUT, a.len, e.len);
    if (gap(0) < 1.2 || gap(Math.min(far, 12)) > 16) continue; island((s) => pair(s).i, (s) => (gap(s) > 0.3 ? pair(s).o : null), far);
  }
  return { laid, plants };
}
