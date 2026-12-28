/**
 * What is known of single places beyond the city's map data: how their buildings look, open carports, young trees, paving. Made by tools/bake/listings.py from small files
 * that a person writes, and put into the tiles as they load, so that a better look at one place needs no new bake. In here, as the tile worker does it.
 */
export interface Listing {
  name?: string; town?: string; updated?: string; from?: string;
  /** buildings: an outline, x, z, x, z, .. in metres, and what is different: the style (see buildings.ts), the shade from 0 to 255, or for an open roof on posts the height of its top in metres; with `pitch` that roof keeps its slopes; `high` is how high the building is where the map's own guess is wrong; with `gone` it is not drawn, as something better is, but can still be clicked */ looks?: { ring: number[]; gone?: 1; /** how far outside the ring it is looked for, in metres, set for coarse tiles */ reach?: number; style?: number; tint?: number; shade?: number; open?: number; pitch?: number; high?: number }[];
  /** trees, rows of 5: x, height of the ground, z, height and crown, in metres */ trees?: number[];
  /** circles, x, z and radius, where trees that a survey saw are gone */ felled?: [number, number, number][];
  /** paving: the material (see MAT in tools/bake/bake.py), corners in rows of 3: x, height, z, and triangles */ paving?: { mat: number; /** a number of its own for the material, 64 if not given */ info?: number; /** for a strip of a farm field: which way its rows run and what grows there, as tools/bake/farms.py has them */ turn?: number; kind?: number; p: number[]; i: number[] }[];
  /** rings, x, z, x, z, .. in metres, of water on the map that is no pond: a painted pool lies there */ dry?: number[][];
  /** plants of garden beds, rows of 5: x, z, half the width in metres, the kind (gardens.ts) and a number of its own from 0 to 1 */ plants?: number[];
  /** farm fields the map knows no crop of: an outline, which way the rows run, what grows there and in what state */ fields?: { ring: number[]; turn: number; kind: number; num: number }[];
}
interface Parts { p?: Int16Array; i?: Uint16Array | Uint32Array; a?: Uint8Array; info?: Int16Array; t?: Int16Array; c?: Uint8Array; op?: Int16Array; oa?: Uint8Array; oi?: Uint16Array | Uint32Array; wp?: Int16Array; wi?: Uint16Array | Uint32Array }
/** the first material that lies on paving: pools and all ways */ const OVER = 26;

/** Coarse tiles have simpler outlines, a few metres off, so what is gone there is looked for in a wider ring. */
export const loosely = (all: Listing[], reach = 5): Listing[] => all.map((l) => (l.looks?.some((b) => b.gone) ? { ...l, looks: l.looks.map((b) => (b.gone ? { ...b, reach } : b)) } : l));
/** Only the buildings that are gone, which is all that a far view need know. */
export const vanished = (all: Listing[]): Listing[] => loosely(all).flatMap((l) => { const looks = l.looks?.filter((b) => b.gone); return looks?.length ? [{ looks }] : []; });

/** The part of `all` in the square of `half` metres around (cx, cz), in its own metres. A thing belongs to the tile its first corner is in, except buildings, which are looked for everywhere near. */
export function near(all: Listing[], cx: number, cz: number, half = 500): Listing | undefined {
  const own = (x: number, z: number) => x >= cx - half && x < cx + half && z >= cz - half && z < cz + half, looks: Listing['looks'] = [], trees: number[] = [], paving: Listing['paving'] = [], fields: Listing['fields'] = [], plants: number[] = [], dry: number[][] = [];
  for (const l of all) {
    for (const r of l.dry ?? []) if (Math.abs(r[0] - cx) < half + 200 && Math.abs(r[1] - cz) < half + 200) dry.push(r.map((v, k) => v - (k % 2 ? cz : cx)));
    for (const b of l.looks ?? []) if (Math.abs(b.ring[0] - cx) < half + 200 && Math.abs(b.ring[1] - cz) < half + 200) looks.push({ ...b, ring: b.ring.map((v, k) => v - (k % 2 ? cz : cx)) });
    const t = l.trees ?? []; for (let k = 0; k + 4 < t.length; k += 5) if (own(t[k], t[k + 2])) trees.push(t[k] - cx, t[k + 1], t[k + 2] - cz, t[k + 3], t[k + 4]);
    const g = l.plants ?? []; for (let k = 0; k + 4 < g.length; k += 5) if (own(g[k], g[k + 1])) plants.push(g[k] - cx, g[k + 1] - cz, g[k + 2], g[k + 3], g[k + 4]);
    for (const q of l.paving ?? []) if (own(q.p[0], q.p[2])) paving.push({ ...q, p: q.p.map((v, k) => v - (k % 3 === 0 ? cx : k % 3 === 2 ? cz : 0)) });
  }
  for (const l of all) for (const f of l.fields ?? []) { const x = f.ring.filter((_, k) => k % 2 === 0), z = f.ring.filter((_, k) => k % 2); if (Math.min(...x) < cx + half && Math.max(...x) > cx - half && Math.min(...z) < cz + half && Math.max(...z) > cz - half) fields.push({ ...f, ring: f.ring.map((v, k) => v - (k % 2 ? cz : cx)) }); }
  return looks.length || trees.length || paving.length || fields.length || plants.length || dry.length ? { looks, trees, paving, fields, plants, ...(dry.length ? { dry } : {}) } : undefined;
}

/** Whether a point is within `reach` of a ring's line. */
function beside(x: number, z: number, r: number[], reach: number) { for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) { const dx = r[i] - r[j], dz = r[i + 1] - r[j + 1], q = dx * dx + dz * dz, t = q ? Math.max(0, Math.min(1, ((x - r[j]) * dx + (z - r[j + 1]) * dz) / q)) : 0; if ((r[j] + dx * t - x) ** 2 + (r[j + 1] + dz * t - z) ** 2 < reach * reach) return true; } return false; }
export function enrich(s: Parts, l: Listing) {
  const within = (x: number, z: number, r: number[]) => { let odd = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd; return odd; };
  if (s.p && s.a) for (const b of l.looks ?? []) {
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
