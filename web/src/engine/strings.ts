/** Where the bulbs of decor.ts hang. Apart from it, as the tile worker does this and needs no graphics. */
/** Metres between bulbs, and how many of the strings' bulbs are drawn at each step back: every one, every 2nd, 4th, 8th. */
const GAP = 0.7, /** taller than this, in metres, a building in a fully lit place keeps to one colour */ TOWER = 16;
export interface Strings { /** x, y, z in 1/16 m, and a number per bulb: house * 128 + place along the string, or that less 32768 where every building is lit, the house then odd if it is a tower */ at: Int16Array; /** how many bulbs the coarsest level has, and the finer ones on top of it */ upto: [number, number, number, number] }
/** A number from 0 to 255 for each string, the same for all of one house. Lots repeat over a tile, and those of the lit houses are few, so houses that only share a
 * lot are told apart by where they stand: strings of one lot that lie close together are one house. */
export function houses(l: { x: number; z: number; long: number; lot: number }[]): number[] {
  const of = l.map((_, i) => i), root = (i: number): number => { while (of[i] !== i) i = of[i] = of[of[i]]; return i; }, lots = new Map<number, number[]>();
  l.forEach((s, i) => { const same = lots.get(s.lot) ?? []; for (const j of same) if (Math.hypot(s.x - l[j].x, s.z - l[j].z) < 6 + (s.long + l[j].long) / 2) { const u = root(i), v = root(j); if (u !== v) of[Math.max(u, v)] = Math.min(u, v); } same.push(i); lots.set(s.lot, same); });
  return l.map((_, i) => { const s = l[root(i)], u = Math.sin(s.x * 12.9898 + s.z * 78.233 + s.lot) * 43758.5453; return Math.floor((u - Math.floor(u)) * 256); });
}
/** Lights for a tile's buildings. `p` rows of 4 (position in 1/16 m, height above the foot), `a` rows of 4 (style, lot, height, tint), `i` triangles.
 * `share` of the houses take part; `all` says whether a point of the tile lies where every building does. */
export function strings(p: Int16Array, a: Uint8Array, i: ArrayLike<number>, share: number, all: (x: number, z: number) => boolean): Strings {
  const lot = (r: number) => ((r * 73 + 41) % 256) / 256, verts = new Map<number, number>(), edge = new Map<number, number>(), where: number[] = [], lit: boolean[] = [];
  const id = (v: number) => { const c = (p[v * 4] + 32768) * 4294967296 + (p[v * 4 + 1] + 32768) * 65536 + p[v * 4 + 2] + 32768; let n = verts.get(c); if (n === undefined) { verts.set(c, (n = where.length)); where.push(v); } return n; };
  for (let t = 0; t + 2 < i.length; t += 3) {
    const A = i[t], B = i[t + 1], C = i[t + 2], style = a[A * 4], tall = a[A * 4 + 2]; if (style === 8 || style === 6) continue;
    const every = all(p[A * 4] / 16, p[A * 4 + 2] / 16); if (!every && (tall > 12 || style > 3 || lot(a[A * 4 + 1]) >= share)) continue;
    const ux = p[B * 4] - p[A * 4], uy = p[B * 4 + 1] - p[A * 4 + 1], uz = p[B * 4 + 2] - p[A * 4 + 2], vx = p[C * 4] - p[A * 4], vy = p[C * 4 + 1] - p[A * 4 + 1], vz = p[C * 4 + 2] - p[A * 4 + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, len = Math.hypot(nx, ny, nz); if (!len) continue; const side = Math.abs(ny) / len > 0.32 ? 1 : 2; // roof or wall
    const v = [id(A), id(B), id(C)]; if (every) for (const q of v) lit[q] = true; for (let k = 0; k < 3; k++) { const q = v[k], r = v[(k + 1) % 3], e = q < r ? q * 1048576 + r : r * 1048576 + q; edge.set(e, (edge.get(e) ?? 0) | side); }
  }
  const by: number[][] = [[], [], [], []], hung: { q: number; r: number; d: number[]; n: number; one: boolean; long: number; x: number; z: number; lot: number }[] = [];
  for (const [e, sides] of edge) {
    if (sides !== 3) continue; const one = lit[Math.floor(e / 1048576)], q = where[Math.floor(e / 1048576)], r = where[e % 1048576]; if (p[q * 4 + 3] < 24 && p[r * 4 + 3] < 24) continue; // not the foot of a wall
    const d = [0, 1, 2].map((k) => p[r * 4 + k] - p[q * 4 + k]), long = Math.hypot(...d) / 16, n = Math.floor(long / GAP); if (n < 2) continue; hung.push({ q, r, d, n, one, long, x: (p[q * 4] + d[0] / 2) / 16, z: (p[q * 4 + 2] + d[2] / 2) / 16, lot: a[q * 4 + 1] });
  }
  const number = houses(hung);
  for (const [i, { q, d, n, one }] of hung.entries()) {
    const house = one ? (a[q * 4 + 1] & 254) | (a[q * 4 + 2] > TOWER ? 1 : 0) : number[i];
    for (let k = 0; k <= n; k++) by[k % 8 === 0 ? 0 : k % 4 === 0 ? 1 : k % 2 === 0 ? 2 : 3].push(p[q * 4] + (d[0] * k) / n, p[q * 4 + 1] + (d[1] * k) / n + 2, p[q * 4 + 2] + (d[2] * k) / n, house * 128 + (k % 128) - (one ? 32768 : 0));
  }
  let sum = 0; const upto = by.map((b) => (sum += b.length / 4)) as Strings['upto']; return { at: new Int16Array(by.flat()), upto };
}

/** Metres from a lit eave within which a tree counts as standing in that yard; up to this height, in metres, a tree has its crown wrapped, a taller one its trunk and first limbs. */
const YARD = 9, SMALL = 7, /** bulbs to a tree at most */ MOST = 150;
/** Lights wound round some of the trees beside houses that have them, in the house's own colours. `t` rows of 4 (foot in 1/16 m, height in 1/10 m),
 * `crown` a radius per tree in 1/10 m if known, `houses` the strings already hung. Which trees is drawn by lot: `share` of those near enough. */
export function wound(t: Int16Array, crown: Uint8Array | undefined, houses: Strings, share: number): Strings {
  const near = new Map<number, number[]>(), cell = (x: number, z: number) => Math.floor(x / YARD) * 4096 + Math.floor(z / YARD), H = houses.at, by: number[][] = [[], [], [], []];
  for (let k = 0; k < houses.upto[1]; k++) { if (H[k * 4 + 3] < 0) continue; /* not where every building is lit */ const c = cell(H[k * 4] / 16, H[k * 4 + 2] / 16), l = near.get(c); if (l) l.push(k); else near.set(c, [k]); }
  for (let i = 0; i < t.length; i += 4) {
    const x = t[i] / 16, y = t[i + 1] / 16, z = t[i + 2] / 16, h = t[i + 3] / 10; if (h < 2 || h > 18) continue;
    const u = Math.sin(t[i] * 12.9898 + t[i + 2] * 78.233) * 43758.5453; if (u - Math.floor(u) >= share) continue;
    let best = YARD * YARD, house = -1; for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const k of near.get(cell(x + a * YARD, z + b * YARD)) ?? []) { const d = (H[k * 4] / 16 - x) ** 2 + (H[k * 4 + 2] / 16 - z) ** 2; if (d < best) { best = d; house = H[k * 4 + 3] >> 7; } }
    if (house < 0) continue;
    const small = h <= SMALL, wide = Math.min(h * 0.36, crown?.[i / 4] ? crown[i / 4] / 10 : h * 0.35), low = small ? h * 0.16 : 0.5, high = small ? h * 0.98 : Math.min(7, h * 0.45);
    // the turns lie as far apart as the bulbs along them, or farther where a tree would take too many
    const gap = small ? Math.max(0.75, Math.sqrt((Math.PI * wide * (high - low)) / MOST)) : 0.75;
    let g = 0, k = 0; for (let at = low; at < high; k++) {
      const r = small ? 0.1 + wide * 0.9 * (1 - (at - low) / (high - low)) : 0.14 + h * 0.012;
      by[k % 8 === 0 ? 0 : k % 4 === 0 ? 1 : k % 2 === 0 ? 2 : 3].push((x + Math.cos(g) * r) * 16, (y + at) * 16, (z + Math.sin(g) * r) * 16, house * 128 + (k % 128)); const turn = Math.min(2.1, gap / r); g += turn; at += small ? (gap * turn) / (2 * Math.PI) : 0.34;
    }
  }
  let sum = 0; const upto = by.map((b) => (sum += b.length / 4)) as Strings['upto']; return { at: new Int16Array(by.flat()), upto };
}
