/**
 * Outside lights of houses: where they hang. A light is on a wall, not all round the building, and most often on the wall that faces the
 * street. Nobody publishes who has one on, so which houses do, and on which sides, is drawn by lot; the walls and the streets are the real
 * ones. The tile worker reads both from the tiles; the two are put together at night only. Metres in the tile's own frame throughout.
 */
const STREET = 30, AVENUE = 31, /** how far off a street still counts as the one a house faces */ FACES = 80;
const /** share of the houses with a light on in the evening; see homeLight in lamps.ts */ SHARE = 0.4;

/** The edges of streets, rows of [x0, z0, x1, z1]. `p` rows of 4 in 1/16 m, `a` rows of 4 [material, place across 0 to 255, …], `i` triangles: a ribbon has one long side in each. */
export function streetsOf(p: Int16Array, a: Uint8Array, i: ArrayLike<number>): Float32Array {
  const out: number[] = [];
  for (let t = 0; t + 2 < i.length; t += 3) {
    const m = a[i[t] * 4]; if (m !== STREET && m !== AVENUE) continue;
    for (let k = 0; k < 3; k++) { const q = i[t + k], r = i[t + ((k + 1) % 3)], s = a[q * 4 + 1]; if (s !== a[r * 4 + 1] || Math.abs(s - 127.5) < 60) continue; out.push(p[q * 4] / 16, p[q * 4 + 2] / 16, p[r * 4] / 16, p[r * 4 + 2] / 16); break; }
  }
  return new Float32Array(out);
}
/** The feet of the walls of low buildings, rows of [x0, z0, x1, z1, y, normal x, normal z]. `p` rows of 4 (position in 1/16 m, height above the foot), `a` rows of 4 (style, lot, height, tint). */
export function wallsOf(p: Int16Array, a: Uint8Array, i: ArrayLike<number>): Float32Array {
  const out: number[] = [];
  for (let t = 0; t + 2 < i.length; t += 3) {
    const v = [i[t], i[t + 1], i[t + 2]]; if (a[v[0] * 4 + 2] > 24) continue; const foot = v.filter((q) => p[q * 4 + 3] < 8); if (foot.length !== 2) continue;
    const P = v.map((q) => [p[q * 4] / 16, p[q * 4 + 1] / 16, p[q * 4 + 2] / 16]), [A, B, C] = P, u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    const nx = u[1] * w[2] - u[2] * w[1], ny = u[2] * w[0] - u[0] * w[2], nz = u[0] * w[1] - u[1] * w[0], n = Math.hypot(nx, nz); if (!n || Math.abs(ny) > n * 0.3) continue;
    const F = foot.map((q) => P[v.indexOf(q)]); if (Math.hypot(F[1][0] - F[0][0], F[1][2] - F[0][2]) < 2) continue; out.push(F[0][0], F[0][2], F[1][0], F[1][2], Math.min(F[0][1], F[1][1]), nx / n, nz / n);
  }
  return new Float32Array(out);
}
const lot = (x: number, z: number, k: number) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
/** The way from a point to the nearest street, as a unit vector, or null with none near. */
export function facing(x: number, z: number, streets: Float32Array, /** only these pieces, by where they begin in `streets` */ only?: number[]): [number, number] | null {
  let best = FACES * FACES, dx = 0, dz = 0;
  for (let i = 0, n = only ? only.length : streets.length >> 2; i < n; i++) {
    const k = only ? only[i] : i * 4;
    const ax = streets[k], az = streets[k + 1], ux = streets[k + 2] - ax, uz = streets[k + 3] - az, t = Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz || 1))), ex = ax + ux * t - x, ez = az + uz * t - z, d = ex * ex + ez * ez; if (d < best) { best = d; dx = ex; dz = ez; }
  }
  const n = Math.hypot(dx, dz); return best < FACES * FACES && n > 0 ? [dx / n, dz / n] : null;
}
/** What `porches` needs of a tile, as it goes to the tile worker. */ export interface PorchJob { info: Int16Array; walls: Float32Array; streets: Float32Array }
export type Side = 'front' | 'back' | 'left' | 'right';
/** Which sides of a house have a light, by a number from 0 to 1: seven in ten only the front, some the back as well, a few one other side, a few all round. */
export function sidesLit(n: number): Side[] { return n < 0.7 ? ['front'] : n < 0.82 ? ['front', 'back'] : n < 0.88 ? ['back'] : n < 0.91 ? ['left'] : n < 0.94 ? ['right'] : ['front', 'back', 'left', 'right']; }
/** The pieces of street that can be the nearest to a house in each square as wide as a house looks for one. */
export function streetsBy(streets: Float32Array): (x: number, z: number) => number[] {
  const m = new Map<number, number[]>(), at = (i: number, j: number) => i * 4096 + j, c = (v: number) => Math.floor(v / FACES), none: number[] = [];
  for (let k = 0; k + 3 < streets.length; k += 4) { const a = streets[k], b = streets[k + 2], e = streets[k + 1], f = streets[k + 3]; for (let i = c(Math.min(a, b) - FACES); i <= c(Math.max(a, b) + FACES); i++) for (let j = c(Math.min(e, f) - FACES); j <= c(Math.max(e, f) + FACES); j++) { const l = m.get(at(i, j)); if (l) l.push(k); else m.set(at(i, j), [k]); } }
  return (x, z) => m.get(at(c(x), c(z))) ?? none;
}
/** Pools of light for a tile's houses as glow.ts takes them. `info` rows of 7: x0, z1, x1, z1, base, top, name, in quarter metres. The kind of each is 0 less the number of its house, 0 to 1. */
export function porches(info: Int16Array, walls: Float32Array, streets: Float32Array): { rows: Float32Array; kinds: Float32Array } {
  const C = 32, near = new Map<number, number[]>(), cell = (x: number, z: number) => Math.floor(x / C) * 4096 + Math.floor(z / C), rows: number[] = [], kinds: number[] = [], beside = streetsBy(streets);
  for (let w = 0; w + 6 < walls.length; w += 7) { const c = cell((walls[w] + walls[w + 2]) / 2, (walls[w + 1] + walls[w + 3]) / 2), l = near.get(c); if (l) l.push(w); else near.set(c, [w]); }
  for (let k = 0; k + 6 < info.length; k += 7) {
    const x0 = info[k] / 4, z1 = -info[k + 1] / 4, x1 = info[k + 2] / 4, z0 = -info[k + 3] / 4, X0 = Math.min(x0, x1), X1 = Math.max(x0, x1), Z0 = Math.min(z0, z1), Z1 = Math.max(z0, z1), y = info[k + 4] / 4;
    if (X1 - X0 < 6 || Z1 - Z0 < 6 || X1 - X0 > 60 || Z1 - Z0 > 60 || info[k + 5] / 4 - y > 24) continue; // a shed has none, and a big building's light is in its windows
    const x = (X0 + X1) / 2, z = (Z0 + Z1) / 2, house = lot(x, z, 1), own = (house * 53.7) % 1; if (own >= SHARE) continue;
    const mine: number[] = []; for (let a = Math.floor(X0 / C); a <= Math.floor(X1 / C); a++) for (let b = Math.floor(Z0 / C); b <= Math.floor(Z1 / C); b++) for (const w of near.get(a * 4096 + b) ?? []) { const u = (walls[w] + walls[w + 2]) / 2, v = (walls[w + 1] + walls[w + 3]) / 2; if (u > X0 - 0.5 && u < X1 + 0.5 && v > Z0 - 0.5 && v < Z1 + 0.5 && Math.abs(walls[w + 4] - y) < 6) mine.push(w); }
    if (!mine.length) continue; const some = mine[Math.floor(lot(x, z, 2) * mine.length)], [fx, fz] = facing(x, z, streets, beside(x, z)) ?? [walls[some + 5], walls[some + 6]];
    const way: Record<Side, [number, number]> = { front: [fx, fz], back: [-fx, -fz], left: [fz, -fx], right: [-fz, fx] };
    for (const side of sidesLit(lot(x, z, 3))) {
      // the longest wall that looks that way, a wall counting for less the more it is turned from it
      let best = 0, at = -1; for (const w of mine) { const c = walls[w + 5] * way[side][0] + walls[w + 6] * way[side][1]; if (c < 0.5) continue; const s = c * c * c * Math.hypot(walls[w + 2] - walls[w], walls[w + 3] - walls[w + 1]); if (s > best) { best = s; at = w; } }
      if (at < 0) continue; const long = Math.hypot(walls[at + 2] - walls[at], walls[at + 3] - walls[at + 1]), n = Math.min(3, Math.max(1, Math.round(long / 18)));
      for (let j = 0; j < n; j++) { const t = n > 1 ? (j + 0.5) / n : 0.25 + 0.5 * lot(x, z, 4 + side.length); rows.push(walls[at] + (walls[at + 2] - walls[at]) * t + walls[at + 5] * 1.6, walls[at + 4], walls[at + 1] + (walls[at + 3] - walls[at + 1]) * t + walls[at + 6] * 1.6, 5 + 2 * lot(x, z, 9)); kinds.push(-house); }
    }
  }
  return { rows: new Float32Array(rows), kinds: new Float32Array(kinds) };
}
