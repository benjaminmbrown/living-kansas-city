/** The fields of a tile, cut out of its ground: apart from crops.ts, as the tile worker does it without three.js. */
/** What a tile keeps of its fields: corners as in the tile (place, then ground, turn, kind, own number) and triangles. */
export interface Fields { p: Int16Array; a: Uint8Array; i: Uint32Array; /** see coverOf() */ over?: Uint8Array }
/** The field triangles of a tile's ground, apart. */
export function fieldsOf(op: Int16Array, oa: Uint8Array, oi: Uint16Array | Uint32Array): Fields | null {
  const at = new Map<number, number>(), i: number[] = [];
  for (let k = 0; k + 2 < oi.length; k += 3) { const v = oi[k] * 4; if (oa[v] !== 3 || !oa[v + 2]) continue; for (let c = 0; c < 3; c++) { const o = oi[k + c]; let n = at.get(o); if (n === undefined) at.set(o, (n = at.size)); i.push(n); } }
  if (!i.length) return null; const p = new Int16Array(at.size * 4), a = new Uint8Array(at.size * 4); for (const [o, n] of at) for (let c = 0; c < 4; c++) { p[n * 4 + c] = op[o * 4 + c]; a[n * 4 + c] = oa[o * 4 + c]; } return { p, a, i: Uint32Array.from(i) };
}
/** Only the triangles that come near a box, in the tile's own sixteenths of a metre. */
export function fieldsNear(f: Fields, x0: number, z0: number, x1: number, z1: number): Fields {
  const { p, a, i } = f, out: number[] = []; for (let k = 0; k < i.length; k += 3) { const A = i[k] * 4, B = i[k + 1] * 4, C = i[k + 2] * 4; if (Math.max(p[A], p[B], p[C]) >= x0 && Math.min(p[A], p[B], p[C]) <= x1 && Math.max(p[A + 2], p[B + 2], p[C + 2]) >= z0 && Math.min(p[A + 2], p[B + 2], p[C + 2]) <= z1) out.push(i[k], i[k + 1], i[k + 2]); }
  return { p, a, i: Uint32Array.from(out), over: f.over };
}
/** The field at a place in a tile, in the tile's own sixteenths of a metre. */
export function fieldIn(f: Fields, x: number, z: number): { kind: number; num: number } | null {
  const { p, a, i, over } = f; if (over?.[Math.floor(z / 16 / FINE + ACROSS / 2) * ACROSS + Math.floor(x / 16 / FINE + ACROSS / 2)]) return null; for (let k = i.length - 3; k >= 0; k -= 3) { const A = i[k] * 4, B = i[k + 1] * 4, C = i[k + 2] * 4, s = (u: number, v: number) => (p[v] - p[u]) * (z - p[u + 2]) - (p[v + 2] - p[u + 2]) * (x - p[u]), q = s(A, B), r = s(B, C), t = s(C, A); if ((q >= 0 && r >= 0 && t >= 0) || (q <= 0 && r <= 0 && t <= 0)) return { kind: a[A + 2], num: a[A + 3] }; }
  return null;
}

/** Squares of coverOf() along a tile's side, and their size in metres. */
export const ACROSS = 500, FINE = 2;
/** Where something lies on top of the fields, so that nothing grows on it: roads, ponds, yards and plots of other ground that the map draws over a field. A byte to each square, 255 where it is covered; it reaches a
 * metre or so past the edge, as a verge does. Arguments as for fieldsOf(). */
export function coverOf(op: Int16Array, oa: Uint8Array, oi: Uint16Array | Uint32Array): Uint8Array {
  const out = new Uint8Array(ACROSS * ACROSS); let begun = false; const at = (v: number) => v / 16 / FINE + ACROSS / 2;
  for (let t = 0; t + 2 < oi.length; t += 3) {
    const A = oi[t] * 4, B = oi[t + 1] * 4, C = oi[t + 2] * 4, field = oa[A] === 3 && oa[A + 2] > 0; if (field) begun = true; else if (!begun) continue; // what is drawn before the first field lies under it
    const ax = at(op[A]), az = at(op[A + 2]), bx = at(op[B]), bz = at(op[B + 2]), cx = at(op[C]), cz = at(op[C + 2]), area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax); if (!area) continue;
    const g = field ? 0 : 0.6, s = Math.sign(area), lab = g * Math.hypot(bx - ax, bz - az), lbc = g * Math.hypot(cx - bx, cz - bz), lca = g * Math.hypot(ax - cx, az - cz), x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - g)), x1 = Math.min(ACROSS - 1, Math.floor(Math.max(ax, bx, cx) + g)), z0 = Math.max(0, Math.floor(Math.min(az, bz, cz) - g)), z1 = Math.min(ACROSS - 1, Math.floor(Math.max(az, bz, cz) + g));
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) { const X = x + 0.5, Z = z + 0.5; if (((bx - ax) * (Z - az) - (bz - az) * (X - ax)) * s >= -lab && ((cx - bx) * (Z - bz) - (cz - bz) * (X - bx)) * s >= -lbc && ((ax - cx) * (Z - cz) - (az - cz) * (X - cx)) * s >= -lca) out[z * ACROSS + x] = field ? 0 : 255; }
  }
  return out;
}
