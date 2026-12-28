/**
 * Where streets meet. A tile holds each road as a strip of its own, one laid over the other, so that lines run on through a crossing and the corners are square.
 * This finds the places where strips cross or end on one another and lays one shape over each: road without paint, its corners rounded, and under the
 * roads the same for the sidewalks. Nothing in the tile is moved, so whatever else reads the strips finds them as they were. Metres in the tile's own frame.
 */
import { circles, layout } from './circles.ts';
import { crossings } from './crossings.ts';
import { waysOut } from './drives.ts';
import { PLAIN, sidewalks } from './sidewalks.ts';
import { LOT, masts, middles, STALLS, stalls } from './stalls.ts';
import { stripsOf, type Strip } from './roads.ts';

const SIDEWALK = 27, SERVICE = 29, STREET = 30, HIGHWAY = 32, LINK = 32;
/** The width, in 1/4 m, that marks a corner as part of such a shape; no road is this wide. The ground's shader knows it. */
export const JOIN = 255;
const /** a strip that ends this near another's middle ends on it */ TOUCH = 1.6, /** nodes this near are one */ SAME = 3, /** the halves of a divided road lie nearer than this */ ISLAND = 45, /** the line along the edge of a through road lies within this of it */ PAINT = 1, /** what crosses at another height does not meet */ LEVEL = 1.5, /** half a road, so half a tile, in metres */ HALF = 500, /** how far a road is taken to go straight on past the edge of its tile */ BEYOND = 30, /** curves round a corner: homes, through streets */ ROUND = [5, 8.5];

export interface Line { /** its corners in the ground's strips */ from: number; to: number; x: number[]; y: number[]; z: number[]; /** metres from its start */ s: number[]; half: number; /** half the width with its sidewalks, or nothing */ walk: number; mat: number; link: boolean; /** driven one way only, as each half of a divided road */ one: boolean; /** the kind of its lamps, as in the tile */ lamps: number }
/** One road leading away from a crossing: which line, from where on it and which way. */
interface Arm { l: number; at: number; dir: 1 | -1; angle: number; /** as far as the shape may reach along it */ cap: number }
export interface Join { x: number; z: number; arms: Arm[]; /** the next crossing on each arm, where one is near: its number and how far */ next?: (readonly [number, number] | null)[] }

export const place = (l: Line, s: number): [number, number, number, number, number] => { let k = 0; const n = l.s.length - 1; while (k < n - 1 && l.s[k + 1] < s) k++; const L = l.s[k + 1] - l.s[k] || 1, t = Math.min(1, Math.max(0, (s - l.s[k]) / L)), dx = l.x[k + 1] - l.x[k], dz = l.z[k + 1] - l.z[k], q = Math.hypot(dx, dz) || 1; return [l.x[k] + dx * t, l.y[k] + (l.y[k + 1] - l.y[k]) * t, l.z[k] + dz * t, dx / q, dz / q]; };

/** The roads of a tile as lines with a width, or its `drives`: service roads and the ways into car parks. */
export function linesOf(p: Int16Array, a: Uint8Array, drives = false): Line[] {
  const all = stripsOf(p, a, drives), out: Line[] = [], walks = new Map<string, Strip[]>(), cell = (x: number, z: number) => `${Math.round(x / 64)},${Math.round(z / 64)}`;
  for (const w of all) if (w.mat === SIDEWALK) { const k = cell(w.x0, w.z0), l = walks.get(k); if (l) l.push(w); else walks.set(k, [w]); }
  for (const r of all) {
    if (drives ? r.mat !== SERVICE : r.mat < STREET || r.mat > HIGHWAY) continue; const l: Line = { from: r.from, to: r.to, x: [], y: [], z: [], s: [], half: r.wide / 8, walk: 0, mat: r.mat, link: (a[r.from * 4 + 3] & LINK) > 0, one: (a[r.from * 4 + 3] & 16) > 0, lamps: a[r.from * 4 + 3] & 192 };
    for (let v = r.from; v < r.to; v += 2) {
      const x = (p[v * 4] + p[v * 4 + 4]) / 32, y = (p[v * 4 + 1] + p[v * 4 + 5]) / 32, z = (p[v * 4 + 2] + p[v * 4 + 6]) / 32, n = l.x.length, d = n ? Math.hypot(x - l.x[n - 1], z - l.z[n - 1]) : 0; if (n && d < 0.05) continue;
      l.x.push(x); l.y.push(y); l.z.push(z); l.s.push(n ? l.s[n - 1] + d : 0);
    }
    if (l.x.length < 2) continue; const n = l.x.length - 1, edge = (k: number) => Math.max(Math.abs(l.x[k]), Math.abs(l.z[k])) > HALF - 0.5, [, , , ax, az] = place(l, 0), [, , , bx, bz] = place(l, l.s[n]);
    if (edge(n)) { l.x.push(l.x[n] + bx * BEYOND); l.y.push(l.y[n]); l.z.push(l.z[n] + bz * BEYOND); l.s.push(l.s[n] + BEYOND); }
    if (edge(0)) { l.x.unshift(l.x[0] - ax * BEYOND); l.y.unshift(l.y[0]); l.z.unshift(l.z[0] - az * BEYOND); l.s = [0, ...l.s.map((s) => s + BEYOND)]; }
    find: for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (const w of walks.get(cell(r.x0 + i * 64, r.z0 + k * 64)) ?? []) if (w.wide > r.wide && Math.abs(w.x0 - r.x0) < 8 && Math.abs(w.z0 - r.z0) < 8 && Math.abs(w.x1 - r.x1) < 8 && Math.abs(w.z1 - r.z1) < 8) { l.walk = w.wide / 8; break find; }
    out.push(l);
  }
  return out;
}

/** Where roads cross, or end on another. Two that only follow one another do not, nor does a ramp that runs in at a slant. */
export function joinsOf(lines: Line[]): Join[] {
  const G = 32, grid = new Map<number, number[]>(), hits: { l: number; at: number; x: number; z: number; y: number }[] = [], key = (x: number, z: number) => Math.floor(x / G) * 4096 + Math.floor(z / G);
  const put = (l: number, at: number) => { const [x, y, z] = place(lines[l], at); hits.push({ l, at, x, z, y }); };
  // every piece of every line in a grid, to find what lies near
  const seg: [number, number][] = []; lines.forEach((l, n) => { for (let k = 0; k + 1 < l.x.length; k++) { const id = seg.push([n, k]) - 1; for (let x = Math.floor((Math.min(l.x[k], l.x[k + 1]) - 2) / G); x <= Math.floor((Math.max(l.x[k], l.x[k + 1]) + 2) / G); x++) for (let z = Math.floor((Math.min(l.z[k], l.z[k + 1]) - 2) / G); z <= Math.floor((Math.max(l.z[k], l.z[k + 1]) + 2) / G); z++) { const c = x * 4096 + z, q = grid.get(c); if (q) q.push(id); else grid.set(c, [id]); } } });
  const done = new Set<number>();
  for (const ids of grid.values()) for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
    const [m, u] = seg[ids[i]], [n, v] = seg[ids[j]]; if (m === n && Math.abs(u - v) < 2) continue; /* a street may end on itself, as a loop does */ const id = Math.min(ids[i], ids[j]) * seg.length + Math.max(ids[i], ids[j]); if (done.has(id)) continue; done.add(id);
    const A = lines[m], B = lines[n], ax = A.x[u], az = A.z[u], bx = B.x[v], bz = B.z[v], px = A.x[u + 1] - ax, pz = A.z[u + 1] - az, qx = B.x[v + 1] - bx, qz = B.z[v + 1] - bz, c = px * qz - pz * qx, P = Math.hypot(px, pz), Q = Math.hypot(qx, qz);
    const meet = (s: number, t: number) => { const ya = A.y[u] + (A.y[u + 1] - A.y[u]) * s, yb = B.y[v] + (B.y[v + 1] - B.y[v]) * t; if (Math.abs(ya - yb) < LEVEL) { put(m, A.s[u] + s * P); put(n, B.s[v] + t * Q); } };
    if (Math.abs(c) > 1e-3 * P * Q) { const s = ((bx - ax) * qz - (bz - az) * qx) / c, t = ((bx - ax) * pz - (bz - az) * px) / c; if (s >= 0 && s <= 1 && t >= 0 && t <= 1) { meet(s, t); continue; } }
    // the ends of one on the other, a little short of it
    const foot = (x: number, z: number, L: Line, k: number, dx: number, dz: number, D: number) => { const t = Math.min(1, Math.max(0, ((x - L.x[k]) * dx + (z - L.z[k]) * dz) / (D * D))); return Math.hypot(x - L.x[k] - dx * t, z - L.z[k] - dz * t) < TOUCH ? t : -1; };
    for (const e of [0, 1]) { if (e ? u + 2 === A.x.length : u === 0) { const t = foot(ax + px * e, az + pz * e, B, v, qx, qz, Q); if (t >= 0) { meet(e, t); break; } } if (e ? v + 2 === B.x.length : v === 0) { const s = foot(bx + qx * e, bz + qz * e, A, u, px, pz, P); if (s >= 0) { meet(s, e); break; } } }
  }
  const nodes: { x: number; z: number; y: number; on: { l: number; at: number }[] }[] = [], near = new Map<number, number[]>();
  for (const h of hits) {
    let to = -1; for (let i = -1; i <= 1 && to < 0; i++) for (let k = -1; k <= 1 && to < 0; k++) for (const n of near.get(key(h.x + i * G, h.z + k * G)) ?? []) if (Math.hypot(nodes[n].x - h.x, nodes[n].z - h.z) < SAME && Math.abs(nodes[n].y - h.y) < LEVEL) { to = n; break; }
    if (to < 0) { to = nodes.push({ x: h.x, z: h.z, y: h.y, on: [] }) - 1; const c = key(h.x, h.z), q = near.get(c); if (q) q.push(to); else near.set(c, [to]); }
    if (!nodes[to].on.some((o) => o.l === h.l && Math.abs(o.at - h.at) < 2 * SAME)) nodes[to].on.push({ l: h.l, at: h.at });
  }
  // where along each line the others lie, so that two shapes on one road share what is between them
  const stops: { at: number; j: number }[][] = lines.map(() => []), out: Join[] = [];
  for (const n of nodes) {
    if (Math.abs(n.x) > HALF || Math.abs(n.z) > HALF) continue; const arms: Arm[] = [];
    for (const { l, at } of n.on) for (const dir of [1, -1] as const) { const L = lines[l], end = L.s[L.s.length - 1], left = dir > 0 ? end - at : at; if (left < 3) continue; const [x, , z] = place(L, at + dir * Math.min(left, 9)), [x0, , z0] = place(L, at); arms.push({ l, at, dir, angle: Math.atan2(z - z0, x - x0), cap: left }); }
    if (arms.length < 3) continue; arms.sort((a, b) => a.angle - b.angle);
    const main = arms.reduce((a, b) => (lines[b.l].mat * 100 + lines[b.l].half > lines[a.l].mat * 100 + lines[a.l].half ? b : a)); const slant = (b: Arm) => { const d = Math.abs(Math.sin(b.angle - main.angle)); return d; };
    if (!arms.some((b) => slant(b) > (lines[b.l].link || lines[main.l].link || lines[main.l].mat === HIGHWAY ? 0.8 : 0.45))) continue;
    out.push({ x: n.x, z: n.z, arms }); for (const { l, at } of n.on) stops[l].push({ at, j: out.length - 1 });
  }
  for (const j of out) j.next = j.arms.map((b) => { let to: [number, number] | null = null; for (const s of stops[b.l]) { const d = (s.at - b.at) * b.dir; if (d > SAME) { b.cap = Math.min(b.cap, d / 2 + 0.05); if (d < ISLAND && (!to || d < to[1])) to = [s.j, d]; } } return to; });
  return out;
}

/** Where two divided roads cross, four crossings lie round a square that is road as well, not the grass of the medians: their numbers, in order. A roundabout has four such round its middle too, but nobody drives across at any of them. */
export function squares(joins: Join[], lines: Line[]): number[][] {
  const seen = new Set<string>(), out: number[][] = [], to = joins.map((j) => j.arms.flatMap((b, k) => (j.next?.[k] && lines[b.l].one && !lines[b.l].link ? [j.next[k]![0]] : [])));
  for (let a = 0; a < joins.length; a++) for (const b of to[a]) if (b !== a) for (const c of to[b]) if (c !== a && c !== b) for (const d of to[c]) {
    if (d === a || d === b || d === c || !to[d].includes(a)) continue; const key = [a, b, c, d].sort((x, y) => x - y).join(); if (seen.has(key)) continue; seen.add(key);
    if ([a, b, c, d].filter((k) => joins[k].arms.length > 3).length > 1) out.push([a, b, c, d]);
  }
  return out;
}
/** Where only small streets run into one side of a through road, the paint in its middle and on its far side goes on: the two arms of that road, the streets lying from the first round to the second. */
export function mouth(j: Join, lines: Line[]): [number, number] | null {
  const n = j.arms.length, big = j.arms.map((_, i) => i).filter((i) => lines[j.arms[i].l].mat > STREET); if (big.length !== 2 || j.arms.some((b) => lines[b.l].link)) return null;
  const [p, q] = big, turn = (j.arms[q].angle - j.arms[p].angle + 2 * Math.PI) % (2 * Math.PI); if (Math.abs(turn - Math.PI) > 0.45) return null; if (q - p === n - 1) return [p, q]; return q - p === 1 ? [q, p] : null;
}
/** Where drives run into the side of a street, as crossings of three arms with the drive in the middle one; `lines` holds the streets first and the `drives` from number `from` on. */
export function entrances(lines: Line[], from: number): Join[] {
  const G = 32, grid = new Map<number, [number, number][]>(), out: Join[] = [];
  for (let n = 0; n < from; n++) { const l = lines[n]; if (l.link) continue; for (let k = 0; k + 1 < l.x.length; k++) for (let x = Math.floor(Math.min(l.x[k], l.x[k + 1]) / G); x <= Math.floor(Math.max(l.x[k], l.x[k + 1]) / G); x++) for (let z = Math.floor(Math.min(l.z[k], l.z[k + 1]) / G); z <= Math.floor(Math.max(l.z[k], l.z[k + 1]) / G); z++) { const c = x * 4096 + z, q = grid.get(c); if (q) q.push([n, k]); else grid.set(c, [[n, k]]); } }
  for (let n = from; n < lines.length; n++) for (const dir of [1, -1] as const) {
    const d = lines[n], end = d.s[d.s.length - 1], at = dir > 0 ? 0 : end, [x, y, z] = place(d, at); if (Math.max(Math.abs(x), Math.abs(z)) > HALF - 1) continue;
    for (const [l, k] of grid.get(Math.floor(x / G) * 4096 + Math.floor(z / G)) ?? []) {
      const r = lines[l], ux = r.x[k + 1] - r.x[k], uz = r.z[k + 1] - r.z[k], L = Math.hypot(ux, uz), t = Math.min(1, Math.max(0, ((x - r.x[k]) * ux + (z - r.z[k]) * uz) / (L * L))); if (Math.hypot(x - r.x[k] - ux * t, z - r.z[k] - uz * t) > TOUCH || Math.abs(r.y[k] + (r.y[k + 1] - r.y[k]) * t - y) > LEVEL) continue;
      const s = r.s[k] + t * L, way = Math.atan2(uz, ux), [ox, , oz] = place(d, at + dir * Math.min(end, r.half + 6)), angle = Math.atan2(oz - z, ox - x), side = Math.sin(angle - way), left = r.s[r.s.length - 1] - s; if (Math.abs(side) < 0.5 || end < r.half + 1 || s < 2 || left < 2) break;
      const a: Arm = { l, at: s, dir: 1, angle: way, cap: left }, b: Arm = { l, at: s, dir: -1, angle: way > 0 ? way - Math.PI : way + Math.PI, cap: s }; out.push({ x, z, arms: [side > 0 ? a : b, { l: n, at, dir, angle, cap: end }, side > 0 ? b : a] }); break;
    }
  }
  return out;
}
/** x, height, z, how much of the colour is that of the largest road here, and how much of the light of its lamps, both 0 to 1 */
type Point = [number, number, number, number, number];
const lit = (l: Line) => (l.lamps === 64 ? 0 : 1);
/** The outline of a crossing, round once, for roads `wide` metres to either side. `from` is the middle. */
export function outline(j: Join, lines: Line[], wide: (l: Line) => number, round: number, only: [number, number] | null = null, most?: number[]): { ring: Point[]; cut: number[] } {
  const n = j.arms.length, W = j.arms.map((b) => wide(lines[b.l])), D = j.arms.map((b) => [Math.cos(b.angle), Math.sin(b.angle)]), corner: ({ x: number; z: number; i: number; k: number } | null)[] = [];
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n; let th = j.arms[k].angle - j.arms[i].angle; if (th <= 0) th += 2 * Math.PI; const s = Math.sin(th), c = Math.cos(th);
    if (Math.abs(s) < 0.26) { corner.push(null); continue; } const ti = (W[k] + W[i] * c) / s, tk = (W[i] + W[k] * c) / s; // along each to where their edges cross
    corner.push({ x: j.x + D[i][0] * ti - D[i][1] * W[i], z: j.z + D[i][1] * ti + D[i][0] * W[i], i: ti, k: tk });
  }
  const bend = corner.map((c, i) => { const k = (i + 1) % n; if (!c || c.i + c.k <= 0) return 0; let th = j.arms[k].angle - j.arms[i].angle; if (th <= 0) th += 2 * Math.PI; return Math.max(0, Math.min(round / Math.tan(th / 2), 2.2 * round, j.arms[i].cap - c.i, j.arms[k].cap - c.k)); });
  const cut = j.arms.map((b, i) => { const p = (i + n - 1) % n; return Math.min(b.cap, most ? most[i] : Infinity, Math.max(0.5, corner[i] ? corner[i]!.i + bend[i] : 0, corner[p] ? corner[p]!.k + bend[p] : 0)); });
  /** `along` metres out on an arm, `off` to its right, seen outwards */
  const on = (i: number, along: number, off: number): Point => { const b = j.arms[i], [x, y, z, dx, dz] = place(lines[b.l], b.at + b.dir * along); return [x - dz * b.dir * off, y, z + dx * b.dir * off, lines[b.l].mat === STREET && !(j.next?.[i] && lines[b.l].one) ? 0 : 1, lit(lines[b.l])]; };
  const out: Point[] = [];
  for (let i = 0; i < n; i++) {
    const k = (i + 1) % n, c = corner[i]; const near = W[i] - PAINT; out.push(on(i, cut[i], only?.[0] === i ? near : -W[i]), on(i, cut[i], only?.[1] === i ? -near : W[i])); if (only?.[1] === i || !c || c.i > j.arms[i].cap || c.k > j.arms[k].cap) continue;
    const a = on(i, Math.max(0, c.i + bend[i]), W[i]), b = on(k, Math.max(0, c.k + bend[i]), -W[k]), y = (a[1] + b[1]) / 2; if (bend[i] < 0.3) { out.push([c.x, y, c.z, Math.max(a[3], b[3]), (a[4] + b[4]) / 2]); continue; }
    for (let q = 0; q <= 5; q++) { const t = q / 5, u = 1 - t; out.push([u * u * a[0] + 2 * u * t * c.x + t * t * b[0], a[1] + (b[1] - a[1]) * t, u * u * a[2] + 2 * u * t * c.z + t * t * b[2], a[3] + (b[3] - a[3]) * t, a[4] + (b[4] - a[4]) * t]); }
  }
  return { ring: out, cut };
}

/** Where a tile's homes are, from the ground the map calls residential, on a grid of 10 m. */
function homesOf(p: Int16Array, a: Uint8Array, i: Uint16Array | Uint32Array): (x: number, z: number) => boolean {
  const S = 10, N = 100, on = new Uint8Array(N * N); for (let t = 0; t + 2 < i.length; t += 3) { if (a[i[t] * 4] !== 10) continue; const [x0, z0, x1, z1, x2, z2] = [0, 1, 2].flatMap((k) => [p[i[t + k] * 4] / 16 + HALF, p[i[t + k] * 4 + 2] / 16 + HALF]), at = (v: number) => Math.min(N - 1, Math.max(0, Math.floor(v / S))), area = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0); if (!area) continue;
    for (let u = at(Math.min(x0, x1, x2)); u <= at(Math.max(x0, x1, x2)); u++) for (let v = at(Math.min(z0, z1, z2)); v <= at(Math.max(z0, z1, z2)); v++) { const x = (u + 0.5) * S, z = (v + 0.5) * S, b = ((x - x0) * (z2 - z0) - (x2 - x0) * (z - z0)) / area, c = ((x1 - x0) * (z - z0) - (x - x0) * (z1 - z0)) / area; if (b >= 0 && c >= 0 && b + c <= 1) on[v * N + u] = 1; } }
  return (x, z) => { const u = Math.floor((x + HALF) / S), v = Math.floor((z + HALF) / S); return u >= 0 && v >= 0 && u < N && v < N && on[v * N + u] > 0; };
}

/** The tile's ground with the sidewalks' shapes added, its first corners as they were, and the `n` shapes of road apart, to be drawn over it and over the tiles beside. */
/** Spots a few steps apart along the middle of every sidewalk, those laid and those that lie against the road, for whoever goes on foot (live/outing.ts): rows of x, z. */
function footing(w: ReturnType<typeof sidewalks> | null, lines: Line[]): Float32Array {
  const out: number[] = [], run = (x: number, z: number, x1: number, z1: number) => { const n = Math.max(1, Math.ceil(Math.hypot(x1 - x, z1 - z) / 3)); for (let k = 0; k <= n; k++) out.push(x + ((x1 - x) * k) / n, z + ((z1 - z) * k) / n); };
  if (w) { for (let k = 0; k + 3 < w.feet.length; k += 4) run(w.feet[k], w.feet[k + 1], w.feet[k + 2], w.feet[k + 3]); for (const l of w.laid) if (l.mat === SIDEWALK) for (let k = 0; k + 1 < l.at.length; k++) run(l.at[k][0], l.at[k][2], l.at[k + 1][0], l.at[k + 1][2]); }
  else for (const l of lines) if (l.walk > l.half) for (let k = 0; k + 1 < l.x.length; k++) { const dx = l.x[k + 1] - l.x[k], dz = l.z[k + 1] - l.z[k], L = Math.hypot(dx, dz) || 1, o = (l.half + l.walk) / 2; for (const s of [o, -o]) run(l.x[k] - (dz / L) * s, l.z[k] + (dx / L) * s, l.x[k + 1] - (dz / L) * s, l.z[k + 1] + (dx / L) * s); }
  return Float32Array.from(out);
}

export function join(p: Int16Array, a: Uint8Array, i: Uint16Array | Uint32Array, /** roundabouts with pavers and plants, see circles.ts */ pavers = false, /** car parks with stalls, see stalls.ts */ marked = false, /** walks set back from the road but in these places, see sidewalks.ts */ flush: number[][] | null = null, /** the tile's middle in the world, for what the walks there are made of */ middle: readonly [number, number] = [0, 0], /** crossings for people on foot, see crossings.ts */ feet: number[][] = []): { p: Int16Array; a: Uint8Array; i: Uint16Array | Uint32Array; n: number; jp?: Int16Array; ja?: Uint8Array; ji?: Uint16Array | Uint32Array; /** at roundabouts, rows as gardens() gives them, and the height of each */ plants?: Float32Array; stand?: Float32Array; /** see middles() in stalls.ts */ cars?: Float32Array; /** the ways out, see drives.ts */ out?: Float32Array; /** see footing() */ feet?: Float32Array; /** where lights may stand, see stalls.ts */ masts?: Float32Array } {
  const lines = linesOf(p, a), joins = joinsOf(lines), from = lines.length, all = [...lines, ...linesOf(p, a, true)], ways = entrances(all, from); const cars = marked ? stalls(p, a, i, all) : null, walked = flush ? sidewalks(p, a, lines, all.slice(from), flush, middle, homesOf(p, a, i)) : null; if (!joins.length && !ways.length && !cars?.rows.length && !walked && !feet.length) return { p, a, i, n: 0 }; const P: number[] = [], A: number[] = [], under: number[] = [], flare: number[] = [], jp: number[] = [], ja: number[] = [], over: number[] = [], base = a.length / 4;
  const lay = (at: Point, ring: Point[], mat: number, lamps: number) => {
    const walk = mat < STREET, to = mat === SIDEWALK ? under : walk ? flare : over, first = walk ? base + P.length / 4 : jp.length / 4; for (const [x, y, z, own, light] of [at, ...ring]) { (walk ? P : jp).push(Math.max(-32767, Math.min(32767, Math.round(x * 16))), Math.round(y * 16), Math.max(-32767, Math.min(32767, Math.round(z * 16))), walk ? 6 : (lamps >> 6) * 4); (walk ? A : ja).push(mat, walk ? 128 : 60 + own * 140, walk ? 40 : JOIN, walk ? lamps : Math.round(light * 60)); }
    for (let k = 0; k < ring.length; k++) { const b = ring[k], c = ring[(k + 1) % ring.length], turn = (b[0] - at[0]) * (c[2] - at[2]) - (b[2] - at[2]) * (c[0] - at[0]); if (turn > 0.02) to.push(first, first + 1 + ((k + 1) % ring.length), first + 1 + k); }
  };
  /** the kind of lamps at a crossing, the largest road's first; and how lit its middle is */ const lampsOf = (j: Join, main: Arm) => [main, ...j.arms].map((b) => lines[b.l].lamps).find((v) => v !== 64) ?? 64, light = (j: Join, main: Arm) => (lit(lines[main.l]) ? 1 : j.arms.reduce((s, b) => s + lit(lines[b.l]), 0) / j.arms.length), mainOf = (j: Join) => j.arms.reduce((b, c) => (lines[c.l].mat * 100 + lines[c.l].half > lines[b.l].mat * 100 + lines[b.l].half ? c : b));
  if (walked) {
    const old = i; let n = 0; i = old.slice(); for (let k = 0; k < old.length; k += 3) if (!walked.gone[old[k]] || !walked.gone[old[k + 1]] || !walked.gone[old[k + 2]]) { i[n++] = old[k]; i[n++] = old[k + 1]; i[n++] = old[k + 2]; } i = i.subarray(0, n); p = walked.p; a = walked.a;
    for (const { at, wide, mat, info } of walked.laid) { const first = base + P.length / 4; let s = 0; at.forEach(([x, y, z], k) => { const u = at[Math.max(0, k - 1)], w = at[Math.min(at.length - 1, k + 1)], L = Math.hypot(w[0] - u[0], w[2] - u[2]) || 1, dx = ((w[0] - u[0]) / L) * wide / 2, dz = ((w[2] - u[2]) / L) * wide / 2; if (k) s += Math.hypot(x - at[k - 1][0], z - at[k - 1][2]); for (const [q, c] of [[1, 0], [-1, 255]]) { P.push(Math.max(-32767, Math.min(32767, Math.round((x + dz * q) * 16))), Math.round(y * 16), Math.max(-32767, Math.min(32767, Math.round((z - dx * q) * 16))), Math.round((s % 6000) * 4)); A.push(mat, c, Math.round(wide * 4), info); } if (k) { const v = first + k * 2 - 2; under.push(v + 1, v + 3, v, v, v + 3, v + 2); } }); }
    // the crossings' corners shrink to the kerb with the bands
    for (const l of lines) if (l.walk && !flush!.some(([u, v, r]) => Math.hypot(l.x[0] - u, l.z[0] - v) < r)) l.walk = l.half + 0.35;
  }
  // stalls first, so that the crossings lie over them
  const band = (one: [number, number, number][], two: [number, number, number][], mat: number, wide: number, info: number) => { const first = jp.length / 4; one.forEach((u, k) => { for (const [q, c] of [[u, 0], [two[k], 255]] as const) { jp.push(Math.max(-32767, Math.min(32767, Math.round(q[0] * 16))), Math.round(q[1] * 16), Math.max(-32767, Math.min(32767, Math.round(q[2] * 16))), (k % 4096) * 4); ja.push(mat, c, wide, info); } }); const [a0, b0, c0] = [one[0], one[1], two[0]], turn = (b0[0] - a0[0]) * (c0[2] - a0[2]) - (b0[2] - a0[2]) * (c0[0] - a0[0]); for (let k = 0; k + 1 < one.length; k++) { const v = first + k * 2; if (turn > 0) over.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); else over.push(v, v + 2, v + 1, v + 2, v + 3, v + 1); } };
  if (cars) { for (const r of cars.lanes) band(r.left, r.right, LOT, 0, r.lot); for (const r of cars.rows) band(r.near, r.far, STALLS, Math.round(r.deep * 4), r.lot); }
  for (const j of joins) {
    const y = place(lines[j.arms[0].l], j.arms[0].at)[1], main = mainOf(j), glow = light(j, main), mid: Point = [j.x, y, j.z, 1, glow], lamps = lampsOf(j, main), only = mouth(j, lines), mats = j.arms.map((b) => lines[b.l].mat), top = Math.max(...mats), r = ROUND[mats.filter((m) => m > STREET).length > 1 ? 1 : 0];
    const { ring, cut } = outline(j, lines, (l) => l.half, r, only);
    if (j.arms.some((b) => lines[b.l].walk)) lay(mid, outline(j, lines, (l) => l.walk || l.half, Math.max(1, r - 1.5), null, cut).ring, SIDEWALK, (glow < 0.5 ? 64 : lamps) | (walked ? PLAIN : 0));
    if (only) { const s = j.arms[(only[0] + 1) % j.arms.length], [x, h, z] = place(lines[s.l], s.at + s.dir * lines[j.arms[only[0]].l].half); lay([x, h, z, 1, glow], ring, top, lamps); } else lay(mid, ring, top, lamps);
  }
  for (const q of squares(joins, lines)) { const at = q.map((k): Point => { const b = joins[k].arms[0]; return [joins[k].x, place(lines[b.l], b.at)[1], joins[k].z, 1, light(joins[k], mainOf(joins[k]))]; }), turn = at.reduce((s, [x, , z], k) => s + x * at[(k + 1) % 4][2] - at[(k + 1) % 4][0] * z, 0), mean = (o: number) => at.reduce((s, v) => s + v[o], 0) / 4; lay([mean(0), mean(1), mean(2), 1, mean(4)], turn > 0 ? at : at.reverse(), Math.max(...q.flatMap((k) => joins[k].arms.map((b) => lines[b.l].mat))), q.map((k) => lampsOf(joins[k], mainOf(joins[k]))).find((v) => v !== 64) ?? 64); }
  for (const j of ways) { const d = all[j.arms[1].l], r = all[j.arms[0].l], [x, y, z] = place(d, j.arms[1].at + j.arms[1].dir * r.half); lay([x, y, z, 1, 0], outline(j, all, (l) => l.half, d.half > 1.8 ? 4 : 2.5, [0, 2]).ring, SERVICE, 65); }
  // roundabouts, over all else
  const plants: number[] = [], stand: number[] = []; if (pavers) for (const c of circles(all)) { const { laid, plants: q } = layout(c, all); for (const o of laid) { const first = jp.length / 4; for (const [x, y, z] of o.at) { jp.push(Math.max(-32767, Math.min(32767, Math.round(x * 16))), Math.round(y * 16), Math.max(-32767, Math.min(32767, Math.round(z * 16))), 6); ja.push(o.mat, 128, 40, 65); } for (let k = 0; k < o.tri.length; k += 3) { const [u, v, w] = o.tri.slice(k, k + 3), [a0, b0, c0] = [o.at[u], o.at[v], o.at[w]], turn = (b0[0] - a0[0]) * (c0[2] - a0[2]) - (b0[2] - a0[2]) * (c0[0] - a0[0]); if (turn > 0) over.push(first + u, first + w, first + v); else if (turn < 0) over.push(first + u, first + v, first + w); } } for (const v of q) plants.push(v); for (let k = 0; k < q.length; k += 5) stand.push(c.y); }
  // paint for people on foot, over the crossings' shapes
  for (const c of crossings(feet, lines)) { const v = jp.length / 4, turn = (c.at[1][0] - c.at[0][0]) * (c.at[2][2] - c.at[0][2]) - (c.at[1][2] - c.at[0][2]) * (c.at[2][0] - c.at[0][0]); c.at.forEach(([x, y, z], k) => { jp.push(Math.max(-32767, Math.min(32767, Math.round(x * 16))), Math.round(y * 16), Math.max(-32767, Math.min(32767, Math.round(z * 16))), Math.round(c.s[k >> 1] * 4)); ja.push(c.mat, k & 1 ? 255 : 0, c.wide, c.info); }); if (turn > 0) over.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); else over.push(v, v + 1, v + 2, v + 1, v + 3, v + 2); }
  // the sidewalks' shapes go under every road, the drives' under the streets they run into
  let lo = 0; while (lo < i.length && !(a[i[lo] * 4] > SIDEWALK && a[i[lo] * 4] <= HIGHWAY)) lo += 3; let mid = lo; while (mid < i.length && a[i[mid] * 4] < STREET) mid += 3;
  const Q = new Int16Array(p.length + P.length), B = new Uint8Array(a.length + A.length); Q.set(p); Q.set(P, p.length); B.set(a); B.set(A, a.length);
  const I = B.length / 4 > 65535 ? new Uint32Array(i.length + under.length + flare.length) : new Uint16Array(i.length + under.length + flare.length); I.set(i.subarray(0, lo)); I.set(under, lo); I.set(i.subarray(lo, mid), lo + under.length); I.set(flare, mid + under.length); I.set(i.subarray(mid), mid + under.length + flare.length);
  return { p: Q, a: B, i: I, n: joins.length, jp: Int16Array.from(jp), ja: Uint8Array.from(ja), ji: Uint32Array.from(over), feet: footing(walked, lines), plants: Float32Array.from(plants), stand: Float32Array.from(stand), cars: cars ? middles(cars.rows) : undefined, out: cars?.rows.length ? waysOut([...all, ...cars.aisles]) : undefined, masts: cars?.rows.length ? masts(cars.rows) : undefined };
}
