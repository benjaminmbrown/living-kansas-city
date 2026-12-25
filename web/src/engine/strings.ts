/** Where the bulbs of decor.ts hang. Apart from it, as the tile worker does this and needs no graphics. */
/** Metres between bulbs, and how many of the strings' bulbs are drawn at each step back: every one, every 2nd, 4th, 8th. */
const GAP = 0.7, /** taller than this, in metres, a building in a fully lit place keeps to one colour */ TOWER = 16;
export interface Strings { /** x, y, z in 1/16 m, and a number per bulb: house * 128 + place along the string, or that less 32768 where every building is lit, the house then odd if it is a tower */ at: Int16Array; /** how many bulbs the coarsest level has, and the finer ones on top of it */ upto: [number, number, number, number] }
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
  const by: number[][] = [[], [], [], []];
  for (const [e, sides] of edge) {
    if (sides !== 3) continue; const one = lit[Math.floor(e / 1048576)], q = where[Math.floor(e / 1048576)], r = where[e % 1048576]; if (p[q * 4 + 3] < 24 && p[r * 4 + 3] < 24) continue; // not the foot of a wall
    const d = [0, 1, 2].map((k) => p[r * 4 + k] - p[q * 4 + k]), long = Math.hypot(...d) / 16, n = Math.floor(long / GAP), house = one ? (a[q * 4 + 1] & 254) | (a[q * 4 + 2] > TOWER ? 1 : 0) : a[q * 4 + 1]; if (n < 2) continue;
    for (let k = 0; k <= n; k++) by[k % 8 === 0 ? 0 : k % 4 === 0 ? 1 : k % 2 === 0 ? 2 : 3].push(p[q * 4] + (d[0] * k) / n, p[q * 4 + 1] + (d[1] * k) / n + 2, p[q * 4 + 2] + (d[2] * k) / n, house * 128 + (k % 128) - (one ? 32768 : 0));
  }
  let sum = 0; const upto = by.map((b) => (sum += b.length / 4)) as Strings['upto']; return { at: new Int16Array(by.flat()), upto };
}
