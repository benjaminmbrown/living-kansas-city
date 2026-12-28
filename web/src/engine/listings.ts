/**
 * What is known of single places beyond the city's map data: how their buildings look, open carports, young trees, paving. Made by tools/bake/listings.py from small files
 * that a person writes, and put into the tiles as they load, so that a better look at one place needs no new bake. In here, as the tile worker does it.
 */
/** One plan of a building that steps back: its feet and its top in metres over the building's ground, corners x, z, .. in 1/10 m with those of holes after the outline's, where each hole begins, and the triangles of its roof. */
export type Plan = [low: number, top: number, at: number[], holes: number[], roof: number[]];
export interface Listing {
  name?: string; town?: string; updated?: string; from?: string;
  /** buildings: an outline, x, z, x, z, .. in metres, and what is different: the style (see buildings.ts), the shade from 0 to 255, or for an open roof on posts the height of its top in metres; with `pitch` that roof keeps its slopes, and with `posts`, x, z, .. in 1/10 m, it has them and an underside; `high` is how high the building is where the map's own guess is wrong; with `mass` its shape is these plans, one on the other, as tools/bake/masses.py cuts them from a survey, in the style it had; with `gone` it is not drawn, as something better is, but can still be clicked */ looks?: { ring: number[]; mass?: Plan[]; gone?: 1; /** how far outside the ring it is looked for, in metres, set for coarse tiles */ reach?: number; style?: number; tint?: number; shade?: number; open?: number; posts?: number[]; /** and lamps under it */ lit?: boolean; /** how high the land lies at each post, in metres; level ground without it */ lie?: number[]; pitch?: number; high?: number }[];
  /** trees, rows of 5: x, height of the ground, z, height and crown, in metres */ trees?: number[];
  /** circles, x, z and radius, where trees that a survey saw are gone */ felled?: [number, number, number][];
  /** paving: the material (see MAT in tools/bake/bake.py), corners in rows of 3: x, height, z, and triangles */ paving?: { mat: number; /** a number of its own for the material, 64 if not given */ info?: number; /** for a strip of a farm field: which way its rows run and what grows there, as tools/bake/farms.py has them */ turn?: number; kind?: number; p: number[]; i: number[] }[];
  /** rings, x, z, x, z, .. in metres, of water on the map that is no pond: a painted pool lies there */ dry?: number[][];
  /** plants of garden beds, rows of 5: x, z, half the width in metres, the kind (gardens.ts) and a number of its own from 0 to 1 */ plants?: number[];
  /** farm fields the map knows no crop of: an outline, which way the rows run, what grows there and in what state */ fields?: { ring: number[]; turn: number; kind: number; num: number }[];
}
interface Parts { /** pools of light under roofs: x, y, z, radius in metres */ pools?: Float32Array; p?: Int16Array; i?: Uint16Array | Uint32Array; a?: Uint8Array; info?: Int16Array; t?: Int16Array; c?: Uint8Array; op?: Int16Array; oa?: Uint8Array; oi?: Uint16Array | Uint32Array; wp?: Int16Array; wi?: Uint16Array | Uint32Array }
/** the first material that lies on paving: pools and all ways */ const OVER = 26;

/** Coarse tiles have simpler outlines, a few metres off, so what is gone there is looked for in a wider ring. */
export const loosely = (all: Listing[], reach = 5): Listing[] => all.map((l) => (l.looks?.some((b) => b.gone || b.mass) ? { ...l, looks: l.looks.map((b) => (b.gone || b.mass ? { ...b, reach } : b)) } : l));
/** Only the buildings that are gone or have another shape, which is all that a far view need know. */
export const vanished = (all: Listing[]): Listing[] => loosely(all).flatMap((l) => { const looks = l.looks?.filter((b) => b.gone || b.mass); return looks?.length ? [{ looks }] : []; });

/** The part of `all` in the square of `half` metres around (cx, cz), in its own metres. A thing belongs to the tile its first corner is in, except buildings, which are looked for everywhere near. */
export function near(all: Listing[], cx: number, cz: number, half = 500): Listing | undefined {
  const own = (x: number, z: number) => x >= cx - half && x < cx + half && z >= cz - half && z < cz + half, looks: Listing['looks'] = [], trees: number[] = [], paving: Listing['paving'] = [], fields: Listing['fields'] = [], plants: number[] = [], dry: number[][] = [];
  for (const l of all) {
    for (const r of l.dry ?? []) if (Math.abs(r[0] - cx) < half + 200 && Math.abs(r[1] - cz) < half + 200) dry.push(r.map((v, k) => v - (k % 2 ? cz : cx)));
    for (const b of l.looks ?? []) if (Math.abs(b.ring[0] - cx) < half + 200 && Math.abs(b.ring[1] - cz) < half + 200) looks.push({ ...b, ring: b.ring.map((v, k) => v - (k % 2 ? cz : cx)), ...(b.posts ? { posts: b.posts.map((v, k) => v - (k % 2 ? cz : cx) * 10) } : {}), ...(b.mass ? { mass: b.mass.map(([low, top, at, holes, roof]): Plan => [low, top, at.map((v, k) => v - (k % 2 ? cz : cx) * 10), holes, roof]) } : {}) });
    const t = l.trees ?? []; for (let k = 0; k + 4 < t.length; k += 5) if (own(t[k], t[k + 2])) trees.push(t[k] - cx, t[k + 1], t[k + 2] - cz, t[k + 3], t[k + 4]);
    const g = l.plants ?? []; for (let k = 0; k + 4 < g.length; k += 5) if (own(g[k], g[k + 1])) plants.push(g[k] - cx, g[k + 1] - cz, g[k + 2], g[k + 3], g[k + 4]);
    for (const q of l.paving ?? []) if (own(q.p[0], q.p[2])) paving.push({ ...q, p: q.p.map((v, k) => v - (k % 3 === 0 ? cx : k % 3 === 2 ? cz : 0)) });
  }
  for (const l of all) for (const f of l.fields ?? []) { const x = f.ring.filter((_, k) => k % 2 === 0), z = f.ring.filter((_, k) => k % 2); if (Math.min(...x) < cx + half && Math.max(...x) > cx - half && Math.min(...z) < cz + half && Math.max(...z) > cz - half) fields.push({ ...f, ring: f.ring.map((v, k) => v - (k % 2 ? cz : cx)) }); }
  return looks.length || trees.length || paving.length || fields.length || plants.length || dry.length ? { looks, trees, paving, fields, plants, ...(dry.length ? { dry } : {}) } : undefined;
}

/** Whether a point is within `reach` of a ring's line. */
function beside(x: number, z: number, r: number[], reach: number) { for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const dx = r[i] - r[j], dz = r[i + 1] - r[j + 1], q = dx * dx + dz * dz, t = q ? Math.max(0, Math.min(1, ((x - r[j]) * dx + (z - r[j + 1]) * dz) / q)) : 0; if ((r[j] + dx * t - x) ** 2 + (r[j + 1] + dz * t - z) ** 2 < reach * reach) return true; } return false; }
type Shape = NonNullable<Listing['looks']>[number] & { mass: Plan[] };
/** Walls and roofs of plans: corners in rows of 3 (x, height, z, in metres), and triangles. The lowest walls go into the ground, which slopes. */
export function raised(plans: Plan[]): { p: number[]; i: number[] } {
  const p: number[] = [], i: number[] = [];
  for (const [low, top, at, holes, roof] of plans) {
    const n = at.length / 2, o = p.length / 3, put = (y: number) => { for (let k = 0; k < n; k++) p.push(at[k * 2] / 10, y, at[k * 2 + 1] / 10); }; put(low || -4); put(top); put(top);
    [0, ...holes].forEach((from, h, all) => { const to = all[h + 1] ?? n; for (let k = from; k < to; k++) { const j = k + 1 < to ? k + 1 : from; i.push(o + k, o + j, o + n + k, o + j, o + n + j, o + n + k); } });
    for (const v of roof) i.push(o + 2 * n + v);
  }
  return { p, i };
}
type Look = NonNullable<Listing['looks']>[number]; type Within = (x: number, z: number, r: number[]) => boolean;
/** Which corners of a tile are the building on an outline, and the highest of them; -1 if it is not here. */
function found(s: Parts, b: Look, within: Within) {
  const p = s.p!, a = s.a!, hit = new Uint8Array(p.length / 4); let own = -1, top = -Infinity;
  // corners that follow each other with one ground, look and height are one part of a building. A part goes when nearly all of it is here: a tower's corners may stick out of the outline, and half of a neighbour's lie on a shared wall
  const base = (v: number) => p[v * 4 + 1] - 2 * p[v * 4 + 3], reach = Math.max(1.2, b.reach ?? 0);
  for (let v = 0, e = 0; v < hit.length; v = e) {
    let here = 0, high = v; for (e = v; e < hit.length && Math.abs(base(e) - base(v)) <= 3 && a[e * 4] === a[v * 4] && a[e * 4 + 1] === a[v * 4 + 1] && a[e * 4 + 2] === a[v * 4 + 2] && a[e * 4 + 3] === a[v * 4 + 3]; e++) { const x = p[e * 4] / 16, z = p[e * 4 + 2] / 16; if (within(x, z, b.ring) || beside(x, z, b.ring, reach)) here++; if (p[e * 4 + 1] > p[high * 4 + 1]) high = e; }
    if (here < (e - v) * 0.75) continue; hit.fill(1, v, e); if (p[high * 4 + 1] > top) { top = p[high * 4 + 1]; own = high; }
  }
  return { hit, own, top };
}
/** More corners, in rows of 3 (x, height over the ground, z, in metres), and triangles for the buildings of a tile, all with one look. */
function put(s: Parts, q: number[], more: number[], ground: number, look: number[], kept: ArrayLike<number> = s.i!) {
  const p = s.p!, a = s.a!, n = p.length / 4, k = q.length / 3, np = new Int16Array((n + k) * 4), na = new Uint8Array((n + k) * 4); np.set(p); na.set(a);
  for (let v = 0; v < k; v++) { const h = q[v * 3 + 1]; np.set([Math.round(q[v * 3] * 16), ground + Math.round(h * 16), Math.round(q[v * 3 + 2] * 16), Math.round(h * 8)], (n + v) * 4); na.set(look, (n + v) * 4); }
  const i = new (n + k > 65535 ? Uint32Array : (s.i!.constructor as Uint16ArrayConstructor))(kept.length + more.length); i.set(kept); for (let t = 0; t < more.length; t++) i[kept.length + t] = more[t] + n; s.p = np; s.a = na; s.i = i;
}
const SLAB = 0.3, POST = 0.11;
/** A roof on posts in place of a building: its walls shrink to the edge of the roof, which gets an underside. */
function shelter(s: Parts, b: Look & { open: number; posts: number[] }, within: Within) {
  if (!s.i) return; const { hit, own, top } = found(s, b, within); if (own < 0 || !s.i.some((v) => hit[v])) return; /* not here, or drawn by something else */ const p = s.p!, a = s.a!, ground = p[own * 4 + 1] - 2 * p[own * 4 + 3], over0 = (k: number) => (b.lie ? Math.max(-1, Math.min(4, b.lie[k / 2] - ground / 16)) : 0), rises = b.posts.flatMap((_, k) => (k % 2 ? [] : [over0(k)])).sort((u, v) => u - v), open = b.open + Math.max(0, rises[rises.length >> 1] ?? 0) /* on a slope the roof is as high over the middle of it as over level ground */, look = [b.style ?? a[own * 4], b.shade ?? a[own * 4 + 1], Math.round(open), b.tint ?? a[own * 4 + 3]], q: number[] = [], more: number[] = []; let eave = Infinity;
  for (let v = 0; v < hit.length; v++) if (hit[v] && p[v * 4 + 3] > 0) eave = Math.min(eave, p[v * 4 + 3]);
  const up = new Uint8Array(hit.length); for (let v = 0; v < hit.length; v++) if (hit[v]) { const over = p[v * 4 + 3], h = over <= 0 ? open - SLAB : open + Math.min(3, (over - eave) / 8); up[v] = over > 0 ? 1 : 0; p[v * 4 + 1] = ground + Math.round(h * 16); p[v * 4 + 3] = Math.round(h * 8); a.set(look, v * 4); }
  for (let t = 0; t + 2 < s.i.length; t += 3) { const c = [s.i[t], s.i[t + 2], s.i[t + 1]]; if (!c.every((v) => up[v])) continue; const [A, B, C] = c.map((v) => [p[v * 4], p[v * 4 + 2]]); if (Math.abs((B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])) < 64) continue; for (const v of c) { more.push(q.length / 3); q.push(p[v * 4] / 16, p[v * 4 + 3] / 8 - SLAB, p[v * 4 + 2] / 16); } }
  /* a box on the ground, `l` half as long along [ux, uz] and `w` half as wide */ const box = (x: number, z: number, top: number, l: number, w: number, ux = 1, uz = 0) => { const o = q.length / 3; for (const y of [-1, top]) for (const [u, v] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) q.push(x + u * l * ux - v * w * uz, y, z + u * l * uz + v * w * ux); for (let c = 0; c < 4; c++) { const j = (c + 1) % 4; more.push(o + c, o + j, o + 4 + c, o + j, o + 4 + j, o + 4 + c); } more.push(o + 4, o + 5, o + 6, o + 4, o + 6, o + 7); };
  for (let k = 0; k + 1 < b.posts.length; k += 2) {
    const x = b.posts[k] / 10, z = b.posts[k + 1] / 10; if (Math.abs(x) > 700 || Math.abs(z) > 700) continue; box(x, z, open - SLAB / 2, POST, POST);
    if (!b.lit || k + 3 >= b.posts.length) continue; const dx = b.posts[k + 2] / 10 - x, dz = b.posts[k + 3] / 10 - z, d = Math.hypot(dx, dz); if (d > 3 && d < 9) box(x + (dx / d) * 1.1, z + (dz / d) * 1.1, 1.6 + over0(k), 0.42, 0.26, dx / d, dz / d); // a pump beside the post, on the way to the next in its row
  }
  put(s, q, more, ground, look);
  if (b.lit) { const l = b.posts, at: number[] = [...(s.pools ?? [])], mx = l.reduce((n, v, k) => (k % 2 ? n : n + v), 0) / (l.length / 2), mz = l.reduce((n, v, k) => (k % 2 ? n + v : n), 0) / (l.length / 2); for (let k = 0; k + 1 < l.length; k += l.length < 16 ? 2 : 4) if (Math.abs(l[k]) < 5000 && Math.abs(l[k + 1]) < 5000) at.push((l[k] * 0.8 + mx * 0.2) / 10, ground / 16 + over0(k), (l[k + 1] * 0.8 + mz * 0.2) / 10, 8); s.pools = new Float32Array(at); }
  if (s.info) for (let t = 0; t < s.info.length; t += 7) if (Math.abs(s.info[t + 5] * 4 - top) < 8 && within((s.info[t] + s.info[t + 2]) / 8, -(s.info[t + 1] + s.info[t + 3]) / 8, b.ring)) s.info[t + 5] = Math.round(ground / 4 + open * 4);
}
/** Another shape for a building of the tile: what stands on its outline goes, and the new one takes its ground, style and shade. A tile without the building gets nothing. */
function reshape(s: Parts, b: Shape, within: Within) {
  if (!s.i) return; const p = s.p!, a = s.a!, old = s.i, { hit, own, top } = found(s, b, within); if (own < 0) return; const ground = p[own * 4 + 1] - 2 * p[own * 4 + 3], { p: q, i: more } = raised(b.mass), kept: number[] = []; let high = 0;
  for (let t = 0; t + 2 < old.length; t += 3) if (!(hit[old[t]] && hit[old[t + 1]] && hit[old[t + 2]])) kept.push(old[t], old[t + 1], old[t + 2]);
  for (let v = 1; v < q.length; v += 3) high = Math.max(high, q[v]);
  put(s, q, more, ground, [b.style ?? a[own * 4], b.shade ?? a[own * 4 + 1], Math.min(255, Math.round(high)), b.tint ?? a[own * 4 + 3]], kept);
  if (s.info) for (let t = 0; t < s.info.length; t += 7) if (Math.abs(s.info[t + 5] * 4 - top) < 8 && within((s.info[t] + s.info[t + 2]) / 8, -(s.info[t + 1] + s.info[t + 3]) / 8, b.ring)) s.info[t + 5] = Math.round((ground + high * 16) / 4);
}
export function enrich(s: Parts, l: Listing) {
  const within = (x: number, z: number, r: number[]) => { let odd = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd; return odd; };
  if (s.p && s.a) for (const b of l.looks ?? []) {
    if (b.mass) { reshape(s, b as Shape, within); continue; }
    if (b.posts) { shelter(s, b as Look & { open: number; posts: number[] }, within); continue; }
    if (b.gone) { if (!s.i) continue; const p = s.p, i = s.i, hit = new Uint8Array(p.length / 4); let n = 0; for (let v = 0; v < hit.length; v++) if (within(p[v * 4] / 16, p[v * 4 + 2] / 16, b.ring) || (b.reach && beside(p[v * 4] / 16, p[v * 4 + 2] / 16, b.ring, b.reach))) hit[v] = 1; for (let k = 0; k + 2 < i.length; k += 3) if (!(hit[i[k]] && hit[i[k + 1]] && hit[i[k + 2]])) { i[n++] = i[k]; i[n++] = i[k + 1]; i[n++] = i[k + 2]; } s.i = i.slice(0, n) as typeof i; continue; }
    const p = s.p, a = s.a; let top = -Infinity, base = 0, tall = 0, eave = Infinity; if (b.pitch) for (let v = 0; v < p.length; v += 4) if (p[v + 3] > 0 && p[v + 3] < eave && within(p[v] / 16, p[v + 2] / 16, b.ring)) eave = p[v + 3]; if (b.high) for (let v = 0; v < p.length; v += 4) if (p[v + 3] / 8 > tall && within(p[v] / 16, p[v + 2] / 16, b.ring)) tall = p[v + 3] / 8;
    for (let v = 0; v < p.length; v += 4) {
      if (!within(p[v] / 16, p[v + 2] / 16, b.ring)) continue; const ground = p[v + 1] - 2 * p[v + 3]; // the fourth of a corner is its height over the building's own ground, in 1/8 m
      if (b.style !== undefined) a[v] = b.style; if (b.tint !== undefined) a[v + 3] = b.tint; if (b.shade !== undefined) a[v + 1] = b.shade;
      if (tall) { top = Math.max(top, p[v + 1]); base = ground; if (p[v + 3] > 0) { const h = (p[v + 3] / 8) * (b.high! / tall); p[v + 1] = ground + Math.round(h * 16); p[v + 3] = Math.round(h * 8); } a[v + 2] = Math.round(b.high!); }
      if (b.open !== undefined) { top = Math.max(top, p[v + 1]); base = ground; const h = p[v + 3] <= 0 ? b.open - 0.3 : b.open + (b.pitch ? Math.min(2, (p[v + 3] - eave) / 8) : 0); p[v + 1] = ground + Math.round(h * 16); p[v + 3] = Math.round(h * 8); a[v + 2] = Math.round(b.open); }
    }
    if (s.info && top > -Infinity) for (let k = 0; k < s.info.length; k += 7) if (Math.abs(s.info[k + 5] * 4 - top) < 8 && within((s.info[k] + s.info[k + 2]) / 8, -(s.info[k + 1] + s.info[k + 3]) / 8, b.ring)) s.info[k + 5] = Math.round(base / 4 + (b.open ?? b.high!) * 4);
  }
  if (s.wp && s.wi) for (const r of l.dry ?? []) { const p: Int16Array = s.wp, i: Uint16Array | Uint32Array = s.wi, off = (v: number) => { const x = p[v * 4] / 16, z = p[v * 4 + 2] / 16; return within(x, z, r) || beside(x, z, r, 1.5); }; let n = 0; for (let k = 0; k + 2 < i.length; k += 3) if (!(off(i[k]) && off(i[k + 1]) && off(i[k + 2]))) { i[n++] = i[k]; i[n++] = i[k + 1]; i[n++] = i[k + 2]; } s.wi = i.slice(0, n) as typeof i; }
  if (s.t && l.trees?.length) {
    const t = l.trees, n = t.length / 5, m = s.t.length / 4, p = new Int16Array((n + m) * 4), c = new Uint8Array(n + m); p.set(s.t, n * 4); if (s.c) c.set(s.c, n); // first in the list, as a slower machine and a far view draw only the first of a square's trees
    for (let k = 0; k < n; k++) { for (let q = 0; q < 3; q++) p[k * 4 + q] = Math.round(t[k * 5 + q] * 16); p[k * 4 + 3] = Math.round(t[k * 5 + 3] * 10); c[k] = Math.round(t[k * 5 + 4] * 10); }
    s.t = p; if (s.c) s.c = c;
  }
  if (s.op && s.oa && s.oi) for (const f of l.fields ?? []) for (let t = 0; t < s.oi.length; t += 3) {
    const c = [s.oi[t], s.oi[t + 1], s.oi[t + 2]]; if (s.oa[c[0] * 4] !== 3 || !s.oa[c[0] * 4 + 2]) continue; const mid = (o: number) => c.reduce((n, v) => n + s.op![v * 4 + o], 0) / 48;
    if (within(mid(0), mid(2), f.ring)) for (const v of c) s.oa.set([f.turn, f.kind, f.num], v * 4 + 1);
  }
  if (s.op && s.oa && s.oi) for (const q of l.paving ?? []) {
    const op: Int16Array = s.op!, oa: Uint8Array = s.oa!, oi: Uint16Array | Uint32Array = s.oi!, n = op.length / 4, k = q.p.length / 3, p = new Int16Array((n + k) * 4), a = new Uint8Array((n + k) * 4); p.set(op); a.set(oa);
    for (let v = 0; v < k; v++) { p.set([Math.round(q.p[v * 3] * 16), Math.round(q.p[v * 3 + 1] * 16), Math.round(q.p[v * 3 + 2] * 16), 0], (n + v) * 4); a.set([q.mat, q.turn ?? 128, q.kind ?? 0, q.info ?? 64], (n + v) * 4); }
    let at = oi.length; for (let t = 0; t < oi.length; t += 3) if (a[oi[t] * 4] >= OVER) { at = t; break; } // what is later in the list is drawn on top
    const i = new (n + k > 65535 ? Uint32Array : (oi.constructor as Uint16ArrayConstructor))(oi.length + q.i.length); i.set(oi.subarray(0, at)); i.set(q.i.map((v) => v + n), at); i.set(oi.subarray(at), at + q.i.length); s.op = p; s.oa = a; s.oi = i;
  }
}
