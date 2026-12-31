import type { Lanes } from '../engine/roads.ts';

/**
 * The streets as a network that vehicles can find their way through (live/trips.ts). A piece of road in the map data ends wherever its width, its lanes or the square of the map does; here the pieces are cut where
 * they meet, and joined, also over the edges of the squares. The way to a destination is a flow field: from every corner, how long it still takes. It comes in two layers, so that a square can come and go without
 * the rest being worked out again: in each square, from all its corners to each of its gates (where a street goes on into the next square), and over all of them, from every gate to the destination. All who go to the
 * same place share it. No browser parts in here. x is east, y up, z south, in metres; time in seconds.
 */
const STREET = 30, HIGHWAY = 32, /** what is this near a road meets it */ TOUCH = 2.2, /** but not at another height */ LEVEL = 1.6, CELL = 24, SPOT = 4;
/** metres a second for the choice of the way, on streets, avenues and highways. A street of homes is a way in or out, not a way through */
const PACE = [6, 12, 25], /** and beyond the squares that are there, where only the distance is known */ FAR = 11;

/** One piece of road as the map has it. */
export interface Strip { lanes: Lanes; from: number; to: number; mat: number; wide: number; info: number; id: number; a: number; b: number; x: number[]; y: number[]; z: number[]; s: number[]; runs: Run[] }
export interface Node { x: number; y: number; z: number; out: Run[]; into: Run[]; squares: Square[] }
/** A stretch of road between two corners, driven one way. */
export interface Run { square: Square; strip: Strip; dir: 1 | -1; /** metres along the strip where it begins and ends, as it is driven: `a` > `b` if against the strip */ a: number; b: number; from: Node; to: Node; len: number; /** 0 a street, 1 an avenue, 2 a highway */ road: number; lanes: number; time: number; /** the way it sets out and the way it arrives, as units */ ux: number; uz: number; vx: number; vz: number; /** the same stretch the other way */ back: Run | null; index: number }
export interface Square { key: unknown; cx: number; cz: number; strips: Strip[]; nodes: Node[]; at: Map<Node, number>; runs: Run[]; gates: Node[]; /** seconds from each node to a gate, inside the square */ tables: Map<Node, Float32Array>; /** pieces of strips by where they are, once asked for */ near?: Map<number, [Strip, number][]> }
/** Somewhere to go to: a corner, or a point beyond the squares that are there. */
export interface Goal { x: number; z: number; node: Node | null; /** seconds from each gate */ gates: Map<Node, number>; table: Float32Array | null; /** the state of the network it was worked out for, -1 for not yet */ version: number }

/** Numbers in order of cost. */
class Heap { private k: number[] = []; private v: number[] = []; get size() { return this.k.length; }
  push(k: number, v: number) { const K = this.k, V = this.v; let i = K.length; K.push(k); V.push(v); while (i) { const p = (i - 1) >> 1; if (K[p] <= k) break; K[i] = K[p]; V[i] = V[p]; i = p; } K[i] = k; V[i] = v; }
  pop(): [number, number] { const K = this.k, V = this.v, top: [number, number] = [K[0], V[0]], k = K.pop()!, v = V.pop()!, n = K.length; if (n) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= n) break; if (c + 1 < n && K[c + 1] < K[c]) c++; if (K[c] >= k) break; K[i] = K[c]; V[i] = V[c]; i = c; } K[i] = k; V[i] = v; } return top; } }

/** The lanes driven one way of a road with `n` lanes in all, and how far each is right of the middle as it is driven, from the leftmost to the rightmost. With an odd number the middle one is on the side that the yellow line leaves it on (engine/ground.ts). */
export function lanesFor(mat: number, wide: number, info: number, dir: 1 | -1): number[] {
  const n = Math.max(1, info % 16), one = info % 32 >= 16, lw = (wide / 4 - [2, 1.6, 2.4][mat - STREET]) / n, out: number[] = []; if (one && dir < 0) return out; if (n === 1) return [one ? 0 : Math.max(0, wide / 8 - 1.6) * 0.5]; // on a two-way street without lanes each keeps a little to the right
  for (let k = 0; k < n; k++) if ((one || k >= Math.floor(n / 2) ? 1 : -1) === dir) out.push((k + 0.5 - n / 2) * lw * dir); return out.sort((a, b) => a - b);
}
export function stripsIn(l: Lanes, cx: number, cz: number): Strip[] {
  const out: Strip[] = []; for (let k = 0; k < l.ways.length; k += 6) {
    const [from, to, mat, wide, info, id] = l.ways.subarray(k, k + 6); if (mat < STREET || mat > HIGHWAY || wide >= 254 || info >= 250) continue; const r: Strip = { lanes: l, from, to, mat, wide, info, id, a: 0, b: 0, x: [], y: [], z: [], s: [], runs: [] };
    for (let v = from; v < to; v++) { const s = l.at[v * 4 + 3]; if (r.s.length && s - r.s[r.s.length - 1] < 0.02) continue; r.x.push(l.at[v * 4] + cx); r.y.push(l.at[v * 4 + 1]); r.z.push(l.at[v * 4 + 2] + cz); r.s.push(s); }
    if (r.s.length < 2) continue; r.a = r.s[0]; r.b = r.s[r.s.length - 1]; out.push(r);
  } return out;
}
/** The place `s` metres along a strip and the way it runs there: x, y, z, ux, uz. */
export function along(r: Strip, s: number): [number, number, number, number, number] { let lo = 0, hi = r.s.length - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (r.s[m] <= s) lo = m; else hi = m; } const t = Math.min(1, Math.max(0, (s - r.s[lo]) / (r.s[hi] - r.s[lo]))), dx = r.x[hi] - r.x[lo], dz = r.z[hi] - r.z[lo], L = Math.hypot(dx, dz) || 1; return [r.x[lo] + dx * t, r.y[lo] + (r.y[hi] - r.y[lo]) * t, r.z[lo] + dz * t, dx / L, dz / L]; }

/** Where each strip of a square is met by another one: metres along it, in order, with both its ends. */
function cuts(strips: Strip[]): number[][] {
  const out = strips.map((r) => [r.a, r.b]), cells = new Map<number, number[]>(), code = (i: number, j: number) => (i + 5000) * 10007 + j + 5000;
  const each = (x0: number, z0: number, x1: number, z1: number, m: number, f: (c: number) => void) => { for (let i = Math.floor((Math.min(x0, x1) - m) / CELL), I = Math.floor((Math.max(x0, x1) + m) / CELL); i <= I; i++) for (let j = Math.floor((Math.min(z0, z1) - m) / CELL), J = Math.floor((Math.max(z0, z1) + m) / CELL); j <= J; j++) f(code(i, j)); };
  strips.forEach((r, n) => { for (let k = 0; k + 1 < r.x.length; k++) each(r.x[k], r.z[k], r.x[k + 1], r.z[k + 1], 0, (c) => { const l = cells.get(c); if (l) l.push(n, k); else cells.set(c, [n, k]); }); });
  strips.forEach((r, n) => { for (const e of [0, r.x.length - 1]) { // where one ends on another
    const x = r.x[e], y = r.y[e], z = r.z[e], best = new Map<number, [number, number]>(); each(x, z, x, z, TOUCH, (c) => { const l = cells.get(c); if (l) for (let q = 0; q < l.length; q += 2) { if (l[q] === n) continue; const o = strips[l[q]], k = l[q + 1], dx = o.x[k + 1] - o.x[k], dz = o.z[k + 1] - o.z[k], t = Math.min(1, Math.max(0, ((x - o.x[k]) * dx + (z - o.z[k]) * dz) / (dx * dx + dz * dz || 1))), d = Math.hypot(o.x[k] + dx * t - x, o.z[k] + dz * t - z); if (d < TOUCH && Math.abs(o.y[k] + (o.y[k + 1] - o.y[k]) * t - y) < LEVEL && d < (best.get(l[q])?.[0] ?? 9)) best.set(l[q], [d, o.s[k] + (o.s[k + 1] - o.s[k]) * t]); } }); for (const [o, [, s]] of best) out[o].push(s); } });
  const done = new Set<number>(); for (const l of cells.values()) for (let p = 0; p < l.length; p += 2) for (let q = p + 2; q < l.length; q += 2) { // where two go through one another
    if (l[p] === l[q]) continue; const key = (l[p] * 512 + l[p + 1]) * 1048576 + l[q] * 512 + l[q + 1]; if (done.has(key)) continue; done.add(key); const r = strips[l[p]], o = strips[l[q]], i = l[p + 1], j = l[q + 1], ax = r.x[i + 1] - r.x[i], az = r.z[i + 1] - r.z[i], bx = o.x[j + 1] - o.x[j], bz = o.z[j + 1] - o.z[j], D = ax * bz - az * bx; if (Math.abs(D) < 1e-6) continue;
    const px = o.x[j] - r.x[i], pz = o.z[j] - r.z[i], t = (px * bz - pz * bx) / D, u = (px * az - pz * ax) / D; if (t < 0 || t > 1 || u < 0 || u > 1 || Math.abs(r.y[i] + (r.y[i + 1] - r.y[i]) * t - o.y[j] - (o.y[j + 1] - o.y[j]) * u) > LEVEL) continue; out[l[p]].push(r.s[i] + (r.s[i + 1] - r.s[i]) * t); out[l[q]].push(o.s[j] + (o.s[j + 1] - o.s[j]) * u);
  }
  return out.map((l, n) => { const { a, b } = strips[n]; l.sort((p, q) => p - q); const keep = [a]; for (const s of l) if (s - keep[keep.length - 1] > 1.5 && b - s > 1.5) keep.push(s); keep.push(b); return keep; });
}

export class StreetNet {
  squares = new Map<unknown, Square>(); /** goes up when squares come or go */ version = 0; private spots = new Map<number, Node[]>(); private todo: (() => void)[] = []; private count = 0;
  private cell(x: number, z: number) { return (Math.floor(x / SPOT) + 40000) * 100003 + Math.floor(z / SPOT) + 40000; }
  /** The corner at a point, a new one if there is none. */
  private node(x: number, y: number, z: number): Node {
    let best: Node | null = null, least = TOUCH + 0.3; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const n of this.spots.get(this.cell(x + i * SPOT, z + j * SPOT)) ?? []) { const d = Math.hypot(n.x - x, n.z - z); if (d < least && Math.abs(n.y - y) < LEVEL) { least = d; best = n; } } if (best) return best;
    best = { x, y, z, out: [], into: [], squares: [] }; const c = this.cell(x, z), l = this.spots.get(c); if (l) l.push(best); else this.spots.set(c, [best]); return best;
  }
  /** Takes in a square of the map. `key` is what it is taken out by. */
  add(key: unknown, cx: number, cz: number, lanes: readonly Lanes[]): Square {
    const strips = lanes.flatMap((l) => stripsIn(l, cx, cz)), sq: Square = { key, cx, cz, strips, nodes: [], at: new Map(), runs: [], gates: [], tables: new Map() }, own = (n: Node) => { if (!sq.at.has(n)) { sq.at.set(n, sq.nodes.length); sq.nodes.push(n); n.squares.push(sq); } return n; };
    cuts(strips).forEach((l, k) => { const strip = strips[k], road = strip.mat - STREET; for (let i = 0; i + 1 < l.length; i++) {
      const a = l[i], b = l[i + 1], [ax, ay, az, ux, uz] = along(strip, a), [bx, by, bz] = along(strip, b), [, , , vx, vz] = along(strip, b - 0.01), A = own(this.node(ax, ay, az)), B = own(this.node(bx, by, bz)); if (A === B) continue; let there: Run | null = null;
      for (const dir of [1, -1] as const) { const n = lanesFor(strip.mat, strip.wide, strip.info, dir).length; if (!n) continue; const r: Run = dir > 0 ? { square: sq, strip, dir, a, b, from: A, to: B, len: b - a, road, lanes: n, time: (b - a) / PACE[road] + 1, ux, uz, vx, vz, back: null, index: this.count++ } : { square: sq, strip, dir, a: b, b: a, from: B, to: A, len: b - a, road, lanes: n, time: (b - a) / PACE[road] + 1, ux: -vx, uz: -vz, vx: -ux, vz: -uz, back: there, index: this.count++ }; if (there) there.back = r; there = r; r.from.out.push(r); r.to.into.push(r); sq.runs.push(r); strip.runs.push(r); }
    } });
    this.squares.set(key, sq); const near = new Set<Square>([sq]); for (const n of sq.nodes) for (const o of n.squares) near.add(o); for (const o of near) this.regate(o); this.version++; return sq;
  }
  remove(key: unknown) {
    const sq = this.squares.get(key); if (!sq) return; this.squares.delete(key); const near = new Set<Square>(); for (const n of sq.nodes) { n.out = n.out.filter((r) => r.square !== sq); n.into = n.into.filter((r) => r.square !== sq); n.squares = n.squares.filter((s) => s !== sq); for (const o of n.squares) near.add(o); if (!n.squares.length) { const c = this.cell(n.x, n.z), l = (this.spots.get(c) ?? []).filter((m) => m !== n); if (l.length) this.spots.set(c, l); else this.spots.delete(c); } }
    for (const o of near) this.regate(o); this.version++;
  }
  /** A gate is a corner on the edge of a square, whether or not there is a square beyond it yet. */
  private regate(sq: Square) { sq.gates = sq.nodes.filter((n) => n.squares.length > 1 || Math.abs(Math.abs(n.x - sq.cx) - 500) < 2 || Math.abs(Math.abs(n.z - sq.cz) - 500) < 2); for (const g of sq.gates) if (!sq.tables.has(g)) this.todo.push(() => { if (this.squares.get(sq.key) === sq) this.to(sq, g); }); }
  /** Seconds to a corner of a square from all the others in it. */
  private spread(sq: Square, n: Node): Float32Array { const cost = new Float32Array(sq.nodes.length).fill(Infinity), h = new Heap(), at = sq.at.get(n)!; cost[at] = 0; h.push(0, at); while (h.size) { const [k, i] = h.pop(); if (k > cost[i] + 1e-3) continue; for (const r of sq.nodes[i].into) { if (r.square !== sq) continue; const j = sq.at.get(r.from)!, c = cost[i] + r.time; if (c < cost[j]) { cost[j] = c; h.push(cost[j], j); } } } return cost; }
  private to(sq: Square, g: Node) { let t = sq.tables.get(g); if (!t) sq.tables.set(g, (t = this.spread(sq, g))); return t; }
  goal(x: number, z: number, node: Node | null = null): Goal { return { x, z, node, gates: new Map(), table: null, version: -1 }; }
  /** Works on what is still to be done, until `until` (performance.now). True when there is nothing left. */
  work(until: number, now: () => number = () => performance.now()): boolean { while (this.todo.length) { if (now() > until) return false; this.todo.pop()!(); } return true; }
  /** Works out a goal for the squares that are there now. */
  solve(g: Goal) {
    g.version = this.version; g.gates = new Map(); g.table = null; const list: Node[] = [], id = new Map<Node, number>(), cost: number[] = [], h = new Heap(), seed = (n: Node, c: number) => { let i = id.get(n); if (i == null) { id.set(n, (i = list.length)); list.push(n); cost.push(Infinity); } if (c < cost[i]) { cost[i] = c; h.push(c, i); } };
    if (g.node && g.node.squares.length) for (const sq of g.node.squares) { const t = this.spread(sq, g.node); if (sq === g.node.squares[0]) g.table = t; for (const n of sq.gates) { const c = t[sq.at.get(n)!]; if (c < Infinity) seed(n, c); } }
    else for (const sq of this.squares.values()) for (const n of sq.gates) if (n.squares.length < 2 && n.into.length) seed(n, Math.hypot(n.x - g.x, n.z - g.z) / FAR); // the way out of what is known
    while (h.size) { const [k, i] = h.pop(); if (k > cost[i] + 1e-6) continue; const n = list[i]; for (const sq of n.squares) { const t = this.to(sq, n); for (const m of sq.gates) { const c = t[sq.at.get(m)!]; if (m !== n && c < Infinity) seed(m, k + c); } } }
    list.forEach((n, i) => g.gates.set(n, cost[i]));
  }
  /** Seconds from a corner to a goal, as far as is known. */
  left(n: Node, g: Goal): number {
    if (n === g.node) return 0; let best = g.gates.get(n) ?? Infinity; for (const sq of n.squares) { const i = sq.at.get(n)!; if (g.node && g.table && sq === g.node.squares[0]) best = Math.min(best, g.table[i]); for (const m of sq.gates) { const c = g.gates.get(m); if (c == null || c >= best) continue; const t = sq.tables.get(m); if (t && c + t[i] < best) best = c + t[i]; } } return best;
  }
  /** Where to go on from the end of a run to get to a goal: the ways there are, each with the seconds it takes that way. Turning round is only for where there is no other way. */
  ways(r: Run, g: Goal): [Run, number][] { const out: [Run, number][] = []; for (const o of r.to.out) if (o !== r.back) out.push([o, o.time + this.left(o.to, g)]); if (!out.length && r.back) out.push([r.back, r.back.time + this.left(r.back.to, g)]); return out; }
  /** The run at a place on a strip, one way. */
  runAt(t: Strip, s: number, dir: 1 | -1): Run | null { for (const r of t.runs) if (r.dir === dir && s >= Math.min(r.a, r.b) && s <= Math.max(r.a, r.b)) return r; return null; }
  /** The run under somebody at a point who goes a certain way, and how far along it they are. */
  under(x: number, z: number, ux: number, uz: number, y?: number, reach = 12): { run: Run; at: number } | null {
    let best: { run: Run; at: number } | null = null, least = reach; for (const sq of this.squares.values()) {
      if (Math.abs(x - sq.cx) > 520 || Math.abs(z - sq.cz) > 520) continue; let near = sq.near; if (!near) { near = sq.near = new Map(); for (const t of sq.strips) for (let k = 0; k + 1 < t.x.length; k++) for (let i = Math.floor((Math.min(t.x[k], t.x[k + 1]) - 12) / 40), I = Math.floor((Math.max(t.x[k], t.x[k + 1]) + 12) / 40); i <= I; i++) for (let j = Math.floor((Math.min(t.z[k], t.z[k + 1]) - 12) / 40), J = Math.floor((Math.max(t.z[k], t.z[k + 1]) + 12) / 40); j <= J; j++) { const c = i * 100003 + j, l = near.get(c); if (l) l.push([t, k]); else near.set(c, [[t, k]]); } }
      for (const [t, k] of near.get(Math.floor(x / 40) * 100003 + Math.floor(z / 40)) ?? []) { const dx = t.x[k + 1] - t.x[k], dz = t.z[k + 1] - t.z[k], L = Math.hypot(dx, dz) || 1, along_ = (dx * ux + dz * uz) / L, dir = along_ < 0 ? -1 : 1, on = Math.abs(along_); if (on < 0.5) continue; const q = Math.min(1, Math.max(0, ((x - t.x[k]) * dx + (z - t.z[k]) * dz) / (L * L))), d = Math.hypot(t.x[k] + dx * q - x, t.z[k] + dz * q - z) + (1 - on) * 6 + (y == null ? 0 : Math.abs(t.y[k] - y)); if (d >= least) continue; const s = t.s[k] + (t.s[k + 1] - t.s[k]) * q, r = this.runAt(t, s, dir); if (r) { least = d; best = { run: r, at: (s - r.a) * dir }; } }
    } return best;
  }
}
