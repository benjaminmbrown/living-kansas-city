/**
 * Sidewalks. A tile has a band along both sides of every street, always against the road, and beside it the walks that are really on the map. Here the
 * band becomes a kerb wherever a walk is set back behind a strip of grass, and the walks on the map are drawn as concrete, a street's width of corner rounded.
 * A street with no walk on the map gets one on both sides: that is a guess, as the band was. Where buildings come up to the walk, as in a town
 * centre, the band stays unless the map has a walk on that side. Metres in the tile's own frame.
 */
import { place, type Line } from './joins.ts';

const WALK = 27, PATH = 28, HIGHWAY = 32, UNLIT = 64;
const /** walks on the map are this wide, in 1/4 m; wider ones are trails */ NARROW = 7, /** a guessed walk */ WIDE = 1.5, /** from the kerb to its middle: the usual gap where the map has them */ BACK = 3, KERB = 0.35, /** a walk this near the kerb is the street's own */ NEAR = 9, /** a narrow walk this near a street or a drive is concrete, as round the lawns of apartments; further off it may be a trail */ TOWN = 24, STEP = 6, G = 16, HALF = 500;
/** In the low bits of a walk's lamps: concrete, cast in slabs. */
export const SLABS = 2;
type P3 = [number, number, number];
export interface Walks { /** the ground's corners, with the bands drawn in */ p: Int16Array; a: Uint8Array; /** corners of walks drawn anew, no longer to be drawn as they were */ gone: Uint8Array; laid: { at: P3[]; wide: number; lamps: number }[] }

/** A line with its corners rounded. Its ends stay, so that what met there still does. */
export function rounded(at: P3[], reach = 2.5): P3[] {
  const out: P3[] = [at[0]];
  for (let k = 1; k + 1 < at.length; k++) {
    const [u, v, w] = [at[k - 1], at[k], at[k + 1]], a = Math.hypot(u[0] - v[0], u[2] - v[2]), b = Math.hypot(w[0] - v[0], w[2] - v[2]); if (a < 0.05 || b < 0.05) continue;
    const turn = ((v[0] - u[0]) * (w[0] - v[0]) + (v[2] - u[2]) * (w[2] - v[2])) / (a * b); if (turn > 0.995) { out.push(v); continue; }
    const r = Math.min(reach, a * 0.48, b * 0.48), s = v.map((c, q) => c + ((u[q] - c) * r) / a) as P3, e = v.map((c, q) => c + ((w[q] - c) * r) / b) as P3, n = turn > 0.9 ? 2 : 4;
    for (let t = 0; t <= n; t++) { const f = t / n, g = 1 - f; out.push(s.map((c, q) => c * g * g + v[q] * 2 * f * g + e[q] * f * f) as P3); }
  }
  out.push(at[at.length - 1]); return out;
}

export function sidewalks(p0: Int16Array, a0: Uint8Array, lines: Line[], /** service roads and drives */ drives: Line[] = [], /** where walks lie against the road: rows of x, z, radius */ flush: number[][] = []): Walks {
  const p = p0.slice(), a = a0.slice(), n = a.length / 4, gone = new Uint8Array(n), laid: Walks['laid'] = [], key = (x: number, z: number) => Math.floor(x / G) * 4096 + Math.floor(z / G), mid = (v: number, k: number) => (p0[v * 4 + k] + p0[v * 4 + 4 + k]) / 32;
  const pair = (v: number, m: number) => v + 1 < n && a0[v * 4] === m && a0[v * 4 + 4] === m && a0[v * 4 + 1] === 0 && a0[v * 4 + 5] === 255;
  const inTown = (x: number, z: number) => flush.some(([u, v, r]) => Math.hypot(x - u, z - v) < r);
  // the walks on the map as lines, and points along them to look them up by
  const paths: { from: number; to: number; at: P3[] }[] = [], walks = new Map<number, number[]>(), roads = new Map<number, number[]>();
  const mark = (to: Map<number, number[]>, x0: number, z0: number, x1: number, z1: number, ...more: number[]) => { const L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.1) return; for (let t = 0; t <= L; t += 3) { const x = x0 + ((x1 - x0) * t) / L, z = z0 + ((z1 - z0) * t) / L, k = key(x, z), row = [x, z, (x1 - x0) / L, (z1 - z0) / L, ...more], o = to.get(k); if (o) o.push(...row); else to.set(k, row); } };
  for (let v = 0; v + 3 < n; ) {
    if (!pair(v, PATH) || !pair(v + 2, PATH)) { v++; continue; } let e = v + 2; while (pair(e, PATH) && a0[e * 4 + 2] === a0[v * 4 + 2] && a0[e * 4 + 3] === a0[v * 4 + 3]) e += 2;
    const at: P3[] = []; for (let w = v; w < e; w += 2) at.push([mid(w, 0), mid(w, 1), mid(w, 2)]); for (let k = 0; k + 1 < at.length; k++) mark(walks, at[k][0], at[k][2], at[k + 1][0], at[k + 1][2]); paths.push({ from: v, to: e, at }); v = e;
  }
  lines.forEach((l, id) => { for (let k = 0; k + 1 < l.x.length; k++) mark(roads, l.x[k], l.z[k], l.x[k + 1], l.z[k + 1], id); });
  const ways = new Map<number, number[]>(); drives.forEach((l) => { for (let k = 0; k + 1 < l.x.length; k++) mark(ways, l.x[k], l.z[k], l.x[k + 1], l.z[k + 1]); });
  /** Which sides of a road have something running along them. Left, looking along the road, comes first. */
  const beside = (from: Map<number, number[]>, size: number, x: number, z: number, ux: number, uz: number, lo: number, hi: number, ok = (_: number) => true): [boolean, boolean] => {
    const hit: [boolean, boolean] = [false, false], R = Math.ceil(hi / G); for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) { const o = from.get(key(x + i * G, z + j * G)); if (o) for (let k = 0; k < o.length; k += size) { const dx = o[k] - x, dz = o[k + 1] - z, across = dx * uz - dz * ux; if (Math.abs(dx * ux + dz * uz) < 4 && Math.abs(across) > lo && Math.abs(across) < hi && Math.abs(o[k + 2] * ux + o[k + 3] * uz) > 0.8 && ok(o[k + 4])) hit[across > 0 ? 0 : 1] = true; } }
    return hit;
  };
  // the bands: each corner drawn in to a kerb where the walk is not against the road
  for (let v = 0; v + 3 < n; ) {
    if (!pair(v, WALK) || !pair(v + 2, WALK) || a0[v * 4 + 2] !== a0[v * 4 + 10]) { v++; continue; } let e = v + 2; while (pair(e, WALK) && a0[e * 4 + 2] === a0[v * 4 + 2] && a0[e * 4 + 3] === a0[v * 4 + 3]) e += 2;
    const over = a0[v * 4 + 2] / 8, x0 = mid(v, 0), z0 = mid(v, 2), own = (roads.get(key(x0, z0)) ?? []), id = (() => { for (let k = 4; k < own.length; k += 5) { const l = lines[own[k]]; if (l.walk && Math.abs(l.walk - over) < 0.2 && Math.hypot(own[k - 4] - x0, own[k - 3] - z0) < 3) return own[k]; } return -1; })(), half = id < 0 ? over - 1.8 : lines[id].half;
    let last = e; while (last < n && last < e + 10 && a0[last * 4] === WALK && a0[last * 4 + 2] === a0[v * 4 + 2] && !(pair(last, WALK) && pair(last + 2, WALK))) last++;
    const way = (w: number): [number, number] => { const u = Math.min(w, e - 4), dx = mid(u + 2, 0) - mid(u, 0), dz = mid(u + 2, 2) - mid(u, 2), L = Math.hypot(dx, dz) || 1; return [dx / L, dz / L]; };
    // one answer for each side of a piece of street, or the band would come and go
    const count = [0, 0]; for (let w = v; w < e; w += 2) { const h = beside(walks, 4, mid(w, 0), mid(w, 2), ...way(w), half - 1, half + NEAR); if (h[0]) count[0]++; if (h[1]) count[1]++; } const has = count.map((c) => c * 4 > e - v);
    const draw = (w: number, x: number, z: number, side: 0 | 1) => { if (inTown(x, z) && !has[side]) return; const f = (half + KERB) / over; p[w * 4] = Math.round((x + (p0[w * 4] / 16 - x) * f) * 16); p[w * 4 + 2] = Math.round((z + (p0[w * 4 + 2] / 16 - z) * f) * 16); };
    for (let w = v; w < e; w += 2) { draw(w, mid(w, 0), mid(w, 2), 0); draw(w + 1, mid(w, 0), mid(w, 2), 1); }
    for (let w = e; w < last; w++) { const x = p0[w * 4] / 16, z = p0[w * 4 + 2] / 16, end = Math.hypot(x - x0, z - z0) < Math.hypot(x - mid(e - 2, 0), z - mid(e - 2, 2)) ? v : e - 2, ex = mid(end, 0), ez = mid(end, 2); if (!inTown(ex, ez)) { const f = (half + KERB) / over; p[w * 4] = Math.round((ex + (x - ex) * f) * 16); p[w * 4 + 2] = Math.round((ez + (z - ez) * f) * 16); } }
    v = last;
  }
  // walks on the map near a street or a drive: concrete, and smooth
  for (const { from, to, at } of paths) {
    if (a0[from * 4 + 2] !== NARROW) continue; let near = 0, lamps = UNLIT;
    for (const [x, , z] of at) { let got = false; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const o = roads.get(key(x + i * G, z + j * G)); if (o) for (let k = 0; k < o.length && !got; k += 5) { const l = lines[o[k + 4]]; if (l.mat < HIGHWAY && Math.hypot(o[k] - x, o[k + 1] - z) < TOWN) { got = true; if (l.lamps !== UNLIT) lamps = l.lamps; } } const d = got ? undefined : ways.get(key(x + i * G, z + j * G)); if (d) for (let k = 0; k < d.length && !got; k += 4) if (Math.hypot(d[k] - x, d[k + 1] - z) < TOWN) got = true; } if (got) near++; }
    if (near * 2 < at.length) continue; laid.push({ at: rounded(at), wide: NARROW / 4, lamps }); gone.fill(1, from, to);
    for (let w = to; w < n && w < to + 10 && a0[w * 4] === PATH && !(pair(w, PATH) && pair(w + 2, PATH)); w++) { a[w * 4] = WALK; a[w * 4 + 3] = lamps | SLABS; } // the round ends, which fill the corners where two meet
  }
  // streets of homes with none on the map
  lines.forEach((l, id) => {
    if (!l.walk || l.link || l.mat >= HIGHWAY || l.lamps === UNLIT) return; const end = l.s[l.s.length - 1], N = Math.max(1, Math.round(end / STEP)), spots = Array.from({ length: N + 1 }, (_, k) => place(l, (end * k) / N)); let seen = 0; const has = spots.map(([x, , z, ux, uz]) => { const h = beside(walks, 4, x, z, ux, uz, l.half - 1, l.half + NEAR); if (h[0] || h[1]) seen++; return h; }); if (seen > spots.length * 0.15) return;
    const twin = l.one ? spots.map(([x, , z, ux, uz]) => beside(roads, 5, x, z, ux, uz, l.half, 40, (o) => o !== id && lines[o].one)) : null;
    for (const side of [0, 1] as const) { let run: P3[] = []; const off = (l.half + BACK) * (side ? -1 : 1), stop = () => { if (run.length > 1) laid.push({ at: rounded(run), wide: WIDE, lamps: l.lamps }); run = []; };
      spots.forEach(([x, y, z, ux, uz], k) => { if (has[k][side] || twin?.[k][side] || inTown(x, z) || Math.max(Math.abs(x), Math.abs(z)) > HALF + 1) stop(); else { const q: P3 = [x + uz * off, y, z - ux * off], b = run[run.length - 1]; if (!b || (q[0] - b[0]) * ux + (q[2] - b[2]) * uz > 0.3) run.push(q); } }); stop(); }
  });
  return { p, a, gone, laid };
}
