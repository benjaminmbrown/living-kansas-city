/**
 * The painted stalls of car parks. The map knows the outline of a lot and mostly the aisles through it, not the stalls. Rows are set along both sides
 * of each aisle where the lot has room for them; a lot without aisles gets rows of its own, squared to its longest sides. So the rows are a guess, the
 * outline is not. Metres in the tile's own frame.
 */
import type { Line } from './joins.ts';
import { place } from './joins.ts';

export const LOT = 16, STALLS = 43; const SERVICE = 29, STREET = 30, HIGHWAY = 32;
const N = 2000, /** a square of the net, metres */ CELL = 0.5, /** a stall */ WIDE = 2.75, DEEP = 5.2, SHORT = 4.4, /** from the middle of an aisle to the stalls */ AISLE = 3.4, /** where a lot has no aisles: from one row to the next that faces the same way */ ROWS = 2 * DEEP + 2 * AISLE, /** metres between two lights at least */ APART = 30, /** a made-up aisle goes on this far past its lot, to the edge of a street */ OVER = 11;
/** One row: places along its open side and its far side, a pair for each line between stalls, and the number of the lot it is in. */
export interface Row { near: [number, number, number][]; far: [number, number, number][]; lot: number; deep: number }
export interface Lots { rows: Row[]; /** aisles inside a lot, to be drawn with its surface */ lanes: { left: [number, number, number][]; right: [number, number, number][]; lot: number }[]; /** aisles between rows of their own, on to the street or drive they come out at, for drives.ts; not drawn */ aisles: Line[] }

const cell = (v: number) => Math.floor(v / CELL) + N / 2;
/** Fills the squares whose middle is in a triangle. */
function fill(p: Int16Array, a: number, b: number, c: number, put: (at: number) => void) {
  const ax = p[a * 4] / 16, az = p[a * 4 + 2] / 16, bx = p[b * 4] / 16, bz = p[b * 4 + 2] / 16, cx = p[c * 4] / 16, cz = p[c * 4 + 2] / 16, area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax); if (!area) return;
  const z0 = Math.max(0, cell(Math.min(az, bz, cz))), z1 = Math.min(N - 1, cell(Math.max(az, bz, cz)));
  for (let z = z0; z <= z1; z++) { // from side to side, one line of squares at a time
    const y = (z + 0.5 - N / 2) * CELL; let lo = Infinity, hi = -Infinity; for (const [ux, uz, vx, vz] of [[ax, az, bx, bz], [bx, bz, cx, cz], [cx, cz, ax, az]]) if (uz <= y !== vz <= y) { const x = ux + ((y - uz) / (vz - uz)) * (vx - ux); lo = Math.min(lo, x); hi = Math.max(hi, x); }
    for (let x = Math.max(0, Math.ceil(lo / CELL - 0.5) + N / 2), e = Math.min(N - 1, Math.ceil(hi / CELL - 0.5) - 1 + N / 2); x <= e; x++) put(z * N + x);
  }
}

/** The middle of every stall, how high the ground is, and the way a car points that drove in (radians, clockwise from north), with the number of its lot: five each. */
export function middles(rows: Row[]): Float32Array { const out: number[] = []; for (const r of rows) for (let k = 0; k + 1 < r.near.length; k++) { const [a, b, c, d] = [r.near[k], r.near[k + 1], r.far[k], r.far[k + 1]]; out.push((a[0] + b[0] + c[0] + d[0]) / 4, (a[1] + b[1] + c[1] + d[1]) / 4, (a[2] + b[2] + c[2] + d[2]) / 4, Math.atan2(c[0] + d[0] - a[0] - b[0], a[2] + b[2] - c[2] - d[2]), r.lot); } return Float32Array.from(out); }

/** Which masts have no tree within 2.5 metres east and north: 1 if none. The masts are sorted by squares and each tree asks there; asking all trees for each mast took up to 20 ms. */
export function untreed(m: ArrayLike<number>, trees: ArrayLike<number>, unit: number): Uint8Array {
  const C = 8, N = 2.5, ok = new Uint8Array(m.length / 3).fill(1), by = new Map<number, number[]>(), at = (i: number, j: number) => i * 65536 + j, c = (v: number) => Math.floor(v / C);
  // a mast is in every square that a tree close to it can stand in
  for (let k = 0; k < ok.length; k++) { const x = m[k * 3], z = m[k * 3 + 2]; for (let i = c(x - N); i <= c(x + N); i++) for (let j = c(z - N); j <= c(z + N); j++) { const l = by.get(at(i, j)); if (l) l.push(k); else by.set(at(i, j), [k]); } }
  for (let t = 0; t + 3 < trees.length; t += 4) { const x = trees[t] * unit, z = trees[t + 2] * unit, l = by.get(at(c(x), c(z))); if (l) for (const k of l) if (Math.abs(x - m[k * 3]) < N && Math.abs(z - m[k * 3 + 2]) < N) ok[k] = 0; }
  return ok;
}
/** Where the lights of a car park may stand: at the far ends of its stalls, so between two rows or along the edge, some 30 metres from one another. A small lot has none of its own. Three each: x, height of the ground, z. A guess, for lots where nobody has mapped any. */
export function masts(rows: Row[]): Float32Array {
  const size = new Map<number, number>(), out: number[] = [], grid = new Map<number, [number, number][]>(), cell = (v: number) => Math.floor(v / APART); for (const r of rows) size.set(r.lot, (size.get(r.lot) ?? 0) + r.near.length - 1);
  for (const r of rows) if (size.get(r.lot)! >= 24) for (let k = r.far.length > 8 ? 3 : r.far.length >> 1; k < r.far.length; k++) {
    const [x, y, z] = r.far[k], u = cell(x), v = cell(z); let free = true; for (let a = -1; a <= 1 && free; a++) for (let b = -1; b <= 1 && free; b++) for (const q of grid.get((u + a) * 4096 + v + b) ?? []) if (Math.hypot(q[0] - x, q[1] - z) < APART) { free = false; break; } if (!free) continue;
    out.push(x, y, z); const c = u * 4096 + v, l = grid.get(c); if (l) l.push([x, z]); else grid.set(c, [[x, z]]);
  }
  return Float32Array.from(out);
}

export function stalls(p: Int16Array, a: Uint8Array, i: ArrayLike<number>, /** service roads and streets */ lines: Line[]): Lots {
  const out: Lots = { rows: [], lanes: [], aisles: [] }, tris: number[] = []; let first = -1; for (let t = 0; t < i.length; t += 3) if (a[i[t] * 4] === LOT) { if (first < 0) first = t; tris.push(t); } if (first < 0) return out;
  // which triangles are one lot: those that share a corner
  const up: number[] = tris.map((_, k) => k), top = (k: number): number => { while (up[k] !== k) k = up[k] = up[up[k]]; return k; }, corner = new Map<number, number>(); const key = (v: number) => (p[v * 4] + 32768) * 65536 + p[v * 4 + 2] + 32768;
  tris.forEach((t, k) => { for (let q = 0; q < 3; q++) { const c = key(i[t + q]), o = corner.get(c); if (o === undefined) corner.set(c, k); else up[top(k)] = top(o); } });
  // and pieces with the same number that touch, as the land under a lot cuts it up
  const boxes = new Map<number, { k: number; b: number[] }>(); tris.forEach((t, k) => { const r = top(k); let o = boxes.get(r); if (!o) boxes.set(r, (o = { k: r, b: [Infinity, Infinity, -Infinity, -Infinity] })); for (let q = 0; q < 3; q++) { const x = p[i[t + q] * 4] / 16, z = p[i[t + q] * 4 + 2] / 16; o.b = [Math.min(o.b[0], x), Math.min(o.b[1], z), Math.max(o.b[2], x), Math.max(o.b[3], z)]; } });
  const same = new Map<number, { k: number; b: number[] }[]>(); for (const o of boxes.values()) { const n = a[i[tris[o.k]] * 4 + 3], l = same.get(n); if (l) l.push(o); else same.set(n, [o]); }
  for (const l of same.values()) for (let u = 0; u < l.length; u++) for (let v = u + 1; v < l.length; v++) { const [m, n] = [l[u].b, l[v].b]; if (m[0] < n[2] + 1 && n[0] < m[2] + 1 && m[1] < n[3] + 1 && n[1] < m[3] + 1) up[top(l[u].k)] = top(l[v].k); }
  const lots = new Map<number, { id: number; info: number; tris: number[]; y: number; area: number; got: number }>(); tris.forEach((t, k) => { const r = top(k); let l = lots.get(r); if (!l) lots.set(r, (l = { id: lots.size + 1, info: a[i[t] * 4 + 3], tris: [], y: 0, area: 0, got: 0 })); l.tris.push(t); });
  // the ground in squares: the number of the lot, or 0; HELD where a stall or an aisle is
  const net = new Uint16Array(N * N), HELD = 65535, of = [...lots.values()], strips: number[] = [];
  for (const l of of) for (const t of l.tris) { fill(p, i[t], i[t + 1], i[t + 2], (q) => { net[q] = l.id; }); const [u, v, w] = [i[t] * 4, i[t + 1] * 4, i[t + 2] * 4]; l.area += Math.abs((p[v] - p[u]) * (p[w + 2] - p[u + 2]) - (p[v + 2] - p[u + 2]) * (p[w] - p[u])) / 512; }
  for (let t = first; t < i.length; t += 3) if (a[i[t] * 4] !== LOT) strips.push(t);
  const ground = net.slice(); for (const t of strips) fill(p, i[t], i[t + 1], i[t + 2], (q) => { net[q] = 0; if (a[i[t] * 4] !== SERVICE) ground[q] = 0; });
  const at = (from: Uint16Array, x: number, z: number) => { const u = cell(x), v = cell(z); return u >= 0 && v >= 0 && u < N && v < N ? from[v * N + u] : 0; };
  /** whether a stall fits: its middle line starts at x, z and goes `deep` metres along dx, dz */
  const fits = (x: number, z: number, dx: number, dz: number, deep: number): number => { const id = at(net, x + dx * deep / 2, z + dz * deep / 2); if (!id || id === HELD) return 0; for (let q = 0; q <= 4; q++) for (const o of [-1.1, -0.4, 0.4, 1.1]) { const d = 0.25 + ((deep - 0.5) * q) / 4; if (at(net, x + dx * d - dz * o, z + dz * d + dx * o) !== id) return 0; } return id; };
  const hold = (x: number, z: number, dx: number, dz: number, deep: number) => { for (let d = 0.2; d < deep; d += 0.45) for (let o = -1; o <= 1.01; o += 0.4) /* short of its edge, or rounding would take squares of the next one */ { const u = cell(x + dx * d - dz * o), v = cell(z + dz * d + dx * o); if (u >= 0 && v >= 0 && u < N && v < N && net[v * N + u]) net[v * N + u] = HELD; } };

  for (const l of lines) {
    if (l.mat !== SERVICE && l.mat !== STREET) continue; const L = l.s[l.s.length - 1];
    // the piece of it that lies in a lot takes the lot's surface
    if (l.mat === SERVICE) { let run: Lots['lanes'][0] | null = null; for (let s = 0; ; s = Math.min(L, s + 3)) { const [x, y, z, dx, dz] = place(l, s), h = l.half + 0.15, a1 = at(ground, x - dz * (h + 0.6), z + dx * (h + 0.6)), a2 = at(ground, x + dz * (h + 0.6), z - dx * (h + 0.6)), id = a1 && a1 === a2 ? a1 : 0; if (run && run.lot !== id) { if (run.left.length > 1) out.lanes.push(run); run = null; } if (id) { run ??= { left: [], right: [], lot: id }; run.left.push([x - dz * h, y, z + dx * h]); run.right.push([x + dz * h, y, z - dx * h]); } if (s >= L) break; } if (run && run.left.length > 1) out.lanes.push(run); }
    if (L < WIDE * 2) continue; const n = Math.floor(L / WIDE), pad = (L - n * WIDE) / 2;
    for (const side of [1, -1]) {
      let run: (Row & { off: number }) | null = null; const end = () => { if (run && run.near.length > 2) { out.rows.push(run); of[run.lot - 1].got += run.near.length - 1; } run = null; };
      for (let k = 0; k < n; k++) {
        const s = pad + (k + 0.5) * WIDE, [x, y, z, dx, dz] = place(l, s), ox = -dz * side, oz = dx * side, tries: [number, number][] = []; const least = l.half + 0.2; for (const deep of [DEEP, SHORT]) for (let o = Math.max(least, l.mat === SERVICE ? AISLE : least); o >= least - 1e-6 && tries.length < 9; o -= 0.7) tries.push([o, deep]); if (l.mat === STREET) for (const o of [1, 2, 3]) tries.push([least + o, DEEP], [least + o, SHORT]);
        const r = run as (Row & { off: number }) | null; if (r) tries.unshift([r.off, r.deep]); let hit = 0, off = 0, deep = 0; for (const [o, d] of tries) { hit = fits(x + ox * o, z + oz * o, ox, oz, d); if (hit) { off = o; deep = d; break; } }
        if (!hit) { end(); continue; } if (r && (r.off !== off || r.deep !== deep || r.lot !== hit)) end();
        const line = (w: number): [[number, number, number], [number, number, number]] => { const [qx, qy, qz, ex, ez] = place(l, s + w), nx = -ez * side, nz = ex * side; return [[qx + nx * off, qy, qz + nz * off], [qx + nx * (off + deep), qy, qz + nz * (off + deep)]]; };
        /* in a bend it would be a wedge */ const [u0, v0] = line(-WIDE / 2), [u, v] = line(WIDE / 2); if ([[u0, u], [v0, v]].some(([a, b]) => Math.abs(Math.hypot(a[0] - b[0], a[2] - b[2]) - WIDE) > 0.45)) { end(); continue; }
        if (!run) run = { near: [u0], far: [v0], lot: hit, deep, off }; run.near.push(u); run.far.push(v); hold(x + ox * off, z + oz * off, ox, oz, deep);
      }
      end();
    }
  }
  /** The first street or drive on the way from x, z along dx, dz, at most `most` metres off: how far, and its height there. */
  const meets = (x: number, z: number, dx: number, dz: number, most: number): [number, number] | null => { let got: [number, number] | null = null; for (const l of lines) if (l.mat >= SERVICE && l.mat < HIGHWAY && !l.link) for (let k = 0; k + 1 < l.x.length; k++) { const ex = l.x[k + 1] - l.x[k], ez = l.z[k + 1] - l.z[k], w = dx * ez - dz * ex; if (Math.abs(w) < 1e-6) continue; const qx = l.x[k] - x, qz = l.z[k] - z, s = (qx * ez - qz * ex) / w, t = (qx * dz - qz * dx) / w; if (t >= 0 && t <= 1 && s >= 0 && s - l.half < most && (!got || s < got[0])) got = [s, l.y[k] + (l.y[k + 1] - l.y[k]) * t]; } return got; };
  /** nothing stands on the way of a car from x, z */ const free = (x: number, z: number, dx: number, dz: number, far: number) => { for (let d = 0; d <= far; d += 0.5) for (const o of [-1.8, -0.9, 0, 0.9, 1.8]) if (at(net, x + dx * d - dz * o, z + dz * d + dx * o) === HELD) return false; return true; }, later: (() => void)[] = [];
  // lots without aisles
  for (const l of of) {
    if (l.area < 90 || l.got * 60 > l.area) continue; const edge = new Map<string, [number, number]>(); for (const t of l.tris) for (let q = 0; q < 3; q++) { const u = i[t + q], v = i[t + ((q + 1) % 3)], ku = key(u), kv = key(v), k = ku < kv ? `${ku},${kv}` : `${kv},${ku}`; if (edge.has(k)) edge.delete(k); else edge.set(k, [u, v]); }
    let c = 0, s = 0, y = 0, m = 0; const P: [number, number][] = []; for (const [u, v] of edge.values()) { const dx = (p[v * 4] - p[u * 4]) / 16, dz = (p[v * 4 + 2] - p[u * 4 + 2]) / 16, L = Math.hypot(dx, dz), t = Math.atan2(dz, dx) * 4; c += Math.cos(t) * L * L; s += Math.sin(t) * L * L; P.push([p[u * 4] / 16, p[u * 4 + 2] / 16]); y += p[u * 4 + 1] / 16; m++; } if (m < 3) continue; y /= m;
    let turn = Math.atan2(s, c) / 4, ux = Math.cos(turn), uz = Math.sin(turn); const span = (x: number, z: number) => { let lo = Infinity, hi = -Infinity; for (const q of P) { const d = q[0] * x + q[1] * z; lo = Math.min(lo, d); hi = Math.max(hi, d); } return [lo, hi]; }; if (span(-uz, ux)[1] - span(-uz, ux)[0] > span(ux, uz)[1] - span(ux, uz)[0]) { turn += Math.PI / 2; ux = Math.cos(turn); uz = Math.sin(turn); }
    const vx = -uz, vz = ux, [u0, u1] = span(ux, uz), [v0, v1] = span(vx, vz), count = Math.floor((u1 - u0) / WIDE), pad = (u1 - u0 - count * WIDE) / 2; if (v1 - v0 < SHORT + 0.3 || count > 400) continue;
    for (let v = v0 + 0.3; v < v1 - SHORT; v += ROWS) { const had = out.rows.length; for (const [from, dir] of [[v + DEEP, -1], [v + DEEP + 2 * AISLE, 1]]) {
      let run: Row | null = null; const end = () => { if (run && run.near.length > 3) out.rows.push(run); run = null; }, spot = (u: number, d: number): [number, number, number] => [ux * u + vx * d, y, uz * u + vz * d];
      for (let k = 0; k < count; k++) { const u = u0 + pad + (k + 0.5) * WIDE, [x, , z] = spot(u, from), hit = fits(x, z, vx * dir, vz * dir, DEEP); if (hit !== l.id) { end(); continue; } if (!run) run = { near: [spot(u - WIDE / 2, from)], far: [spot(u - WIDE / 2, from + dir * DEEP)], lot: hit, deep: DEEP }; run.near.push(spot(u + WIDE / 2, from)); run.far.push(spot(u + WIDE / 2, from + dir * DEEP)); hold(x, z, vx * dir, vz * dir, DEEP); }
      end();
    }
      // the aisle between the two, in pieces where something stands in it, each on from its ends to a street or a drive
      if (out.rows.length > had) later.push(() => { const d = v + DEEP + AISLE, open = (u: number) => at(net, ux * u + vx * d, uz * u + vz * d) === l.id; let from = NaN; /* once every lot has its stalls */
      for (let u = u0; u <= u1 + 1; u++) { if (u <= u1 && open(u)) { if (Number.isNaN(from)) from = u; continue; } if (Number.isNaN(from)) continue; const b = u - 1, a0 = from; from = NaN; if (b - a0 < 6) continue;
        const X = [ux * a0 + vx * d, ux * b + vx * d], Z = [uz * a0 + vz * d, uz * b + vz * d], Y = [y, y], way = (k: number, w: number) => { const m = meets(X[k], Z[k], ux * w, uz * w, OVER); return m && free(X[k], Z[k], ux * w, uz * w, m[0]) ? m : null; }, s = way(0, -1), e = way(1, 1);
        if (s) { X.unshift(X[0] - ux * s[0]); Z.unshift(Z[0] - uz * s[0]); Y.unshift(s[1]); } if (e) { X.push(X[X.length - 1] + ux * e[0]); Z.push(Z[Z.length - 1] + uz * e[0]); Y.push(e[1]); }
        const S = [0]; for (let k = 1; k < X.length; k++) S.push(S[k - 1] + Math.hypot(X[k] - X[k - 1], Z[k] - Z[k - 1])); out.aisles.push({ from: 0, to: 0, x: X, y: Y, z: Z, s: S, half: 3, walk: 0, mat: SERVICE, link: false, one: false, lamps: 64 }); } });
    }
  }
  for (const f of later) f();
  for (const r of out.rows) r.lot = of[r.lot - 1].info; for (const r of out.lanes) r.lot = of[r.lot - 1].info; return out;
}
