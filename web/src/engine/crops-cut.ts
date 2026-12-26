/** The fields of a tile, cut out of its ground: apart from crops.ts, as the tile worker does it without three.js. */
/** What a tile keeps of its fields: corners as in the tile (place, then ground, turn, kind, own number) and triangles. */
export interface Fields { p: Int16Array; a: Uint8Array; i: Uint32Array }
/** The field triangles of a tile's ground, apart. */
export function fieldsOf(op: Int16Array, oa: Uint8Array, oi: Uint16Array | Uint32Array): Fields | null {
  const at = new Map<number, number>(), i: number[] = [];
  for (let k = 0; k + 2 < oi.length; k += 3) { const v = oi[k] * 4; if (oa[v] !== 3 || !oa[v + 2]) continue; for (let c = 0; c < 3; c++) { const o = oi[k + c]; let n = at.get(o); if (n === undefined) at.set(o, (n = at.size)); i.push(n); } }
  if (!i.length) return null; const p = new Int16Array(at.size * 4), a = new Uint8Array(at.size * 4); for (const [o, n] of at) for (let c = 0; c < 4; c++) { p[n * 4 + c] = op[o * 4 + c]; a[n * 4 + c] = oa[o * 4 + c]; } return { p, a, i: Uint32Array.from(i) };
}
/** The field at a place in a tile, in the tile's own sixteenths of a metre. */
export function fieldIn(f: Fields, x: number, z: number): { kind: number; num: number } | null {
  const { p, a, i } = f; for (let k = i.length - 3; k >= 0; k -= 3) { const A = i[k] * 4, B = i[k + 1] * 4, C = i[k + 2] * 4, s = (u: number, v: number) => (p[v] - p[u]) * (z - p[u + 2]) - (p[v + 2] - p[u + 2]) * (x - p[u]), q = s(A, B), r = s(B, C), t = s(C, A); if ((q >= 0 && r >= 0 && t >= 0) || (q <= 0 && r <= 0 && t <= 0)) return { kind: a[A + 2], num: a[A + 3] }; }
  return null;
}
