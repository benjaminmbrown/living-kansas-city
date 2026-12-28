/**
 * The paved deck around a swimming pool, laid as a tile loads: map data has the water alone, which then lies in the grass like a puddle. How wide
 * a deck is goes by the size of the pool; it is a guess, as nobody maps it. In here, without the engine, as the tile worker does it.
 */
const POOL = 26, DECK = 17, SC = 16;
interface Ground { op?: Int16Array; oa?: Uint8Array; oi?: Uint16Array | Uint32Array }
/** How wide the deck of a pool of so many square metres is, in metres. */
export const wide = (area: number) => (area < 70 ? 1.1 : area < 150 ? 1.6 : area < 400 ? 3 : area < 900 ? 4 : 5.5);

export function decks(s: Ground, half = 500) {
  const { op, oa, oi } = s; if (!op || !oa || !oi) return; let from = oi.length, first = -1; const tris: number[] = [];
  for (let t = 0; t + 2 < oi.length; t += 3) { const m = oa[oi[t] * 4]; if (m >= POOL && first < 0) { first = t; from = t; } if (m === POOL) tris.push(t); } if (!tris.length) return;
  // corners in one place are one corner, and pieces that share one are one pool
  const key = (v: number) => `${op[v * 4]},${op[v * 4 + 2]}`, name = new Map<string, number>(), at: number[] = [], id = (v: number) => { const k = key(v); let n = name.get(k); if (n === undefined) { name.set(k, (n = at.length)); at.push(v); } return n; }, up: number[] = [], root = (n: number): number => { while (up[n] !== n) n = up[n] = up[up[n]]; return n; };
  const T = tris.map((t) => { const c = [id(oi[t]), id(oi[t + 1]), id(oi[t + 2])]; for (const n of c) up[n] ??= n; up[root(c[0])] = root(c[1]); up[root(c[1])] = root(c[2]); return c; }), pools = new Map<number, number[][]>(); for (const c of T) { const r = root(c[0]), l = pools.get(r); if (l) l.push(c); else pools.set(r, [c]); }
  const X = (n: number) => op[at[n] * 4] / SC, Y = (n: number) => op[at[n] * 4 + 1] / SC, Z = (n: number) => op[at[n] * 4 + 2] / SC, P: number[] = [], I: number[] = [], /** how far from the water, in 1/4 m */ W: number[] = [], base = op.length / 4;
  for (const l of pools.values()) {
    let area = 0; const edges = new Map<string, [number, number]>();
    for (let c of l) {
      const a = ((X(c[1]) - X(c[0])) * (Z(c[2]) - Z(c[0])) - (X(c[2]) - X(c[0])) * (Z(c[1]) - Z(c[0]))) / 2; if (a < 0) c = [c[0], c[2], c[1]]; area += Math.abs(a);
      for (let k = 0; k < 3; k++) { const p = c[k], q = c[(k + 1) % 3]; if (!edges.delete(`${q},${p}`)) edges.set(`${p},${q}`, [p, q]); } // what is left has water on one side only
    }
    if (area < 8) continue; const w = wide(area), next = new Map<number, number>(), rim = [...edges.values()]; for (const [p, q] of rim) next.set(p, q);
    // the ground goes on as it slopes under the pool
    const all = [...new Set(rim.flat())], n = all.length, mx = all.reduce((t, v) => t + X(v), 0) / n, mz = all.reduce((t, v) => t + Z(v), 0) / n, my = all.reduce((t, v) => t + Y(v), 0) / n; let xx = 1, zz = 1, xz = 0, xy = 0, zy = 0; for (const v of all) { const x = X(v) - mx, z = Z(v) - mz, y = Y(v) - my; xx += x * x; zz += z * z; xz += x * z; xy += x * y; zy += z * y; } const det = xx * zz - xz * xz || 1, sx = Math.max(-0.2, Math.min(0.2, (xy * zz - zy * xz) / det)), sz = Math.max(-0.2, Math.min(0.2, (zy * xx - xy * xz) / det));
    const put = (v: number, dx: number, dz: number) => { W.push(dx || dz ? Math.round(w * 4) : 0); P.push(Math.round((X(v) + dx) * SC), Math.round((Y(v) + dx * sx + dz * sz) * SC), Math.round((Z(v) + dz) * SC)); return base + P.length / 3 - 1; }, out = (p: number, q: number) => { const dx = X(q) - X(p), dz = Z(q) - Z(p), d = Math.hypot(dx, dz) || 1; return [(dz / d) * w, (-dx / d) * w]; };
    const cut = (p: number, q: number) => [X, Z].some((f) => Math.abs(f(p)) > half - 0.1 && Math.abs(f(p) - f(q)) < 0.1);
    for (const [p, q] of rim) {
      if (cut(p, q)) continue; // the pool goes on in the next tile
      const [ux, uz] = out(p, q), a = put(p, 0, 0), b = put(q, 0, 0), c = put(q, ux, uz), d = put(p, ux, uz); I.push(a, b, c, a, c, d);
      const r = next.get(q); if (r === undefined || cut(q, r)) continue; const [vx, vz] = out(q, r); if (ux * vz - uz * vx <= 0) continue; const k = 1 + (ux * vx + uz * vz) / (w * w), e = put(q, vx, vz); // round an outer corner
      if (k > 0.75) { const g = put(q, (ux + vx) / k, (uz + vz) / k); I.push(b, g, c, b, e, g); } else I.push(b, e, c);
    }
  }
  if (!I.length) return; const k = P.length / 3, p = new Int16Array((base + k) * 4), a = new Uint8Array((base + k) * 4); p.set(op); a.set(oa); for (let v = 0; v < k; v++) { p.set([P[v * 3], P[v * 3 + 1], P[v * 3 + 2], W[v]], (base + v) * 4); a.set([DECK, 128, 0, 65], (base + v) * 4); }
  // before the pools and all ways, which lie on it
  const i = new (base + k > 65535 ? Uint32Array : (oi.constructor as Uint16ArrayConstructor))(oi.length + I.length); i.set(oi.subarray(0, from)); i.set(I, from); i.set(oi.subarray(from), from + I.length); s.op = p; s.oa = a; s.oi = i;
}
