import * as THREE from 'three';
import { lean } from '../engine/lean.ts';
import type { Engine } from '../engine/engine.ts';
import type { Listing } from '../engine/listings.ts';
import { packed, gear, Kit, kitShade, type P3, type RGB } from './pitches.ts';
import { fence } from './zoo.ts';
import { B, Batch } from './models.ts';

/**
 * What stands in the parks: fences and walls, docks, the posts and tables of open shelters, and the equipment of playgrounds, from a file of tools/bake/parkland.py.
 * Where things are is OpenStreetMap's; how high they stand and what they look like is the usual. A few playgrounds have their equipment mapped, the others get a usual
 * set, and their card says so. Put together by squares of the map when the camera comes near, as the sports fields are.
 */
export interface ParklandFile {
  asOf: string; /** what it is (WALLS in zoo.py), how high in tenths of a metre or 0, then x, z, x, z, .. in tenths of a metre, as everywhere here */ bars: number[][];
  /** the water's height in centimetres, 1 if it floats, 1 if of concrete, then its outline */ decks: number[][];
  /** the height of a roof in tenths of a metre, of what it stands on in centimetres or -1 for the ground of the map, picnic tables, 1 if the roof itself is to be drawn or 2 if it stands in water, then four corners */ roofs: number[][];
  /** a number of its own, 1 if its equipment is mapped, day of the last edit, name, square metres, then rows of piece, x, z and turn in degrees */ play: [number, number, number, string, number, ...number[]][];
  /** buildings that become open roofs */ looks: NonNullable<Listing['looks']>;
}
export type PlayRow = ParklandFile['play'][number];
type Up = (x: number, z: number) => number; type At = (u: number, v: number, y: number) => P3;
const STEEL: RGB = [0.3, 0.31, 0.32], WOOD: RGB = [0.25, 0.19, 0.13], PLANK: RGB = [0.36, 0.32, 0.27], CONCRETE: RGB = [0.42, 0.41, 0.38], RUBBER: RGB = [0.05, 0.05, 0.055], SAND: RGB = [0.52, 0.45, 0.32];
/** posts, boards, and slides and roofs: painted things in the sun, years old */
const PAINTS: [RGB, RGB, RGB][] = [[[0.2, 0.15, 0.1], [0.1, 0.2, 0.12], [0.42, 0.34, 0.2]], [[0.07, 0.12, 0.25], [0.4, 0.29, 0.07], [0.32, 0.08, 0.06]], [[0.28, 0.25, 0.2], [0.09, 0.17, 0.29], [0.13, 0.25, 0.12]], [[0.09, 0.19, 0.12], [0.34, 0.28, 0.18], [0.08, 0.2, 0.13]], [[0.2, 0.21, 0.22], [0.33, 0.15, 0.05], [0.09, 0.18, 0.28]]];

/** A box between two heights over an outline of four corners. */
function box(kit: Kit, q: [number, number][], lo: number, hi: number, c: RGB) { const p = (i: number, y: number): P3 => [q[i % 4][0], y, q[i % 4][1]]; kit.board([p(0, hi), p(1, hi), p(2, hi), p(3, hi)], c); for (let i = 0; i < 4; i++) kit.board([p(i, lo), p(i + 1, lo), p(i + 1, hi), p(i, hi)], c.map((v) => v * 0.85) as RGB); }
const flat = (at: At, u: number, v: number, a: number, b: number): [number, number][] => [[u - a, v - b], [u + a, v - b], [u + a, v + b], [u - a, v + b]].map(([x, y]) => { const p = at(x, y, 0); return [p[0], p[2]]; });

/** A slide from (u, v) at height h, `n` metres out along (du, dv). */
function slide(kit: Kit, at: At, u: number, v: number, h: number, du: number, dv: number, c: RGB) {
  const n = h * 1.75, P = [[0, h], [0.12, h - 0.05], [0.8, 0.22 + h * 0.08], [1, 0.22]], w = 0.27, p = (i: number, e: number, y = 0) => at(u + du * n * P[i][0] - dv * w * e, v + dv * n * P[i][0] + du * w * e, P[i][1] + y);
  for (let i = 1; i < P.length; i++) { kit.board([p(i - 1, -1), p(i, -1), p(i, 1), p(i - 1, 1)], c); for (const e of [-1, 1]) kit.board([p(i - 1, e), p(i, e), p(i, e, 0.17), p(i - 1, e, 0.17)], c); }
}
function ladder(kit: Kit, at: At, u: number, v: number, h: number, du: number, dv: number, c: RGB) { const p = (t: number, e: number, y = 0) => at(u + du * h * 0.45 * (1 - t) - dv * 0.3 * e, v + dv * h * 0.45 * (1 - t) + du * 0.3 * e, h * t + y); for (const e of [-1, 1]) kit.bar(p(0, e), p(1, e, 0.8), 0.025, c, 4); for (let k = 1; k * 0.28 < h; k++) kit.bar(p((k * 0.28) / h, -1), p((k * 0.28) / h, 1), 0.022, c, 4); }
/** Swings: how high they hang, how long the chains are, and where along the beam each seat is. */
export const SWING = { top: 2.35, chain: 1.87, seats: [-1.898, -0.702, 0.702, 1.898] };
/** One piece of equipment. The numbers are those of parkland.py. */
export function piece(kit: Kit, k: number, x: number, z: number, turn: number, own: number, up: Up) {
  const a = (turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), base = up(x, z), at: At = (u, v, y) => [x + u * c + v * s, base + y, z - u * s + v * c], [post, board, bright] = PAINTS[own % PAINTS.length];
  const foot = (u: number, v: number, top: number, r = 0.055, t: RGB = post) => { const p = at(u, v, top); kit.bar([p[0], Math.min(base, up(p[0], p[2])) - 0.05, p[2]], p, r, t, 6); };
  switch (k) {
    case 0: { // two decks with a bridge between, a roof over the higher one
      const D = [[-1.7, 1.1], [1.5, 1.7]], w = 0.7; D.forEach(([u, h], i) => { for (const p of [-w, w]) for (const q of [-w, w]) foot(u + p, q, h + (i ? 2.2 : 1)); box(kit, flat(at, u, 0, w, w), base + h - 0.09, base + h, STEEL); });
      const [[u0, h0], [u1, h1]] = D, side = (u: number, v: number, a: number, b: number, h: number) => kit.board([at(u - a, v - b, h + 0.12), at(u + a, v + b, h + 0.12), at(u + a, v + b, h + 0.85), at(u - a, v - b, h + 0.85)], board);
      side(u0, -w, w, 0, h0); side(u1, w, w, 0, h1); side(u1, -w, w, 0, h1); kit.board([at(u0 + w, -0.42, h0), at(u1 - w, -0.42, h1), at(u1 - w, 0.42, h1), at(u0 + w, 0.42, h0)], STEEL); for (const e of [-0.44, 0.44]) kit.bar(at(u0 + w, e, h0 + 0.85), at(u1 - w, e, h1 + 0.85), 0.025, bright, 4);
      const e = w + 0.25, y = h1 + 2.1, top = at(u1, 0, y + 0.75), r = flat(at, u1, 0, e, e); for (let i = 0; i < 4; i++) { const p = r[i], q = r[(i + 1) % 4]; kit.board([[p[0], base + y, p[1]], [q[0], base + y, q[1]], top, top], bright); }
      slide(kit, at, u1 + w, 0, h1, 1, 0, bright); slide(kit, at, u0, w, h0, 0, 1, own % 2 ? board : bright); ladder(kit, at, u0 - w, 0, h0, -1, 0, post); break;
    }
    case 1: { // swings: one bay or two
      const n = 2, bay = 2.6, h = 2.35; for (let i = 0; i <= n; i++) for (const e of [-1, 1]) { const u = (i - n / 2) * bay, p = at(u, e * 1.05, 0); kit.bar([p[0], up(p[0], p[2]) - 0.05, p[2]], at(u, 0, h), 0.045, post, 5); } kit.bar(at((-n / 2) * bay, 0, h), at((n / 2) * bay, 0, h), 0.05, post, 6);
      /* the seats swing, see Parkland.sway() */ break;
    }
    case 2: { const h = 1.9; ladder(kit, at, -1.5, 0, h, -1, 0, STEEL); box(kit, flat(at, -1.2, 0, 0.32, 0.3), base + h - 0.06, base + h, STEEL); for (const e of [-0.28, 0.28]) foot(-1.2, e, h + 0.7, 0.035); slide(kit, at, -0.9, 0, h, 1, 0, bright); break; }
    case 3: { // a dome of bars
      const R = 1.7, H = 1.6, n = 8, m = 3, q = (i: number, j: number) => { const t = (i / n) * Math.PI * 2, f = (j / m) * (Math.PI / 2); return at(Math.cos(t) * Math.cos(f) * R, Math.sin(t) * Math.cos(f) * R, Math.sin(f) * H); }; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { kit.bar(q(i, j), q(i, j + 1), 0.022, bright, 4); if (j) kit.bar(q(i, j), q(i + 1, j), 0.022, bright, 4); } break;
    }
    case 4: kit.bar(at(0, 0, 0), at(0, 0, 0.4), 0.09, RUBBER, 6); for (const e of [-0.13, 0.13]) kit.board([at(-0.42, e, 0.38), at(0.42, e, 0.38), at(0.5, e, 0.95), at(-0.3, e, 0.72)], board); kit.board([at(-0.25, -0.14, 0.6), at(0.12, -0.14, 0.6), at(0.12, 0.14, 0.6), at(-0.25, 0.14, 0.6)], bright); kit.bar(at(0.28, -0.24, 0.82), at(0.28, 0.24, 0.82), 0.018, STEEL, 4); break;
    case 5: { const n = 10, q = (i: number, r: number, y: number) => at(Math.cos((i / n) * 6.2832) * r, Math.sin((i / n) * 6.2832) * r, y); for (let i = 0; i < n; i++) { kit.board([q(i, 1.15, 0.28), q(i + 1, 1.15, 0.28), at(0, 0, 0.28), at(0, 0, 0.28)], bright); kit.board([q(i, 1.15, 0.12), q(i + 1, 1.15, 0.12), q(i + 1, 1.15, 0.28), q(i, 1.15, 0.28)], board); if (i % 2) kit.bar(q(i, 1.05, 0.28), q(i, 0.3, 0.95), 0.02, STEEL, 4); } break; }
    case 6: { const n = 8; for (const [v, h] of [[-1.5, 1.7], [0, 2.2], [1.5, 1.7]]) for (let i = 0; i < n; i++) { const q = (j: number) => { const t = (j / n) * Math.PI; return at(Math.cos(t) * 1.3, v, Math.sin(t) * h); }; kit.bar(q(i), q(i + 1), 0.055, v ? bright : board, 5); } break; }
    case 7: { const e = 1.6; box(kit, flat(at, 0, 0, e, e), base - 0.05, base + 0.12, SAND); for (const [u, v, a, b] of [[0, -e, e, 0.08], [0, e, e, 0.08], [-e, 0, 0.08, e], [e, 0, 0.08, e]]) box(kit, flat(at, u, v, a, b), base - 0.05, base + 0.26, WOOD); }
  }
}

/** The place of a seat's chains where they hang from the beam, swung out by `by` radians. */
export function hang(m: THREE.Matrix4, s: { x: number; z: number; a: number }, seat: number, by: number, ground: number) { const u = SWING.seats[seat], c = Math.cos(s.a), n = Math.sin(s.a), k = Math.cos(by), j = Math.sin(by); return m.set(c, n * j, n * k, s.x + u * c, 0, k, -j, ground + SWING.top, -n, c * j, c * k, s.z - u * n, 0, 0, 0, 1); }
function dock(far: Kit, r: number[]) {
  const y = r[0] / 100 + (r[1] ? 0.45 : 0.75), c = r[2] ? CONCRETE : PLANK, q: [number, number][] = []; for (let i = 3; i + 1 < r.length; i += 2) q.push([r[i] / 10, r[i + 1] / 10]); if (q.length < 3) return;
  for (const [i, j, k] of THREE.ShapeUtils.triangulateShape(q.map(([x, z]) => new THREE.Vector2(x, z)), [])) { const p = (n: number): P3 => [q[n][0], y, q[n][1]]; far.board([p(i), p(j), p(k), p(k)], c); }
  let s = 0; q.forEach(([x, z], i) => { const [a, b] = q[(i + 1) % q.length], l = Math.hypot(a - x, b - z), low = y - 0.38; far.board([[x, low, z], [a, low, b], [a, y, b], [x, y, z]], c.map((v) => v * 0.6) as RGB); for (const every = r[1] ? 14 : 5; s < l; s += every) { const u = x + ((a - x) * s) / l, v = z + ((b - z) * s) / l; far.bar([u, r[0] / 100 - 1, v], [u, y + (r[1] ? 1.1 : 0.05), v], 0.11, r[1] ? STEEL : WOOD, 5); } s -= l; });
}
function table(kit: Kit, x: number, z: number, u: [number, number], y: number) { const at: At = (a, b, h) => [x + u[0] * a - u[1] * b, y + h, z + u[1] * a + u[0] * b]; box(kit, flat(at, 0, 0, 0.9, 0.36), y + 0.7, y + 0.75, PLANK); for (const e of [-0.68, 0.68]) box(kit, flat(at, 0, e, 0.9, 0.13), y + 0.41, y + 0.45, PLANK); for (const a of [-0.6, 0.6]) { for (const e of [-1, 1]) kit.bar(at(a, e * 0.62, 0), at(a, e * 0.2, 0.7), 0.03, STEEL, 4); kit.bar(at(a, -0.7, 0.4), at(a, 0.7, 0.4), 0.025, STEEL, 4); } }
export function shelter(far: Kit, near: Kit, r: number[], up: Up, posts: boolean) {
  const c = [0, 1, 2, 3].map((i): [number, number] => [r[4 + i * 2] / 10, r[5 + i * 2] / 10]), l = (i: number) => Math.hypot(c[(i + 1) % 4][0] - c[i][0], c[(i + 1) % 4][1] - c[i][1]), q = l(0) >= l(1) ? c : [c[1], c[2], c[3], c[0]], L = Math.max(l(0), l(1)), W = Math.min(l(0), l(1)), mid: [number, number] = [(q[0][0] + q[2][0]) / 2, (q[0][1] + q[2][1]) / 2];
  const u: [number, number] = [(q[1][0] - q[0][0]) / (L || 1), (q[1][1] - q[0][1]) / (L || 1)], v = [(q[3][0] - q[0][0]) / (W || 1), (q[3][1] - q[0][1]) / (W || 1)], wet = r[3] === 2, p = (a: number, b: number): [number, number] => [mid[0] + u[0] * a + v[0] * b, mid[1] + u[1] * a + v[1] * b], ground: Up = wet ? () => r[1] / 100 : up, top = (r[1] < 0 ? up(...mid) : r[1] / 100) + r[0] / 10, tone = wet || Math.round(L * 10) % 3 === 0 ? STEEL : WOOD, inset = wet ? 0.25 : 0.55;
  if (posts) { const n = Math.max(1, Math.round((L - 2 * inset) / (wet ? 6 : 4.6))); for (let i = 0; i <= n; i++) for (const e of [-1, 1]) { const [x, z] = p(((i / n) * 2 - 1) * (L / 2 - inset), e * (W / 2 - inset)); far.bar([x, ground(x, z) - (wet ? 1 : 0.1), z], [x, top - 0.12, z], wet ? 0.08 : 0.1, tone, 6); } return; }
  if (r[3] === 1) { const a = L / 2 + 0.2, b = W / 2 + 0.2, e: RGB = [0.24, 0.2, 0.16], P = (i: number, j: number, h: number): P3 => { const [x, z] = p(i, j); return [x, top + h, z]; }, h = Math.min(1.5, W * 0.22); for (const s of [-1, 1]) { far.board([P(-a, s * b, -0.05), P(a, s * b, -0.05), P(a, 0, h), P(-a, 0, h)], e); far.board([P(s * a, -b, -0.05), P(s * a, b, -0.05), P(s * a, 0, h), P(s * a, 0, h)], WOOD); } }
  if (wet) return; const I = Math.max(1, Math.ceil(L / 3)), J = Math.max(1, Math.ceil(W / 3)), g = (i: number, j: number): P3 => { const [x, z] = p((i / I - 0.5) * (L - 0.3), (j / J - 0.5) * (W - 0.3)); return [x, up(x, z) + 0.07, z]; }; for (let i = 0; i < I; i++) for (let j = 0; j < J; j++) far.board([g(i, j), g(i + 1, j), g(i + 1, j + 1), g(i, j + 1)], CONCRETE);
  const rows = W > 6.5 ? 2 : 1, per = Math.max(1, Math.min(Math.ceil(r[2] / rows), Math.floor((L - 1.4) / 2.6))); if (r[2]) for (let i = 0; i < per; i++) for (let j = 0; j < rows; j++) { const [x, z] = p(((i + 0.5) / per - 0.5) * (L - 1.2), rows > 1 ? (j - 0.5) * W * 0.46 : 0); table(near, x, z, u, up(x, z) + 0.07); }
}

export const NAMES = ['Play structure', 'Swings', 'Slide', 'Climber', 'Spring rider', 'Spinner', 'Splash pad', 'Sandbox'], /** what each row of equipment starts after */ HEAD = 5;
export const playName = (r: PlayRow) => r[3] || 'Playground';
/** The rows of a playground's card. */
export function playRows(r: PlayRow, metric: boolean): [string, string][] {
  const d = String(r[2]), have = new Map<string, number>(); for (let i = HEAD; i < r.length; i += 4) { const n = NAMES[r[i] as number]; have.set(n, (have.get(n) ?? 0) + 1); } const list = [...have].map(([n, k]) => (k > 1 ? `${n} (${k})` : n)).join(', ');
  return [['Size', metric ? `About ${r[4]} m²` : `About ${(Math.round((r[4] * 10.764) / 100) * 100).toLocaleString('en-US')} sq ft, as mapped`], ...(r[1] ? [['Equipment', list] as [string, string]] : []), ['Drawing', r[1] ? 'The equipment is mapped; its size and colors are the usual ones' : 'The equipment drawn is a usual set. What is really here is not on the map'], ['Last updated', `${new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6))).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' })}, on OpenStreetMap`]];
}

const /** side of a square of the map that is put together at once, metres */ SQUARE = 400, /** how far off docks and roofs are still seen, and the smaller things */ FAR = 2600, NEAR = 700, KEPT = 90;
/** small things are put together this much before they come into sight, metres: not for every square in view, as a flight passes many that it never comes near */ const AHEAD = 300;
type Thing = { far?: (far: Kit, up: Up) => void; /** the posts of a roof that is a building of the map: they stay when the layer is off, or it would hang in the air */ kept?: (kit: Kit, up: Up) => void; near?: (near: Kit, up: Up) => void }; interface Built { kept: THREE.Mesh | null; far: THREE.Mesh | null; /** not there until someone is near */ near?: THREE.Mesh | null; net?: THREE.Mesh | null; used: number }
export class Parkland {
  group = new THREE.Group(); private squares = new Map<string, Thing[]>(); private built = new Map<string, Built>(); private frame = 0; private mats: THREE.ShaderMaterial[] | null = null; private shade: THREE.Material | null = null; private file: ParklandFile | null = null; private grounds: { r: PlayRow; x: number; z: number; reach: number }[] = [];
  /** how far a seat is swung out now, in radians, by the playground, the piece in its row and the seat; people.ts knows who sits there */ sways: (id: number, at: number, seat: number) => number = () => 0; private swings: { id: number; i: number; x: number; z: number; a: number }[] = []; private seats: Batch | null = null; private M = new THREE.Matrix4(); private white = new THREE.Color(1, 1, 1);
  constructor(private en: Engine, private on: () => boolean) { this.group.visible = false; en.scene.add(this.group); }
  load(f: ParklandFile) {
    this.file = f; const put = (x: number, z: number, t: Thing) => { const k = `${Math.floor(x / 10 / SQUARE)},${Math.floor(z / 10 / SQUARE)}`, l = this.squares.get(k); if (l) l.push(t); else this.squares.set(k, [t]); };
    for (const b of f.bars) put(b[2], b[3], { near: (kit, up) => { const q: [number, number][] = []; for (let i = 2; i + 1 < b.length; i += 2) q.push([b[i] / 10, b[i + 1] / 10]); fence(kit, b[0], q, up, b[1] / 10); } });
    for (const d of f.decks) put(d[3], d[4], { far: (kit) => dock(kit, d) }); for (const r of f.roofs) put(r[4], r[5], { far: (kit, up) => { const none = new Kit(); shelter(kit, none, r, up, false); if (r[3] === 1) shelter(kit, none, r, up, true); }, ...(r[2] && r[3] !== 2 ? { near: (kit: Kit, up: Up) => shelter(new Kit(), kit, r, up, false) } : {}), ...(r[3] === 1 ? {} : { kept: (kit: Kit, up: Up) => shelter(kit, kit, r, up, true) }) });
    for (const r of f.play) { let x = 0, z = 0, n = 0; for (let i = HEAD; i < r.length; i += 4) { const [k, a, b, t] = r.slice(i, i + 4) as number[]; put(a, b, { near: (kit, up) => piece(kit, k, a / 10, b / 10, t, r[0], up) }); if (k === 1) this.swings.push({ id: r[0], i, x: a / 10, z: b / 10, a: (t * Math.PI) / 180 }); x += a / 10; z += b / 10; n++; } this.grounds.push({ r, x: x / n, z: z / n, reach: Math.sqrt(r[4] / Math.PI) + 4 }); }
  }
  /** The playgrounds around a place, for the sounds. */
  near(x: number, z: number, r: number) { return this.on() ? this.grounds.filter((g) => Math.abs(g.x - x) < r && Math.abs(g.z - z) < r).map((g) => ({ id: g.r[0], x: g.x, z: g.z })) : []; }
  /** The playground at a point of the map, while they are drawn: near its middle, or near any of its equipment, as some are long and bent. */
  at(x: number, z: number) { if (!this.group.visible || !this.on()) return null; let best: PlayRow | null = null, d = Infinity; for (const g of this.grounds) { let l = Math.hypot(g.x - x, g.z - z) / g.reach; if (l < 4) for (let i = HEAD; i < g.r.length; i += 4) l = Math.min(l, Math.hypot((g.r[i + 1] as number) / 10 - x, (g.r[i + 2] as number) / 10 - z) / 7); if (l < 1 && l < d) { best = g.r; d = l; } } return best; }
  /** The seats of the swings near by, each on its chains. */
  private sway(on: boolean) {
    const p = this.en.rig.pose, r = Math.min(420, p.dist * 1.4 + 60); if (on && this.en.mpp < 0.25 * this.en.city.more) for (const s of this.swings) if (Math.abs(s.x - p.x) < r && Math.abs(s.z - p.z) < r) { this.seats ??= new Batch(new B().bar(-0.22, [-SWING.chain, 0], [0, 0], 0.02, 0.02, '#8d9092').bar(0.22, [-SWING.chain, 0], [0, 0], 0.02, 0.02, '#8d9092').box(0, -SWING.chain - 0.03, 0, 0.46, 0.03, 0.17, '#26272a').build(), false, this.group, (o) => this.en.casters.push(o)); SWING.seats.forEach((_, n) => { hang(this.M, s, n, this.sways(s.id, s.i, n), this.en.city.height(s.x, s.z)); this.seats!.add(this.M, this.white, -1, 0); }); }
    this.seats?.flush();
  }
  private up: Up = (x, z) => this.en.city.height(x, z);
  private mesh(which: number, order: number, g: THREE.BufferGeometry) { this.mats ??= gear(); if (!g.index?.count) return null; lean(g); const o = new THREE.Mesh(g, this.mats[which]); o.renderOrder = order; o.matrixAutoUpdate = false; o.visible = false; this.group.add(o); return o; }
  private make(l: Thing[]): Built { const far = new Kit(), kept = new Kit(); for (const t of l) { t.kept?.(kept, this.up); t.far?.(far, this.up); } return { kept: this.mesh(0, 7, packed(kept)), far: this.mesh(0, 7, packed(far)), used: this.frame }; }
  /** The small things of a square, for who comes near. */
  private fill(b: Built, l: Thing[]) {
    const near = new Kit(); for (const t of l) t.near?.(near, this.up); const web = new THREE.BufferGeometry(); web.setAttribute('position', new THREE.Float32BufferAttribute(near.net, 3)); web.setAttribute('weave', new THREE.Float32BufferAttribute(near.uv, 4)); web.setIndex(near.nidx);
    const small = this.mesh(0, 7, packed(near)); if (small) { small.userData.depth = this.shade ??= kitShade(); this.en.casters.push(small); }
    b.near = small; b.net = this.mesh(1, 9, web);
  }
  update() {
    this.frame++; const on = this.on(), show = !!this.file && this.en.rig.pose.dist < FAR * 1.4 && !!this.en.city.heightData; this.group.visible = show; if (!show) return; this.sway(on);
    const e = this.en.rig.cam.position, f = this.en.rig.pose, end = performance.now() + 3, close: [number, string][] = [];
    for (let i = Math.floor((f.x - FAR) / SQUARE); i <= Math.floor((f.x + FAR) / SQUARE); i++) for (let j = Math.floor((f.z - FAR) / SQUARE); j <= Math.floor((f.z + FAR) / SQUARE); j++) { const k = `${i},${j}`; if (this.squares.has(k)) close.push([Math.hypot((i + 0.5) * SQUARE - e.x, e.y, (j + 0.5) * SQUARE - e.z), k]); }
    close.sort((a, b) => a[0] - b[0]); for (const b of this.built.values()) for (const m of [b.kept, b.far, b.near, b.net]) if (m) m.visible = false;
    for (const [d, k] of close) { if (d > FAR + SQUARE) break; let b = this.built.get(k); if (!b) { if (performance.now() > end) continue; b = this.make(this.squares.get(k)!); this.built.set(k, b); } b.used = this.frame; const g = on && d < NEAR + SQUARE * 0.7; if (b.near === undefined && on && d < NEAR + SQUARE * 0.7 + AHEAD && performance.now() < end) this.fill(b, this.squares.get(k)!); if (b.kept) b.kept.visible = true; if (b.far) b.far.visible = on; if (b.near) b.near.visible = g; if (b.net) b.net.visible = g; }
    const most = this.en.keeps(KEPT); if (this.built.size > most) for (const [k, b] of [...this.built].sort((a, c) => a[1].used - c[1].used).slice(0, this.built.size - most)) { if (b.used === this.frame) break; const cast = b.near ? this.en.casters.indexOf(b.near) : -1; if (cast >= 0) this.en.casters.splice(cast, 1); for (const m of [b.kept, b.far, b.near, b.net]) if (m) { this.group.remove(m); m.geometry.dispose(); } this.built.delete(k); }
  }
}
