/**
 * Driveways of houses. The map has few of those in a suburb, so where one is missing it is assumed: from the end of the house's front, or the part that
 * stands forward, as garages do, straight out to the street's real edge. A house gets none where the map has one already, where no street is near, or
 * where it would cross another building. Metres in the tile's own frame throughout. City.json "lawns" turns it on, with the grass of the yards.
 */
import { gardens, type Garden, type Strip } from './gardens.ts';
import { facing } from './porches.ts';

/** Squares of the ground map along a tile's side, and their size in metres. */
export const CELLS = 250, CELL = 4;
const PARKING = 16, SIDEWALK = 27, SERVICE = 29, /** land that may be a lawn */ OPEN = new Set([0, 10, 13]), /** what a mower goes round or over on its way: shops' and works' land, car parks, walks and drives */ PASS = new Set([0, 10, 11, 12, 13, 16, 27, 28, 29]), /** water, pitches, courts, car parks, pools and rails: nobody drives over them to a garage */ BARRED = new Set([4, 5, 6, 7, 8, 14, 16, 18, 19, 20, 21, 22, 23, 26, 33, 34, 35]);
/** What the ground is made of, a byte to each square of a tile, the last drawn on top. Rows run north to south. Arguments are as in the tile: `p` rows of 4 in 1/16 m, `a` rows of 4 with the material first. */
export function groundMap(p: Int16Array, a: Uint8Array, i: ArrayLike<number>): Uint8Array {
  const out = new Uint8Array(CELLS * CELLS), at = (v: number) => v / 16 / CELL + CELLS / 2;
  for (let t = 0; t + 2 < i.length; t += 3) {
    const [A, B, C] = [i[t] * 4, i[t + 1] * 4, i[t + 2] * 4], m = a[A], ax = at(p[A]), az = at(p[A + 2]), bx = at(p[B]), bz = at(p[B + 2]), cx = at(p[C]), cz = at(p[C + 2]), area = (bx - ax) * (cz - az) - (bz - az) * (cx - ax); if (!area) continue;
    // a drive is narrower than a square: take in every square it comes near
    const g = m === SERVICE ? 0.5 : 0, x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx) - g)), x1 = Math.min(CELLS - 1, Math.floor(Math.max(ax, bx, cx) + g)), z0 = Math.max(0, Math.floor(Math.min(az, bz, cz) - g)), z1 = Math.min(CELLS - 1, Math.floor(Math.max(az, bz, cz) + g)), s = Math.sign(area), side = (ux: number, uz: number, vx: number, vz: number, x: number, z: number) => ((vx - ux) * (z - uz) - (vz - uz) * (x - ux)) * s >= -g * Math.hypot(vx - ux, vz - uz);
    for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (side(ax, az, bx, bz, x + 0.5, z + 0.5) && side(bx, bz, cx, cz, x + 0.5, z + 0.5) && side(cx, cz, ax, az, x + 0.5, z + 0.5)) out[z * CELLS + x] = m;
  }
  return out;
}
const lot = (x: number, z: number, k: number) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };

export interface Drive { /** the garage door */ x: number; z: number; /** where it meets the street */ sx: number; sz: number; wide: number; paved: 'concrete' | 'asphalt' }
/** A house and its yard: the middle, the way to the street as an angle from east towards south, and half its width and depth. */
export interface Home { x: number; z: number; turn: number; w: number; d: number; /** a number of its own, the same seen from any tile */ own: number; /** no street is near, so nobody knows its front */ lost?: true; /** no house, see halls() */ hall?: true }
/** Buildings too big for one family, with grass of their own to keep: mansions, churches, schools, flats, offices. They get no driveway or garden. */
export function halls(info: Int16Array, streets: Float32Array, ground: Uint8Array): Home[] {
  const out: Home[] = [];
  for (let k = 0; k + 6 < info.length; k += 7) {
    const w = Math.abs(info[k + 2] - info[k]) / 4, d = Math.abs(info[k + 3] - info[k + 1]) / 4, x = (info[k] + info[k + 2]) / 8, z = -(info[k + 1] + info[k + 3]) / 8; if (w < 7.5 || d < 7.5 || w * d < 80 || Math.max(w, d) > 220 || (w <= 36 && d <= 36 && info[k + 5] / 4 - info[k + 4] / 4 <= 13)) continue;
    if (!OPEN.has(ground[Math.floor(z / CELL + CELLS / 2) * CELLS + Math.floor(x / CELL + CELLS / 2)] ?? 255)) continue;
    const near: number[] = []; for (let q = 0; q + 3 < streets.length; q += 4) if (Math.abs(streets[q] - x) < 90 && Math.abs(streets[q + 1] - z) < 90) near.push(streets[q], streets[q + 1], streets[q + 2], streets[q + 3]);
    const f = near.length ? facing(x, z, Float32Array.from(near)) : null; out.push({ x, z, turn: f ? Math.atan2(f[1], f[0]) : Math.PI / 2, w: w / 2, d: d / 2, own: lot(x, z, 7), hall: true });
  }
  return out;
}
/** What became of the houses of a tile. */
export interface Tally { homes: number; built: number; mapped: number; far: number; blocked: number }
const /** metres from the door to the street at most and at least */ LONG = 38, SHORT = 3, G = 32;
/** The driveways of a tile's houses. `info` rows of 7 as in porches(), `walls` as wallsOf(), `streets` as streetsOf(), `ground` as groundMap(). */
export function drives(info: Int16Array, walls: Float32Array, streets: Float32Array, ground: Uint8Array): { drives: Drive[]; tally: Tally; homes: Home[] } {
  const homes: Home[] = [];
  const tally: Tally = { homes: 0, built: 0, mapped: 0, far: 0, blocked: 0 }, out: Drive[] = [], key = (x: number, z: number) => Math.floor(x / G) * 4096 + Math.floor(z / G), grid = (n: number, step: number, src: Float32Array) => { const m = new Map<number, number[]>(); for (let k = 0; k + step <= n; k += step) for (let x = Math.floor(Math.min(src[k], src[k + 2]) / G); x <= Math.floor(Math.max(src[k], src[k + 2]) / G); x++) for (let z = Math.floor(Math.min(src[k + 1], src[k + 3]) / G); z <= Math.floor(Math.max(src[k + 1], src[k + 3]) / G); z++) { const c = x * 4096 + z, l = m.get(c); if (l) l.push(k); else m.set(c, [k]); } return m; };
  const nearW = grid(walls.length, 7, walls), nearS = grid(streets.length, 4, streets), under = (x: number, z: number) => ground[Math.floor(z / CELL + CELLS / 2) * CELLS + Math.floor(x / CELL + CELLS / 2)] ?? 0;
  const around = (m: Map<number, number[]>, x0: number, z0: number, x1: number, z1: number) => { const s = new Set<number>(); for (let a = Math.floor(x0 / G); a <= Math.floor(x1 / G); a++) for (let b = Math.floor(z0 / G); b <= Math.floor(z1 / G); b++) for (const k of m.get(a * 4096 + b) ?? []) s.add(k); return [...s]; };
  /** how far along a ray an edge lies, or nothing */
  const hit = (x: number, z: number, dx: number, dz: number, s: Float32Array, k: number) => { const ux = s[k + 2] - s[k], uz = s[k + 3] - s[k + 1], c = dx * uz - dz * ux; if (Math.abs(c) < 1e-6) return Infinity; const wx = s[k] - x, wz = s[k + 1] - z, t = (wx * uz - wz * ux) / c, v = (wx * dz - wz * dx) / c; return t > 0 && v >= 0 && v <= 1 ? t : Infinity; };
  for (let k = 0; k + 6 < info.length; k += 7) {
    const X0 = Math.min(info[k], info[k + 2]) / 4, X1 = Math.max(info[k], info[k + 2]) / 4, Z0 = Math.min(-info[k + 1], -info[k + 3]) / 4, Z1 = Math.max(-info[k + 1], -info[k + 3]) / 4, y = info[k + 4] / 4, w = X1 - X0, d = Z1 - Z0;
    if (w < 7.5 || d < 7.5 || w > 36 || d > 36 || w * d < 80 || info[k + 5] / 4 - y > 13) continue; // sheds and garages, and what is too big for one family
    const x = (X0 + X1) / 2, z = (Z0 + Z1) / 2, here = under(x, z); if (BARRED.has(here) || here === 11 || here === 12 || here === 13) continue; tally.homes++; const home: Home = { x, z, turn: Math.PI / 2, w: w / 2, d: d / 2, own: lot(x, z, 7) }; homes.push(home);
    const S = around(nearS, X0 - LONG, Z0 - LONG, X1 + LONG, Z1 + LONG), near = new Float32Array(S.length * 4); S.forEach((q, n) => near.set(streets.subarray(q, q + 4), n * 4)); const f = S.length ? facing(x, z, near) : null; if (!f) { tally.far++; home.lost = true; continue; } home.turn = Math.atan2(f[1], f[0]);
    let mapped = false; for (let a = X0 - 6; a <= X1 + 6 && !mapped; a += CELL) for (let b = Z0 - 6; b <= Z1 + 6; b += CELL) { const m = under(a, b); if (m === SERVICE || m === PARKING) { mapped = true; break; } } if (mapped) { tally.mapped++; continue; }
    const mine: number[] = [], others: number[] = []; for (const q of around(nearW, X0 - LONG, Z0 - LONG, X1 + LONG, Z1 + LONG)) { const u = (walls[q] + walls[q + 2]) / 2, v = (walls[q + 1] + walls[q + 3]) / 2; (u > X0 - 0.5 && u < X1 + 0.5 && v > Z0 - 0.5 && v < Z1 + 0.5 ? mine : others).push(q); }
    const long = (q: number) => Math.hypot(walls[q + 2] - walls[q], walls[q + 3] - walls[q + 1]), out1 = (q: number) => walls[q] * f[0] + walls[q + 1] * f[1];
    // the walls that look at the street, the one standing furthest forward first: that is mostly the garage
    const fronts = mine.filter((q) => walls[q + 5] * f[0] + walls[q + 6] * f[1] > 0.8 && long(q) >= 4).sort((a, b) => out1(b) - out1(a)); let reached = false, done = false;
    for (const q of fronts) {
      const L = long(q), wide = L >= 6.6 ? 5.4 : 3.2, ux = (walls[q + 2] - walls[q]) / L, uz = (walls[q + 3] - walls[q + 1]) / L, nx = walls[q + 5], nz = walls[q + 6], in1 = wide / 2 + 0.4, ends = L < wide + 1.6 ? [L / 2] : lot(x, z, 5) < 0.5 ? [in1, L - in1] : [L - in1, in1];
      for (const e of ends) {
        const gx = walls[q] + ux * e, gz = walls[q + 1] + uz * e; let t = Infinity; for (const s of S) t = Math.min(t, hit(gx, gz, nx, nz, streets, s)); if (t > LONG || t < SHORT) continue; reached = true;
        let clear = true; for (const o of [-1, 0, 1]) { const sx = gx + ux * o * (wide / 2 + 0.3) + nx * 0.3, sz = gz + uz * o * (wide / 2 + 0.3) + nz * 0.3; for (const b of [...others, ...mine]) if (hit(sx, sz, nx, nz, walls, b) < t) { clear = false; break; } if (!clear) break; }
        for (let s = 2; clear && s < t - 2; s += 2) if (BARRED.has(under(gx + nx * s, gz + nz * s))) clear = false;
        const sx = gx + nx * t, sz = gz + nz * t; if (clear) for (const v of out) if (Math.hypot(v.sx - sx, v.sz - sz) < (v.wide + wide) / 2 + 0.5) { clear = false; break; }
        if (!clear) continue; out.push({ x: gx, z: gz, sx, sz, wide, paved: lot(x, z, 6) < 0.78 ? 'concrete' : 'asphalt' }); done = true; break;
      }
      if (done) break;
    }
    if (done) tally.built++; else if (reached) tally.blocked++; else tally.far++;
  }
  return { drives: out, tally, homes };
}
/** Trees whose trunk would stand in a driveway step to its nearer edge: the map lays the driveways out itself, and a trunk is known to a few metres. `t` rows of x, height, z in 1/16 m and how tall,
 * changed in place; `high` as in paving(). Gives how many moved. */
export function freeDrives(t: Int16Array, list: Drive[], high: (x: number, z: number) => number): number {
  const at = new Map<number, Drive[]>(), S = 16, key = (x: number, z: number) => Math.floor(x / S) * 4096 + Math.floor(z / S); let moved = 0;
  for (const d of list) { const w = d.wide / 2 + 1.5; for (let x = Math.floor((Math.min(d.x, d.sx) - w) / S); x <= Math.floor((Math.max(d.x, d.sx) + w) / S); x++) for (let z = Math.floor((Math.min(d.z, d.sz) - w) / S); z <= Math.floor((Math.max(d.z, d.sz) + w) / S); z++) { const k = x * 4096 + z, l = at.get(k); if (l) l.push(d); else at.set(k, [d]); } }
  for (let k = 0; k < t.length; k += 4) {
    const x = t[k] / 16, z = t[k + 2] / 16; for (const d of at.get(key(x, z)) ?? []) {
      const L = Math.hypot(d.sx - d.x, d.sz - d.z), ux = (d.sx - d.x) / L, uz = (d.sz - d.z) / L, s = (x - d.x) * ux + (z - d.z) * uz, o = (z - d.z) * ux - (x - d.x) * uz, free = d.wide / 2 + 0.6; if (s < -0.5 || s > L + 0.5 || Math.abs(o) >= free) continue;
      const by = (o < 0 ? -free : free) - o, nx = x - uz * by, nz = z + ux * by; if (Math.max(Math.abs(nx), Math.abs(nz)) > 500) break; t[k] = Math.round(nx * 16); t[k + 2] = Math.round(nz * 16); t[k + 1] = Math.round(high(nx, nz) * 16); moved++; break;
    }
  }
  return moved;
}
/** What the tile worker is asked for a tile's yards, and gives back. */
export interface YardJob { info: Int16Array; walls: Float32Array; streets: Float32Array; ground: Uint8Array; /** the file of the tile's real lots, where the city has one */ url?: string }
/** The real lots of a tile, in tenths of a metre: outlines, and the lines two of them share, the second lot on the right hand; see city.json "lots". */
export interface Plat { l: number[][]; s: number[][] }
export interface Yards { garden: Garden; drives: Drive[]; tally: Tally; homes: Home[]; lots: Lots | null }
/** Whose land is whose, once the houses over the edges of the tile are known too: `homes` holds both, and `url` is as above. */
export interface EdgeJob { homes: Home[]; url?: string; /** as groundMap() */ ground?: Uint8Array }
export const divide = (homes: Home[], plat?: Plat | null, ground?: Uint8Array): Lots | null => { if (!homes.length) return null; const l = ground ? spread(lots(homes, REACH), homes, ground) : lots(homes); return plat ? platted(l, homes, plat) : l; };
/** The houses of a tile next door that matter to this one, `dx` and `dz` metres from its middle: those whose yard may reach over the edge. */
export const nextDoor = (homes: Home[], dx: number, dz: number): Home[] => homes.filter((h) => Math.abs(h.x + dx) < 500 + REACH && Math.abs(h.z + dz) < 500 + REACH).map((h) => ({ ...h, x: h.x + dx, z: h.z + dz }));
export function yards(j: YardJob, plat?: Plat | null): Yards { const r = drives(j.info, j.walls, j.streets, j.ground), all = [...r.homes, ...halls(j.info, j.streets, j.ground)]; return { drives: r.drives, tally: r.tally, homes: all, lots: divide(all, plat, j.ground), garden: gardens(r.homes, j.walls, r.drives, j.ground, j.streets) }; }
/** The driveways, and the beds and walks of gardens, as ground of the tile's own kind: corners and triangles for the material that draws streets. `high` gives the height of the ground at a place in the tile. */
export function paving(list: Drive[], high: (x: number, z: number) => number, strips: Strip[] = []): Paving | null { const it = pavingBy(list, high, strips); for (;;) { const r = it.next(); if (r.done) return r.value; } }
export interface Paving { p: Int16Array; a: Uint8Array; i: Uint32Array }
/** The same with a pause after every few: a tile full of houses takes 20 ms. */
export function* pavingBy(list: Drive[], high: (x: number, z: number) => number, strips: Strip[] = [], few = 24): Generator<void, Paving | null, void> {
  let c = 0;
  if (!list.length && !strips.length) return null; const p: number[] = [], a: number[] = [], i: number[] = [];
  for (const d of list) {
    if (++c % few === 0) yield; const L = Math.hypot(d.sx - d.x, d.sz - d.z), dx = (d.sx - d.x) / L, dz = (d.sz - d.z) / L, n = Math.max(2, Math.ceil(L / 3)), m = d.paved === 'concrete' ? SIDEWALK : SERVICE;
    for (let k = 0; k <= n; k++) {
      const s = (L * k) / n, flare = k === n ? 0.9 : 0, first = p.length / 4; // it widens where it meets the street
      for (const o of [-1, 1]) { const x = d.x + dx * s - dz * o * (d.wide / 2 + flare), z = d.z + dz * s + dx * o * (d.wide / 2 + flare); p.push(Math.round(x * 16), Math.round((high(x, z) + 0.07) * 16), Math.round(z * 16), Math.round(s * 4)); a.push(m, o < 0 ? 0 : 255, Math.round(d.wide * 4), 65); }
      if (k) i.push(first - 2, first - 1, first, first - 1, first + 1, first);
    }
  }
  for (const s of strips) {
    if (++c % few === 0) yield; const L = Math.hypot(s.x1 - s.x0, s.z1 - s.z0), dx = (s.x1 - s.x0) / L, dz = (s.z1 - s.z0) / L, n = Math.max(1, Math.ceil(L / 4));
    for (let k = 0; k <= n; k++) {
      const first = p.length / 4; for (const o of [-1, 1]) { const x = s.x0 + dx * ((L * k) / n) - (dz * o * s.wide) / 2, z = s.z0 + dz * ((L * k) / n) + (dx * o * s.wide) / 2; p.push(Math.round(x * 16), Math.round((high(x, z) + 0.07) * 16), Math.round(z * 16), Math.round(((L * k) / n) * 4)); a.push(s.m, o < 0 ? 0 : 255, Math.round(s.wide * 4), 65); }
      if (k) i.push(first - 2, first - 1, first, first - 1, first + 1, first);
    }
  }
  yield; const P = Int16Array.from(p); yield; return { p: P, a: Uint8Array.from(a), i: Uint32Array.from(i) };
}
/** How far from a house its yard is looked for, how far the yard goes past the side walls and past the front and back, and houses in a row of the table. */
const YARD = 60, SIDE = 20, DEEP = 34, ROW = 64, NEAREST = 6, /** how far from the building the grass is mown where nothing ends it sooner */ REACH = 150;
/** Some who live on their own out in the country mow round the house and leave the rest for hay; nobody knows which, so one in five is drawn by lot. */
const hay = (h: Home, homes: Home[]) => !h.hall && lot(h.own * 91.7, h.own * 13.1, 11) < 0.2 && homes.reduce((n, q) => n + (Math.abs(q.x - h.x) < 80 && Math.abs(q.z - h.z) < 80 ? 1 : 0), 0) <= 2;
/** The line between two yards, as plats draw it: midway between the walls of houses in a row, square to their street; midway between the backs of houses on two
 * streets; and square to the way from one to the other where the houses stand at an angle, as round a turning circle. Above 0 a place is on b's side, in metres. */
export function beyond(x: number, z: number, a: Home, b: Home): number {
  const fx = Math.cos(a.turn), fz = Math.sin(a.turn), gx = Math.cos(b.turn), gz = Math.sin(b.turn), c = fx * gx + fz * gz, dx = b.x - a.x, dz = b.z - a.z;
  if (Math.abs(c) > 0.9) {
    let ax = fx + Math.sign(c) * gx, az = fz + Math.sign(c) * gz; const l = Math.hypot(ax, az); ax /= l; az /= l; const v = dx * ax + dz * az, u = -dx * az + dz * ax, side = Math.abs(u) - a.w - b.w, deep = Math.abs(v) - a.d - b.d;
    if (side > deep) return ((x - a.x) * -az + (z - a.z) * ax) * Math.sign(u) - (a.w + Math.abs(u) - b.w) / 2; return ((x - a.x) * ax + (z - a.z) * az) * Math.sign(v) - (a.d + Math.abs(v) - b.d) / 2;
  }
  const l = Math.max(0.01, Math.hypot(dx, dz)); return ((x - a.x) * dx + (z - a.z) * dz) / l - l / 2;
}
/** Whose yard each square of a tile is, and whose is over the nearest line, counted from 1, as two bytes each, so that the line can be drawn exactly;
 * and the houses, two entries of four each: place, turn and own number, then half the width and depth. */
export interface Lots { map: Uint8Array; table: Float32Array; rows: number }
export function lots(homes: Home[], /** how far from a house, in metres */ far = YARD): Lots {
  const map = new Uint8Array(CELLS * CELLS * 4), who = new Uint16Array(CELLS * CELLS * NEAREST), how = new Float32Array(CELLS * CELLS * NEAREST).fill(far * far), rows = Math.max(1, Math.ceil(homes.length / ROW)), table = new Float32Array(rows * ROW * 8), n = Math.ceil(far / CELL);
  homes.forEach((h, k) => {
    table.set([h.x, h.z, h.turn, h.own, h.w, h.d, SIDE, DEEP], k * 8); const X = Math.floor(h.x / CELL + CELLS / 2), Z = Math.floor(h.z / CELL + CELLS / 2);
    for (let z = Math.max(0, Z - n); z <= Math.min(CELLS - 1, Z + n); z++) for (let x = Math.max(0, X - n); x <= Math.min(CELLS - 1, X + n); x++) {
      const o = (z * CELLS + x) * NEAREST, d = ((x + 0.5 - CELLS / 2) * CELL - h.x) ** 2 + ((z + 0.5 - CELLS / 2) * CELL - h.z) ** 2; let j = NEAREST; while (j > 0 && d < how[o + j - 1]) j--; if (j === NEAREST) continue;
      for (let m = NEAREST - 1; m > j; m--) { how[o + m] = how[o + m - 1]; who[o + m] = who[o + m - 1]; } how[o + j] = d; who[o + j] = k + 1;
    }
  });
  for (let c = 0; c < CELLS * CELLS; c++) {
    const o = c * NEAREST; let a = who[o]; if (!a) continue; const x = ((c % CELLS) + 0.5 - CELLS / 2) * CELL, z = (Math.floor(c / CELLS) + 0.5 - CELLS / 2) * CELL;
    for (let turn = 0; turn < 2; turn++) for (let m = 0; m < NEAREST; m++) { const b = who[o + m]; if (b && b !== a && beyond(x, z, homes[a - 1], homes[b - 1]) > 0) a = b; }
    let b = 0, near = -Infinity; for (let m = 0; m < NEAREST; m++) { const q = who[o + m]; if (!q || q === a) continue; const e = beyond(x, z, homes[a - 1], homes[q - 1]); if (e > near) { near = e; b = q; } }
    map[c * 4] = a & 255; map[c * 4 + 1] = a >> 8; map[c * 4 + 2] = b & 255; map[c * 4 + 3] = b >> 8;
  }
  return { map, table, rows };
}
/** Whoever has open grass beyond the near yard mows that too: from each building outwards, until a street, trees, water or a field, or REACH. `l` says whose each square would be, as far as REACH; this takes away what nobody gets to. */
export function spread(l: Lots, homes: Home[], ground: Uint8Array): Lots {
  const N = CELLS * CELLS, who = new Uint16Array(N), rings: number[][] = Array.from({ length: REACH + 1 }, () => []), middle = (c: number) => (c + 0.5 - CELLS / 2) * CELL, cell = (v: number) => Math.min(CELLS - 1, Math.max(0, Math.floor(v / CELL + CELLS / 2))), { map, table } = l;
  const go = (c: number, k: number) => { const h = homes[k - 1], d = Math.hypot(middle(c % CELLS) - h.x, middle(Math.floor(c / CELLS)) - h.z); return d < REACH ? Math.floor(d) : -1; };
  homes.forEach((h, k) => { const c = cell(h.z) * CELLS + cell(h.x), r = go(c, k + 1); if (r >= 0) rings[r].push(c, k + 1); });
  for (let r = 0; r <= REACH; r++) for (let q = 0; q < rings[r].length; q += 2) {
    const c = rings[r][q], k = rings[r][q + 1]; if (who[c]) continue; const h = homes[k - 1], x = c % CELLS; if (!PASS.has(ground[c]) && r > Math.max(h.w, h.d)) continue; who[c] = k;
    for (const n of [x ? c - 1 : -1, x < CELLS - 1 ? c + 1 : -1, c - CELLS, c + CELLS < N ? c + CELLS : -1]) if (n >= 0 && !who[n]) { const d = go(n, k); if (d >= 0) rings[Math.max(d, r)].push(n, k); }
  }
  const near = (c: number, k: number) => { const h = homes[k - 1], dx = middle(c % CELLS) - h.x, dz = middle(Math.floor(c / CELLS)) - h.z, fx = Math.cos(h.turn), fz = Math.sin(h.turn); return Math.abs(dz * fx - dx * fz) <= h.w + SIDE + CELL && Math.abs(dx * fx + dz * fz) <= h.d + DEEP + CELL; };
  for (let c = 0; c < N; c++) {
    const a = map[c * 4] + map[c * 4 + 1] * 256; if (a && !who[c] && !near(c, a)) map.fill(0, c * 4, c * 4 + 4); // over the street from its house
  }
  homes.forEach((h, k) => { if (!hay(h, homes)) table.set([REACH, REACH], k * 8 + 6); });
  return l;
}
const /** land that is somebody's lot, but has no house */ NOBODY = 65535, /** squares past a lot's front that are still mown with it, out to the street */ VERGE = 3;
/** The same with the real lots of a city that has them. The map gets a second half, a square's nearest line as the way it faces and how far it lies from the square's middle, two bytes each;
 * all noughts where there is none, and the line between the two houses is worked out as before. Houses on one lot share one lawn. */
export function platted(rough: Lots, homes: Home[], plat: Plat): Lots {
  const N = CELLS * CELLS, map = new Uint8Array(N * 8), of = new Int32Array(N).fill(-1), table = rough.table, keeper = new Int32Array(plat.l.length), middle = (c: number) => (c + 0.5 - CELLS / 2) * CELL, inLot = new Int32Array(homes.length).fill(-1);
  const boxes = plat.l.map((p) => { let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let k = 0; k < p.length; k += 2) { x0 = Math.min(x0, p[k] / 10); x1 = Math.max(x1, p[k] / 10); z0 = Math.min(z0, p[k + 1] / 10); z1 = Math.max(z1, p[k + 1] / 10); } return [x0, z0, x1, z1]; });
  const holds = (n: number, x: number, z: number) => { const p = plat.l[n], b = boxes[n]; if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) return false; let odd = false; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) { const az = p[i + 1] / 10, bz = p[j + 1] / 10; if (az > z !== bz > z && x < ((p[j] - p[i]) / 10) * ((z - az) / (bz - az)) + p[i] / 10) odd = !odd; } return odd; };
  const cell = (v: number) => Math.min(CELLS - 1, Math.max(0, Math.floor(v / CELL + CELLS / 2)));
  plat.l.forEach((_, n) => {
    const b = boxes[n]; if (b[2] < -500 || b[0] > 500 || b[3] < -500 || b[1] > 500) return;
    for (let z = cell(b[1]); z <= cell(b[3]); z++) for (let x = cell(b[0]); x <= cell(b[2]); x++) if (of[z * CELLS + x] < 0 && holds(n, middle(x), middle(z))) of[z * CELLS + x] = n;
  });
  homes.forEach((h, k) => { const n = boxes.findIndex((_, n) => holds(n, h.x, h.z)); if (n < 0) return; inLot[k] = n; const was = keeper[n] ? homes[keeper[n] - 1] : null; if (!was || h.w * h.d > was.w * was.d) keeper[n] = k + 1; });
  const shares = new Map<number, number>(); for (const n of inLot) if (n >= 0) shares.set(n, (shares.get(n) ?? 0) + 1);
  homes.forEach((_, k) => { if (inLot[k] >= 0) table.set((shares.get(inLot[k]) ?? 1) > 2 ? [500, 500] : table[k * 8 + 6] === REACH ? [REACH, REACH] : [45, 70], k * 8 + 6); });
  // the strip between a lot and its street is mown with the lot
  for (let round = 0; round < VERGE; round++) { const was = of.slice(); for (let c = 0; c < N; c++) if (was[c] < 0) { const x = c % CELLS, near = [x ? was[c - 1] : -1, x < CELLS - 1 ? was[c + 1] : -1, was[c - CELLS] ?? -1, was[c + CELLS] ?? -1]; of[c] = Math.max(...near); } }
  const lines: number[][] = plat.l.map(() => []); plat.s.forEach((s, k) => { lines[s[0]]?.push(k); lines[s[1]]?.push(k); });
  for (let c = 0; c < N; c++) {
    const n = of[c], put = (o: number, v: number) => { map[c * 4 + o] = v & 255; map[c * 4 + o + 1] = v >> 8; }, half = N * 4;
    if (n < 0) { const a = rough.map[c * 4] + rough.map[c * 4 + 1] * 256; if (a && inLot[a - 1] < 0) { for (let o = 0; o < 4; o++) map[c * 4 + o] = rough.map[c * 4 + o]; } continue; }
    const x = middle(c % CELLS), z = middle(Math.floor(c / CELLS)); let best = 12 * 12, a = keeper[n] || NOBODY, b = 0, way = 0, off = 0;
    for (const k of lines[n]) {
      const s = plat.s[k], x0 = s[2] / 10, z0 = s[3] / 10, dx = s[4] / 10 - x0, dz = s[5] / 10 - z0, L = Math.hypot(dx, dz); if (!L) continue; const t = Math.min(1, Math.max(0, ((x - x0) * dx + (z - z0) * dz) / (L * L))), d = (x - x0 - dx * t) ** 2 + (z - z0 - dz * t) ** 2; if (d >= best) continue;
      const sign = s[0] === n ? 1 : -1, nx = (-dz / L) * sign, nz = (dx / L) * sign; best = d; b = keeper[s[0] === n ? s[1] : s[0]] || NOBODY; way = Math.atan2(nz, nx); off = (x - x0) * nx + (z - z0) * nz;
    }
    if (a === NOBODY && (!b || b === NOBODY)) continue; if (b && off > 0 && holds(n, x, z)) b = 0; // round the inside of a bend
    put(0, a); put(2, b); if (b) { put(half, Math.round(((way + Math.PI) / (2 * Math.PI)) * 65535)); put(half + 2, Math.round((off + 16) * 2047)); } else put(half + 2, 1);
  }
  return { map, table, rows: rough.rows };
}
/** How each yard is kept. Nobody knows that, so it is drawn by lot: a day of the week or fortnight it is mown on, the way the mower goes, and how good the grass is. The stripes are
 * clear when just mown and gone within the week; a few yards are left to grow, and a few are half done. `day` is the day of the year. */
export const YARD_GLSL = /* glsl */ `
uniform sampler2D uLots, uHomes; uniform float uHasLots;
float mowed(float x){ return smoothstep(-.3,.3,sin(x*2.856))-.5; } // passes 1.1 m wide, there and back
float beyond(vec2 p,vec4 A,vec2 a,vec4 B,vec2 b){ // as beyond() above
  vec2 f=vec2(cos(A.z),sin(A.z)), g=vec2(cos(B.z),sin(B.z)), d=B.xy-A.xy; float c=dot(f,g);
  if(abs(c)>.9){ vec2 x=normalize(f+(c<0.?-g:g)), n=vec2(-x.y,x.x); float v=dot(d,x), u=dot(d,n); if(abs(u)-a.x-b.x>abs(v)-a.y-b.y) return dot(p-A.xy,n)*(u<0.?-1.:1.)-(a.x+abs(u)-b.x)*.5; return dot(p-A.xy,x)*(v<0.?-1.:1.)-(a.y+abs(v)-b.y)*.5; }
  float l=max(.01,length(d)); return dot(p-A.xy,d)/l-l*.5; }
vec3 yard(vec3 g,vec2 p,float px,float day){
  ivec2 c=ivec2(floor(p/4.+125.)); if(c.x<0||c.y<0||c.x>249||c.y>249) return g; vec4 id=floor(texelFetch(uLots,c,0)*255.+.5); int a=int(id.x+id.y*256.+.5), b=int(id.z+id.w*256.+.5); if(a==0) return g;
  float edge=9.; vec4 l=textureSize(uLots,0).y>250?floor(texelFetch(uLots,c+ivec2(0,250),0)*255.+.5):vec4(0.); bool plat=l.z+l.w>0.;
  if(plat&&b>0){ float w=(l.x+l.y*256.)/65535.*6.2831853-3.1415927; edge=dot(p-(vec2(c)-124.5)*4.,vec2(cos(w),sin(w)))+(l.z+l.w*256.)/2047.-16.; if(edge>0.){ a=b; } edge=abs(edge); } if(a==65535) return g;
  int k=a-1, row=k/64; vec4 A=texelFetch(uHomes,ivec2((k-row*64)*2,row),0), S=texelFetch(uHomes,ivec2((k-row*64)*2+1,row),0); vec2 size=S.xy; if(!plat&&b>0){ int j=b-1, r=j/64; vec4 B=texelFetch(uHomes,ivec2((j-r*64)*2,r),0); vec4 sb=texelFetch(uHomes,ivec2((j-r*64)*2+1,r),0); edge=beyond(p,A,size,B,sb.xy); if(edge>0.){ A=B; S=sb; size=sb.xy; } edge=abs(edge); }
  vec2 d=p-A.xy, f=vec2(cos(A.z),sin(A.z)), q=vec2(dot(d,vec2(-f.y,f.x)),dot(d,f)); if(abs(q.x)>size.x+S.z||abs(q.y)>size.y+S.w){ if(plat||S.z>99.) return g; float hay=noise(p*.6)*.6+noise(p*.13)*.4; return mix(g,mix(vec3(.30,.31,.13),vec3(.43,.40,.21),hay),.55*(.35+.65*uGrass)); } // left for hay
  vec3 plain=g; float kept=S.z>99.&&S.z<400.?1.-smoothstep(.75,1.,length(d)/S.z):1.; // the mowing thins out where nobody knows its end
  float r1=own11(A.w*913.7), r2=own11(A.w*517.3+3.), r3=own11(A.w*331.9+9.), r4=own11(A.w*771.1+5.), every=r1<.75?7.:12.+3.*r1, since=mod(day+floor(r2*every),every); bool left=r3>.94, half1=r3<.035;
  if(left) since=30.; if(half1) since=q.x>(r4-.5)*size.x*2.?0.:11.;
  float t=r4<.30?mowed(q.x):r4<.48?mowed(q.y):r4<.68?mowed((q.x+q.y*(r1<.4?1.:-1.))*.7071):r4<.82?.5*(mowed(q.x)+mowed(q.y)):r4<.93?mowed(max(abs(d.x)-size.x,abs(d.y)-size.y)):0.;
  float grown=smoothstep(2.,14.,since), clump=noise(p*.9)*.6+noise(p*.23)*.4, near=smoothstep(1.3,.4,px);
  g*=1.17*mix(vec3(1.09,1.0,.98),vec3(.93,.99,.93),own11(A.w*127.1)); // well watered or thin
  g*=1.+t*near*.30*(1.-smoothstep(0.,6.,since))*(.35+.65*uGrass);
  g=mix(g,g*vec3(.86,.90,.82)*(.82+.40*clump),grown*.5); if(left) g=mix(g,vec3(.42,.42,.22),.30*smoothstep(.45,.75,clump)*(1.-smoothstep(22.,45.,length(d)-max(size.x,size.y)))); // seed heads, near the house
  if(r2>.86) g=mix(g,vec3(.47,.42,.25),.45*smoothstep(.50,.80,noise(p*.037+r1*9.)*.6+noise(p*.0113+r2*5.)*.25+noise(p*.31)*.15)); // dry patches, of no one size, as large lawns would show a pattern
  if((left||r1>.8)&&day>95.&&day<150.) g=mix(g,vec3(.80,.68,.08),smoothstep(.35,.1,px)*step(.965,h21(floor(p*5.)))); // dandelions
  g*=1.-.16*(1.-smoothstep(.10,.10+max(.22,px),edge))*smoothstep(1.2,.3,px); // two mowers never quite meet
  return mix(plain,g,kept); }`;
