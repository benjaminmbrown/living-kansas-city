/**
 * What grows along the front of a house, its front door, and the walk from there to the driveway. Made up: nobody has mapped them. Drawn by lot from where the house stands, so they are the
 * same on every visit. Beds lie at the foot of the walls that look at the street, clear of the door and of the drive. City.json "lawns" turns it on, with the yards. Metres in the tile's own frame.
 */
import { CELL, CELLS, type Drive, type Home } from './yards.ts';

export const BED = 41, WALK = 27;
/** A straight piece of paving or of a bed, from one end to the other. */
export interface Strip { x0: number; z0: number; x1: number; z1: number; wide: number; m: number }
export interface Garden { strips: Strip[]; /** rows of 5: place, half its width, its kind (KINDS) and a number of its own */ plants: Float32Array; /** rows of 5: place, the way out, a number of its own */ doors: Float32Array }
/** as in shrubs.ts: clipped evergreens, upright ones, shrubs that lose their leaves, tall grasses, flowers */
export const KINDS = 5;
const lot = (x: number, z: number, k: number) => { const s = Math.sin(x * 12.9898 + z * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
const /** what a bed or a walk may not lie on: car parks, sidewalks, drives, streets, rails, water, pools */ PAVED = new Set([4, 16, 17, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 37]);
const /** metres, half of what is left free for a door */ DOOR = 0.9, /** the longest walk straight to a street */ STRAIGHT = 18, G = 32;

export function gardens(homes: Home[], walls: Float32Array, drives: Drive[], ground: Uint8Array, /** the edges of streets, as streetsOf() */ streets: Float32Array = new Float32Array(0)): Garden {
  const strips: Strip[] = [], plants: number[] = [], doors: number[] = [], under = (x: number, z: number) => ground[Math.floor(z / CELL + CELLS / 2) * CELLS + Math.floor(x / CELL + CELLS / 2)] ?? 0, grid = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / G) * 4096 + Math.floor(z / G);
  for (let q = 0; q + 7 <= walls.length; q += 7) { const c = key((walls[q] + walls[q + 2]) / 2, (walls[q + 1] + walls[q + 3]) / 2), l = grid.get(c); if (l) l.push(q); else grid.set(c, [q]); }
  for (const h of homes) {
    if (h.lost || lot(h.x, h.z, 11) > 0.88) continue; const fx = Math.cos(h.turn), fz = Math.sin(h.turn), mine: number[] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const q of grid.get(key(h.x + a * G, h.z + b * G)) ?? []) { const u = (walls[q] + walls[q + 2]) / 2, v = (walls[q + 1] + walls[q + 3]) / 2; if (Math.abs(u - h.x) < h.w + 0.5 && Math.abs(v - h.z) < h.d + 0.5 && walls[q + 5] * fx + walls[q + 6] * fz > 0.8) mine.push(q); }
    const drive = drives.find((d) => Math.abs(d.x - h.x) < h.w + 0.6 && Math.abs(d.z - h.z) < h.d + 0.6);
    // the free lengths of each front wall: all of it, or what lies either side of the drive
    const free: { q: number; from: number; to: number; ux: number; uz: number }[] = [];
    for (const q of mine) {
      const L = Math.hypot(walls[q + 2] - walls[q], walls[q + 3] - walls[q + 1]); if (L < 2.4) continue; const ux = (walls[q + 2] - walls[q]) / L, uz = (walls[q + 3] - walls[q + 1]) / L; let cut: [number, number][] = [[0.3, L - 0.3]];
      if (drive) { const s = (drive.x - walls[q]) * ux + (drive.z - walls[q + 1]) * uz, off = (drive.x - walls[q]) * walls[q + 5] + (drive.z - walls[q + 1]) * walls[q + 6], half = drive.wide / 2 + 0.4; if (off > -3 && s > -half && s < L + half) cut = [[0.3, s - half], [s + half, L - 0.3]]; }
      for (const [from, to] of cut) if (to - from > 1.8) free.push({ q, from, to, ux, uz });
    }
    if (!free.length) continue; free.sort((a, b) => b.to - b.from - (a.to - a.from)); const main = free[0], door = main.to - main.from > 4 ? main.from + (main.to - main.from) * (0.35 + 0.3 * lot(h.x, h.z, 12)) : -9, deep = 1 + 0.7 * lot(h.x, h.z, 13), style = lot(h.x, h.z, 14), gap = 0.75 + 0.4 * lot(h.x, h.z, 15);
    for (const [n, w] of free.entries()) {
      const nx = walls[w.q + 5], nz = walls[w.q + 6], x = walls[w.q], z = walls[w.q + 1], pieces: [number, number][] = n === 0 && door > 0 ? [[w.from, door - DOOR], [door + DOOR, w.to]] : [[w.from, w.to]];
      for (const [from, to] of pieces) {
        if (to - from < 1.2) continue; const at = (s: number, o: number): [number, number] => [x + w.ux * s + nx * o, z + w.uz * s + nz * o]; if ([from, (from + to) / 2, to].some((s) => PAVED.has(under(...at(s, deep))))) continue;
        const [x0, z0] = at(from, deep / 2), [x1, z1] = at(to, deep / 2); strips.push({ x0, z0, x1, z1, wide: deep, m: BED });
        const many = Math.max(1, Math.floor((to - from) / gap)), step = (to - from) / many;
        for (let k = 0; k < many; k++) {
          const s = from + (k + 0.5) * step, own = lot(x + s, z, 16), corner = k === 0 || k === many - 1; if (own < 0.08) continue; // one that died
          const kind = style < 0.35 ? (corner && to - from > 4 ? 1 : 0) : style < 0.6 ? (k % 2 ? 2 : 0) : style < 0.8 ? 2 : own < 0.5 ? 3 : 0, r = (kind === 1 ? 0.42 : kind === 3 ? 0.45 : 0.4 + 0.2 * lot(h.x, h.z, 17)) * (0.85 + 0.3 * lot(x, z + s, 18));
          plants.push(...at(s + (lot(x, s, 19) - 0.5) * 0.25, Math.min(deep - 0.35, r + 0.12)), r, kind, own); if (deep > 1.3 && lot(h.x, h.z, 20) < 0.55) plants.push(...at(s + step / 2, deep - 0.2), 0.2, 4, lot(s, x, 21));
        }
      }
    }
    if (door < 0) continue;
    if (!drive) { // the map has its driveway, or there is none: a door, and where the street is near and nothing lies between, a walk straight out to it
      const nx = walls[main.q + 5], nz = walls[main.q + 6], x = walls[main.q] + main.ux * door, z = walls[main.q + 1] + main.uz * door; if (PAVED.has(under(x + nx * 1.2, z + nz * 1.2))) continue; doors.push(x, z, nx, nz, lot(h.x, h.z, 22));
      let far = Infinity; for (let k = 0; k + 4 <= streets.length; k += 4) { const ux = streets[k + 2] - streets[k], uz = streets[k + 3] - streets[k + 1], c = nx * uz - nz * ux; if (Math.abs(c) < 1e-6) continue; const a = streets[k] - x, b = streets[k + 1] - z, t = (a * uz - b * ux) / c, v = (a * nz - b * nx) / c; if (t > 0 && v >= 0 && v <= 1) far = Math.min(far, t); }
      if (far < 3 || far > STRAIGHT) continue; let clear = true; for (let s = 2; s < far - 5; s += 2) if (PAVED.has(under(x + nx * s, z + nz * s))) clear = false; if (clear) strips.push({ x0: x, z0: z, x1: x + nx * far, z1: z + nz * far, wide: 1.15, m: WALK }); continue;
    }
    // the walk: out from the door, then along the house to the drive, passing in front of a garage that stands forward
    const dl = Math.hypot(drive.sx - drive.x, drive.sz - drive.z), dx = (drive.sx - drive.x) / dl, dz = (drive.sz - drive.z) / dl, px = walls[main.q] + main.ux * door, pz = walls[main.q + 1] + main.uz * door, ahead = (drive.x - px) * dx + (drive.z - pz) * dz, out = Math.max(deep + 0.9, ahead + 1.4); if (out > 11 || out - ahead > dl - 1.5) continue;
    const side = (px - drive.x) * -dz + (pz - drive.z) * dx, reach = Math.abs(side) - drive.wide / 2; if (reach < 0.8 || reach > 16) continue; const to = side - Math.sign(side) * reach, x1 = px + dx * out, z1 = pz + dz * out, x2 = x1 - -dz * (side - to), z2 = z1 - dx * (side - to), wide = 1.15; if (PAVED.has(under(x1, z1))) continue;
    // the way along must not run into a part of the house that stands forward
    const blocked = mine.some((q) => { for (const e of [0, 0.5, 1]) { const u = walls[q] + (walls[q + 2] - walls[q]) * e - x1, v = walls[q + 1] + (walls[q + 3] - walls[q + 1]) * e - z1, along = (u * (x2 - x1) + v * (z2 - z1)) / (reach * reach), depth = u * dx + v * dz; if (along > 0.02 && along < 0.98 && depth > -0.7) return true; } return false; }); if (blocked) continue;
    doors.push(px, pz, walls[main.q + 5], walls[main.q + 6], lot(h.x, h.z, 22));
    strips.push({ x0: px, z0: pz, x1: x1 + (dx * wide) / 2, z1: z1 + (dz * wide) / 2, wide, m: WALK }, { x0: x1, z0: z1, x1: x2, z1: z2, wide, m: WALK });
  }
  return { strips, plants: Float32Array.from(plants), doors: Float32Array.from(doors) };
}
