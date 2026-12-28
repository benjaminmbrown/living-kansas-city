/** What the simulated traffic has to know about each piece of road in a ground tile, worked out as the tile is unpacked. */
const SIDEWALK = 27, PATH = 28, SERVICE = 29, STREET = 30, HIGHWAY = 32;
/** set in a road's number when it is a street people drive through, not one that only leads to homes */
export const THROUGH = 128;
/** Sidewalks reach 1.3 m past the edge of a street of homes and 1.8 m past that of a through street (tools/bake/bake.py), here for both sides in 1/4 m. */
const WIDE = 12.4;

/** The strips of road surface in the order they were laid: first corner, the one after the last, and the middle of both ends in 1/16 m. The rounded ends of a strip follow it and are not part of it. */
export interface Strip { from: number; to: number; mat: number; wide: number; x0: number; z0: number; x1: number; z1: number }
export function stripsOf(p: Int16Array, a: Uint8Array, /** those of service roads, or of footpaths, instead */ drives: boolean | 'paths' = false): Strip[] {
  const out = [], n = a.length / 4, pair = (v: number) => v + 1 < n && a[v * 4 + 1] === 0 && a[v * 4 + 5] === 255, mid = (v: number, k: number) => (p[v * 4 + k] + p[v * 4 + 4 + k]) / 2;
  for (let v = 0; v + 3 < n;) {
    const mat = a[v * 4]; if (!(drives === 'paths' ? mat === PATH : drives ? mat === SERVICE : mat === SIDEWALK || (mat >= STREET && mat <= HIGHWAY)) || !pair(v) || !pair(v + 2) || a[v * 4 + 8] !== mat) { v++; continue; }
    let e = v + 2; while (pair(e) && a[e * 4] === mat && a[e * 4 + 2] === a[v * 4 + 2] && a[e * 4 + 3] === a[v * 4 + 3]) e += 2;
    out.push({ from: v, to: e, mat, wide: a[v * 4 + 2], x0: mid(v, 0), z0: mid(v, 2), x1: mid(e - 2, 0), z1: mid(e - 2, 2) }); v = e;
  }
  return out;
}

/** A number for every corner: 0 to 127 drawn by lot for each piece of road, so that no two streets have their cars in step, plus THROUGH. `p` rows of 4 in 1/16 m, `a` rows of 4 [material, place across, width in 1/4 m, lanes and lamps]. */
export function roadIds(p: Int16Array, a: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length / 4), all = stripsOf(p, a), walks = new Map<string, typeof all>(), near = 8, cell = (x: number, z: number) => `${Math.round(x / 64)},${Math.round(z / 64)}`;
  for (const s of all) if (s.mat === SIDEWALK) { const k = cell(s.x0, s.z0), l = walks.get(k); if (l) l.push(s); else walks.set(k, [s]); }
  for (let j = 0; j < all.length; j++) {
    const s = all[j]; if (s.mat === SIDEWALK) continue;
    const u = Math.sin(s.x0 * 12.9898 + s.z0 * 78.233 + s.x1 * 37.719 + s.z1 * 4.581) * 43758.5453; let id = Math.floor((u - Math.floor(u)) * 128);
    if (s.mat === STREET) find: for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) for (const w of walks.get(cell(s.x0 + i * 64, s.z0 + k * 64)) ?? []) if (Math.abs(w.x0 - s.x0) < near && Math.abs(w.z0 - s.z0) < near && Math.abs(w.x1 - s.x1) < near && Math.abs(w.z1 - s.z1) < near && w.wide > s.wide) { if (w.wide - s.wide > WIDE) id |= THROUGH; break find; }
    // its rounded ends too, which come right after
    let to = s.to; while (to < out.length && to < s.to + 10 && a[to * 4] === s.mat && a[to * 4 + 2] === s.wide && to !== all[j + 1]?.from) to++;
    out.fill(id, s.from, to);
  }
  return out;
}

/** The roads of a ground tile as lines to drive along. */
export interface Lanes { /** rows of [x, height, z, metres along the road], in the tile's own metres */ at: Float32Array; /** rows of [first row of `at`, the one after the last, material, width in 1/4 m, lanes and lamps, number of the road] */ ways: Int32Array }
export function lanesOf(p: Int16Array, a: Uint8Array, /** the numbers of the roads; without them, the footpaths */ ids?: Uint8Array): Lanes {
  const at: number[] = [], ways: number[] = [];
  for (const s of stripsOf(p, a, ids ? false : 'paths')) {
    if (s.mat === SIDEWALK) continue; const from = at.length / 4;
    for (let v = s.from; v < s.to; v += 2) at.push((p[v * 4] + p[v * 4 + 4]) / 32, (p[v * 4 + 1] + p[v * 4 + 5]) / 32, (p[v * 4 + 2] + p[v * 4 + 6]) / 32, p[v * 4 + 3] / 4);
    ways.push(from, at.length / 4, s.mat, s.wide, a[s.from * 4 + 3], ids?.[s.from] ?? 0);
  }
  return { at: new Float32Array(at), ways: new Int32Array(ways) };
}

/** The bake rounds off a street wherever it ends, and so also where a tile does and the street goes on in the next one: the round end then lies across that street. This leaves those out, and has the sidewalk stop on the very edge and the street a hand's breadth past it, so that no sidewalk shows between the two halves of a street. `half` is half the side of a tile, in metres; 16 steps to a metre. */
export function uncap<T extends Uint16Array | Uint32Array>(op: Int16Array, oa: Uint8Array, oi: T, half = 500): T {
  const edge = (v: number) => Math.abs(Math.abs(v) - half) < 0.2, out: number[] = []; let cut = 0;
  for (let k = 0; k < oi.length; k += 3) {
    const a = oi[k], m = oa[a * 4];
    if ((m === 27 || (m >= 30 && m <= 32)) && k + 8 < oi.length && [a + 1, a + 2, a, a + 2, a + 3, a, a + 3, a + 4].every((v, i) => oi[k + 1 + i] === v)) { // the five points of a round end: its first and last lie either side of where the street stops
      const x = (op[a * 4] + op[(a + 4) * 4]) / 32, z = (op[a * 4 + 2] + op[(a + 4) * 4 + 2]) / 32; if (edge(x) || edge(z)) {
        const c = edge(x) ? 0 : 2, by = Math.round((Math.sign(c ? z : x) * (half + (m === 27 ? 0 : 0.1875)) - (c ? z : x)) * 16), same = (v: number, w: number) => oa[v * 4] === m && Math.abs(op[v * 4] - op[w * 4]) < 3 && Math.abs(op[v * 4 + 2] - op[w * 4 + 2]) < 3;
        if (by) for (let v = a - 1, n = 0; v >= 0 && n < 2 && oa[v * 4] === m; v--) if (same(v, a) || same(v, a + 4)) { op[v * 4 + c] += by; n++; } // the end of the strip this rounded off
        k += 6; cut++; continue;
      }
    }
    out.push(oi[k], oi[k + 1], oi[k + 2]);
  }
  return cut ? (oi.constructor as unknown as { from(a: number[]): T }).from(out) : oi;
}
