/**
 * Sidewalks. A tile has a band along both sides of every street, always against the road, and beside it the walks that are really on the map. Here the
 * band becomes a kerb wherever a walk is set back behind a strip of grass, and the walks on the map are drawn as concrete, a street's width of corner rounded.
 * A street with no walk on the map gets one on both sides: that is a guess, as the band was. Where buildings come up to the walk, as in a town
 * centre, the band stays unless the map has a walk on that side. Metres in the tile's own frame.
 * What a walk is made of is made up too, one stretch of town at a time, as streets built together share a kind (kindAt). Trails wide enough for bicycles
 * are paved and smooth; narrow paths far from any street stay as they were but for their corners.
 */
import { place, type Line } from './joins.ts';

const WALK = 27, PATH = 28, HIGHWAY = 32, UNLIT = 64;
const /** walks on the map are this wide, in 1/4 m; wider ones are trails */ NARROW = 7, /** a guessed walk */ WIDE = 1.5, /** from the kerb to its middle: the usual gap where the map has them */ BACK = 3, KERB = 0.35, /** a walk this near the kerb is the street's own */ NEAR = 9, /** a narrow walk this near a street or a drive is concrete, as round the lawns of apartments; further off it may be a trail */ TOWN = 24, STREET = 30, STEP = 6, G = 16, HALF = 500;
/** In the low bits of a walk's lamps: SLABS and up are the kinds in their order; PLAIN is the concrete of kerbs and corners. The ground's shader draws them. */
export const SLABS = 2, PLAIN = 8;
export const KINDS = ['new concrete', 'old concrete', 'pebbled concrete', 'brick', 'asphalt', 'scored concrete'] as const;
const SHARE = { homes: [0.48, 0.38, 0.11, 0, 0.03, 0], /* the older blocks round a town centre */ old: [0.2, 0.46, 0.1, 0.19, 0, 0.05], town: [0.14, 0.2, 0.12, 0.22, 0, 0.32], trail: [0.3, 0.16, 0, 0, 0.54, 0] };
/** The same number between 0 and 1 for the same two whole ones, wherever it is asked. */
const chance = (i: number, j: number, n: number) => { let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(n, 1274126177); h = Math.imul(h ^ (h >>> 13), 1103515245); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
/** The stretch of town a spot of the world is in, as the cell of the nearest of a loose grid of points: `size` metres or so across. */
export function stretch(x: number, z: number, size = 420): [number, number] { const i = Math.floor(x / size), j = Math.floor(z / size); let best = Infinity, at: [number, number] = [i, j]; for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) { const d = Math.hypot((u + 0.15 + chance(u, v, 1) * 0.7) * size - x, (v + 0.15 + chance(u, v, 2) * 0.7) * size - z); if (d < best) { best = d; at = [u, v]; } } return at; }
/** What the walks at a spot of the world are made of: an index into KINDS. */
export function kindAt(x: number, z: number, where: keyof typeof SHARE): number { let r = chance(...stretch(x, z, where === 'town' ? 260 : 420), where === 'trail' ? 4 : 3); const share = SHARE[where]; for (let k = 0; k < share.length; k++) if ((r -= share[k]) < 0) return k; return 0; }
type P3 = [number, number, number];
export interface Walks { /** the ground's corners, with the bands drawn in */ p: Int16Array; a: Uint8Array; /** corners of walks drawn anew, no longer to be drawn as they were */ gone: Uint8Array; laid: { at: P3[]; wide: number; mat: number; info: number }[]; /** pieces of the walks that lie against the road, as rows of x, z, x, z along their middle */ feet: number[] }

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

/**
 * A walk that stops at the edge of its square of the map, carried a little past it, so that it meets the rest of itself in the next one: what is cut off square
 * leaves a wedge open where it runs at a slant. `short` is how far before the edge an end may lie and still be taken for one that goes on.
 */
export function overEdge(at: P3[], wide: number, short: number): P3[] {
  if (at.length < 2) return at; const out = at.map((q) => [...q] as P3);
  for (const [e, b] of [[0, 1], [out.length - 1, out.length - 2]]) {
    const [q, r] = [out[e], out[b]], L = Math.hypot(q[0] - r[0], q[2] - r[2]); if (L < 0.05) continue; const d = [(q[0] - r[0]) / L, 0, (q[2] - r[2]) / L], k = Math.abs(q[0]) > Math.abs(q[2]) ? 0 : 2, c = Math.abs(q[k]), away = d[k] * Math.sign(q[k]); if (away < 0.35 || c < HALF - short || c > HALF + 1.5) continue;
    const t = (HALF + 0.15 + (wide / 2) * Math.abs(d[2 - k]) - c) / away; if (t > 0) { q[0] += d[0] * t; q[2] += d[2] * t; }
  }
  return out;
}

/** Streets, and the kerbs under them, that stop at the edge of their square: each corner is taken as far as the edge, along the street, so that no wedge stays open between two squares. */
export function pavedToEdge(p: Int16Array, a: Uint8Array) {
  const n = a.length / 4, mid = (v: number, k: number) => (p[v * 4 + k] + p[v * 4 + 4 + k]) / 32, pair = (v: number, m: number) => v >= 0 && v + 1 < n && a[v * 4] === m && a[v * 4 + 4] === m && a[v * 4 + 1] === 0 && a[v * 4 + 5] === 255 && a[v * 4 + 2] < 254;
  for (let v = 0; v + 3 < n; ) {
    const m = a[v * 4]; if (m < WALK || m > HIGHWAY || m === PATH || !pair(v, m) || !pair(v + 2, m) || a[v * 4 + 2] !== a[v * 4 + 10]) { v++; continue; } let e = v + 2; while (pair(e, m) && a[e * 4 + 2] === a[v * 4 + 2] && a[e * 4 + 3] === a[v * 4 + 3]) e += 2;
    const ends = ([[v, v + 2], [e - 2, e - 4]] as const).map(([w, u]) => [w, mid(w, 0), mid(w, 2), mid(w, 0) - mid(u, 0), mid(w, 2) - mid(u, 2)]);
    for (const [w, x, z, dx, dz] of ends) { const k = Math.abs(x) > Math.abs(z) ? 0 : 2, L = Math.hypot(dx, dz), at = k ? z : x, away = ((k ? dz : dx) / (L || 1)) * Math.sign(at); if (L < 0.05 || away < 0.35 || Math.abs(Math.abs(at) - HALF) > 0.6) continue;
      const most = 0.9 + (Math.hypot(p[w * 4] - p[w * 4 + 4], p[w * 4 + 2] - p[w * 4 + 6]) / 32) * (Math.sqrt(1 - Math.min(1, away * away)) / away);
      for (const c of [w, w + 1]) { const t = (HALF + 0.15 - Math.sign(at) * (p[c * 4 + k] / 16)) / away; if (t > 0 && t < most * 1.1) { p[c * 4] += Math.round((dx / L) * t * 16); p[c * 4 + 2] += Math.round((dz / L) * t * 16); } } }
    v = e;
  }
}

export function sidewalks(p0: Int16Array, a0: Uint8Array, lines: Line[], /** service roads and drives */ drives: Line[] = [], /** where walks lie against the road: rows of x, z, radius */ flush: number[][] = [], /** the middle of the tile in the world */ [ox, oz]: readonly [number, number] = [0, 0], /** whether a spot is among homes */ homes: (x: number, z: number) => boolean = () => false): Walks {
  const p = p0.slice(), a = a0.slice(), n = a.length / 4, gone = new Uint8Array(n), laid: Walks['laid'] = [], feet: number[] = [], key = (x: number, z: number) => Math.floor(x / G) * 4096 + Math.floor(z / G), mid = (v: number, k: number) => (p0[v * 4 + k] + p0[v * 4 + 4 + k]) / 32;
  const pair = (v: number, m: number) => v + 1 < n && a0[v * 4] === m && a0[v * 4 + 4] === m && a0[v * 4 + 1] === 0 && a0[v * 4 + 5] === 255;
  const within = (x: number, z: number, more: number) => flush.some(([u, v, r]) => Math.hypot(x - u, z - v) < r + more), inTown = (x: number, z: number) => within(x, z, 0), sort = (x: number, z: number) => (inTown(x, z) ? 'town' : within(x, z, 900) ? 'old' : 'homes');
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
    const count = [0, 0]; for (let w = v; w < e; w += 2) { const h = beside(walks, 4, mid(w, 0), mid(w, 2), ...way(w), half - 1, half + NEAR); if (h[0]) count[0]++; if (h[1]) count[1]++; } const has = count.map((c) => c * 4 > e - v); for (const side of [0, 1]) if (!has[side]) for (let w = v; w + 2 < e; w += 2) if (inTown(mid(w, 0), mid(w, 2))) for (const u of [w, w + 2]) for (const k of [0, 2]) feet.push(mid(u, k) + ((p0[(u + side) * 4 + k] / 16 - mid(u, k)) * (half + over)) / (2 * over));
    const draw = (w: number, x: number, z: number, side: 0 | 1) => { if (inTown(x, z) && !has[side]) return; const f = (half + KERB) / over; p[w * 4] = Math.round((x + (p0[w * 4] / 16 - x) * f) * 16); p[w * 4 + 2] = Math.round((z + (p0[w * 4 + 2] / 16 - z) * f) * 16); };
    for (let w = v; w < e; w += 2) { draw(w, mid(w, 0), mid(w, 2), 0); draw(w + 1, mid(w, 0), mid(w, 2), 1); }
    for (let w = e; w < last; w++) { const x = p0[w * 4] / 16, z = p0[w * 4 + 2] / 16, end = Math.hypot(x - x0, z - z0) < Math.hypot(x - mid(e - 2, 0), z - mid(e - 2, 2)) ? v : e - 2, ex = mid(end, 0), ez = mid(end, 2); if (!inTown(ex, ez)) { const f = (half + KERB) / over; p[w * 4] = Math.round((ex + (x - ex) * f) * 16); p[w * 4 + 2] = Math.round((ez + (z - ez) * f) * 16); } }
    for (let w = v; w < last; w++) a[w * 4 + 3] = (a0[w * 4 + 3] & 192) | (inTown(x0, z0) ? SLABS + kindAt(x0 + ox, z0 + oz, 'town') : PLAIN);
    v = last;
  }
  // walks on the map near a street or a drive: concrete, and smooth
  for (const { from, to, at } of paths) {
    const trail = a0[from * 4 + 2] > NARROW, m = at[at.length >> 1]; let near = 0, lamps = UNLIT;
    for (const [x, , z] of at) { let got = false; for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) { const o = roads.get(key(x + i * G, z + j * G)); if (o) for (let k = 0; k < o.length && !got; k += 5) { const l = lines[o[k + 4]]; if (l.mat < HIGHWAY && Math.hypot(o[k] - x, o[k + 1] - z) < TOWN) { got = true; if (l.lamps !== UNLIT) lamps = l.lamps; } } const d = got ? undefined : ways.get(key(x + i * G, z + j * G)); if (d) for (let k = 0; k < d.length && !got; k += 4) if (Math.hypot(d[k] - x, d[k + 1] - z) < TOWN) got = true; } if (got) near++; }
    gone.fill(1, from, to); if (!trail && near * 2 < at.length) { laid.push({ at: rounded(at, 4), wide: NARROW / 4, mat: PATH, info: a0[from * 4 + 3] }); continue; }
    const info = (trail ? UNLIT : lamps) | (SLABS + kindAt(m[0] + ox, m[2] + oz, trail ? 'trail' : sort(m[0], m[2]))); laid.push({ at: rounded(at, trail ? 6 : 2.5), wide: a0[from * 4 + 2] / 4, mat: WALK, info });
    for (let w = to; w < n && w < to + 10 && a0[w * 4] === PATH && !(pair(w, PATH) && pair(w + 2, PATH)); w++) { a[w * 4] = WALK; a[w * 4 + 3] = info; } // the round ends, which fill the corners where two meet
  }
  for (const l of laid) l.at = overEdge(l.at, l.wide, 1); const mapped = laid.length;
  // streets of homes with none on the map
  lines.forEach((l, id) => {
    if (!l.walk || l.link || l.mat >= HIGHWAY) return; const end = l.s[l.s.length - 1], N = Math.max(1, Math.round(end / STEP)), spots = Array.from({ length: N + 1 }, (_, k) => place(l, (end * k) / N)); const dark = l.lamps === UNLIT; if (dark && (l.mat > STREET || spots.filter(([x, , z]) => homes(x, z)).length < spots.length * 0.7)) return;
    // streets built together have walks of one width, as far from the kerb, and on one side or both; a street without lamps has one at most
    const [mx, , mz] = spots[N >> 1], own = stretch(mx + ox, mz + oz), pick = (n: number) => chance(own[0], own[1], n), wide = [WIDE, 1.25, 1.8][Math.floor(pick(5) * 3)], back = BACK + [0, -0.9, 0.8][Math.floor(pick(6) * 3)], one = dark || pick(7) < 0.2 ? (pick(8) < 0.5 ? 0 : 1) : -1, info = l.lamps | (SLABS + kindAt(mx + ox, mz + oz, sort(mx, mz))); if (dark && pick(9) < 0.3) return; let seen = 0; const has = spots.map(([x, , z, ux, uz]) => { const h = beside(walks, 4, x, z, ux, uz, l.half - 1, l.half + NEAR); if (h[0] || h[1]) seen++; return h; }); if (seen > spots.length * 0.15) return;
    const twin = l.one ? spots.map(([x, , z, ux, uz]) => beside(roads, 5, x, z, ux, uz, l.half, 40, (o) => o !== id && lines[o].one)) : null;
    for (const side of [0, 1] as const) { let run: P3[] = []; if (one === side) continue; const off = (l.half + back) * (side ? -1 : 1), stop = () => { if (run.length > 1) laid.push({ at: rounded(run), wide, mat: WALK, info }); run = []; };
      spots.forEach(([x, y, z, ux, uz], k) => { if (has[k][side] || twin?.[k][side] || inTown(x, z) || Math.max(Math.abs(x), Math.abs(z)) > HALF + 1) stop(); else { const q: P3 = [x + uz * off, y, z - ux * off], b = run[run.length - 1]; if (!b || (q[0] - b[0]) * ux + (q[2] - b[2]) * uz > 0.3) run.push(q); } }); stop(); }
  });
  for (let k = mapped; k < laid.length; k++) laid[k].at = overEdge(laid[k].at, laid[k].wide, 4); // set off to a side of the street, one may stop well short of the edge the street reaches
  pavedToEdge(p, a);
  return { p, a, gone, laid, feet };
}
