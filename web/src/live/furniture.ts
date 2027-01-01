import * as THREE from 'three';
import { lean } from '../engine/lean.ts';
import type { Engine } from '../engine/engine.ts';
import { packed, gear, Kit, kitShade, type P3, type RGB } from './pitches.ts';
import { trough } from './rides.ts';
import { fence } from './zoo.ts';

/**
 * The small things that stand outdoors: benches, picnic tables, bins, grills, bicycle racks, boards, flagpoles, bleachers, hydrants, from a file of tools/bake/furniture.py.
 * That one is there, and where, is OpenStreetMap's; what it looks like is the usual for its kind. Put together by squares of the map when the camera is close enough to see them.
 */
export interface FurnitureFile { asOf: string; /** kind, x, z in tenths of a metre, the way it faces in degrees, variant, for bleachers their length and depth in tenths of a metre, and for a water slide x, z and height, .. from the top down */ things: number[][] }
type Up = (x: number, z: number) => number;
const STEEL: RGB = [0.3, 0.31, 0.32], DARK: RGB = [0.05, 0.055, 0.06], WOOD: RGB = [0.27, 0.2, 0.13], GRAY: RGB = [0.36, 0.33, 0.29], STONE: RGB = [0.42, 0.41, 0.38], GREEN: RGB = [0.05, 0.12, 0.08], RED: RGB = [0.24, 0.035, 0.03], YELLOW: RGB = [0.4, 0.28, 0.05], BLUE: RGB = [0.05, 0.1, 0.26], PAPER: RGB = [0.44, 0.45, 0.4], WHITE: RGB = [0.6, 0.6, 0.58], ALU: RGB = [0.46, 0.47, 0.48];
export const KINDS = ['bench', 'table', 'bin', 'recycling', 'grill', 'drink', 'rack', 'fire', 'board', 'guidepost', 'flag', 'bleachers', 'hydrant', 'post box', 'nest box', 'water slide', 'deck chair', 'sunshade', 'miniature golf green'];

/** One thing. Its front is at +v; `own` picks among the usual looks. */
export function thing(kit: Kit, r: number[], up: Up) {
  const [k, X, Z, turn, how] = r, x = X / 10, z = Z / 10, a = (turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), base = k === 18 ? Math.max(up(x, z), up(x + 3 * s, z + 3 * c), up(x - 3 * s, z - 3 * c)) : up(x, z), own = Math.abs(X * 7 + Z * 13) % 97, at = (u: number, v: number, y: number): P3 => [x + u * c + v * s, base + y, z - u * s + v * c];
  /** a block from u0 to u1 across, v0 to v1 deep and y0 to y1 high */
  const block = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, t: RGB) => { const q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], side = t.map((n) => n * 0.85) as RGB; kit.board(q.map(([u, v]) => at(u, v, y1)), t); for (let i = 0; i < 4; i++) { const [p, o] = [q[i], q[(i + 1) % 4]]; kit.board([at(p[0], p[1], y0), at(o[0], o[1], y0), at(o[0], o[1], y1), at(p[0], p[1], y1)], side); } };
  const post = (u: number, v: number, top: number, t: RGB, w = 0.03, sides = 5) => kit.bar(at(u, v, -0.15), at(u, v, top), w, t, sides), can = (v: number, w: number, y0: number, y1: number, t: RGB) => { kit.bar(at(0, v, y0), at(0, v, y1), w, t, 9); const n = 9; for (let i = 0; i < n; i++) { const p = (j: number) => at(Math.cos((j / n) * 6.2832) * w, v + Math.sin((j / n) * 6.2832) * w, y1); kit.board([p(i), p(i + 1), at(0, v, y1), at(0, v, y1)], t); } };
  switch (k) {
    case 0: {
      const stone = how >= 2, slat = stone ? STONE : [WOOD, GRAY, GREEN, WOOD][own % 4], w = 0.85; if (stone) { block(-w, w, -0.22, 0.22, 0.36, 0.46, slat); for (const u of [-0.6, 0.6]) block(u - 0.09, u + 0.09, -0.18, 0.18, -0.1, 0.36, slat); } else { for (const v of [-0.16, 0, 0.16]) block(-w, w, v - 0.065, v + 0.065, 0.42, 0.46, slat); for (const u of [-0.7, 0.7]) { post(u, 0.17, 0.42, DARK); post(u, -0.17, 0.42, DARK); kit.bar(at(u, -0.2, 0.41), at(u, 0.2, 0.41), 0.025, DARK, 4); } }
      if (how % 2 === 0) { for (const [y, v] of [[0.6, -0.27], [0.76, -0.32]]) kit.board([at(-w, v, y), at(w, v, y), at(w, v - 0.04, y + 0.12), at(-w, v - 0.04, y + 0.12)], slat); for (const u of [-0.7, 0.7]) kit.bar(at(u, -0.2, 0.42), at(u, -0.36, 0.86), 0.025, stone ? slat : DARK, 4); } break;
    }
    case 1: { const t = how ? STONE : [WOOD, GRAY, GRAY][own % 3]; block(-0.92, 0.92, -0.37, 0.37, 0.71, 0.76, t); for (const v of [-0.7, 0.7]) block(-0.92, 0.92, v - 0.14, v + 0.14, 0.42, 0.46, t); if (how) block(-0.5, 0.5, -0.2, 0.2, -0.1, 0.71, t); for (const u of [-0.62, 0.62]) { if (!how) for (const e of [-1, 1]) kit.bar(at(u, e * 0.66, -0.05), at(u, e * 0.2, 0.71), 0.035, t, 4); kit.bar(at(u, -0.7, 0.4), at(u, 0.7, 0.4), 0.03, t, 4); } break; }
    case 2: can(0, 0.27, -0.05, 0.86, [DARK, GREEN, DARK, STEEL][own % 4]); can(0, 0.19, 0.86, 0.95, DARK); break;
    case 3: can(0, 0.27, -0.05, 0.9, BLUE); can(0, 0.17, 0.9, 0.97, DARK); break;
    case 4: post(0, 0, 0.72, DARK, 0.045); block(-0.26, 0.26, -0.2, 0.2, 0.7, 0.74, DARK); block(-0.26, 0.26, -0.2, -0.17, 0.74, 0.95, DARK); for (const u of [-0.25, 0.25]) block(u - 0.015, u + 0.015, -0.2, 0.2, 0.74, 0.95, DARK); for (const v of [-0.08, 0, 0.08, 0.16]) kit.bar(at(-0.25, v, 0.88), at(0.25, v, 0.88), 0.012, STEEL, 3); break;
    case 5: block(-0.15, 0.15, -0.15, 0.15, -0.1, 0.86, own % 2 ? GREEN : STONE); block(-0.17, 0.17, -0.16, 0.26, 0.86, 0.93, ALU); break;
    case 6: { const n = Math.max(1, how); for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 0.8, p = (j: number) => { const t = (j / 6) * Math.PI; return at(u, Math.cos(t) * 0.35, 0.5 + Math.sin(t) * 0.35); }; for (const e of [-0.35, 0.35]) post(u, e, 0.5, own % 3 ? STEEL : DARK, 0.026); for (let j = 0; j < 6; j++) kit.bar(p(j), p(j + 1), 0.026, own % 3 ? STEEL : DARK, 5); } break; }
    case 7: { const n = 10; for (let i = 0; i < n; i++) { const p = (j: number, w: number, y: number) => at(Math.cos((j / n) * 6.2832) * w, Math.sin((j / n) * 6.2832) * w, y), t = i % 2 ? STONE : (STONE.map((v) => v * 0.8) as RGB); kit.board([p(i, 0.62, -0.1), p(i + 1, 0.62, -0.1), p(i + 1, 0.62, 0.3), p(i, 0.62, 0.3)], t); kit.board([p(i, 0.62, 0.3), p(i + 1, 0.62, 0.3), p(i + 1, 0.46, 0.3), p(i, 0.46, 0.3)], t); kit.board([p(i, 0.46, 0.08), p(i + 1, 0.46, 0.08), at(0, 0, 0.08), at(0, 0, 0.08)], DARK); } break; }
    case 8: { const w = how ? 0.4 : 0.6, lo = how ? 0.9 : 0.95, hi = how ? 1.45 : 1.85; for (const u of [-w - 0.05, w + 0.05]) post(u, 0, hi + 0.12, WOOD, 0.05); block(-w, w, -0.03, 0.03, lo, hi, own % 2 ? GREEN : WOOD); kit.board([at(-w + 0.06, 0.04, lo + 0.07), at(w - 0.06, 0.04, lo + 0.07), at(w - 0.06, 0.04, hi - 0.07), at(-w + 0.06, 0.04, hi - 0.07)], PAPER); if (!how) for (const e of [-1, 1]) kit.board([at(-w - 0.15, e * 0.26, hi + 0.08), at(w + 0.15, e * 0.26, hi + 0.08), at(w + 0.15, 0, hi + 0.24), at(-w - 0.15, 0, hi + 0.24)], WOOD); break; }
    case 9: post(0, 0, 1.5, WOOD, 0.06, 4); for (const [y, e] of [[1.36, 1], [1.16, -1]]) kit.board([at(0, 0.07, y - 0.07), at(e * 0.5, 0.07, y - 0.07), at(e * 0.5, 0.07, y + 0.07), at(0, 0.07, y + 0.07)], GRAY); break;
    case 10: { const h = 7.6; kit.bar(at(0, 0, -0.1), at(0, 0, h), 0.05, ALU, 6); can(0, 0.08, h, h + 0.12, YELLOW); if (!how) break; // the flag in a light wind, the same way everywhere
      const L = 1.9, H = 1, N = 6, p = (i: number, y: number): P3 => { const t = (i / N) * L; return [x + 0.05 + t * 0.96, base + h - 0.15 - y - t * 0.1, z + Math.sin((i / N) * 7) * 0.1 * (i / N + 0.3)]; }; for (let i = 0; i < N; i++) for (let j = 0; j < 13; j++) { const star = i < 2.4 * (N / 6) && j < 7; kit.board([p(i, (j / 13) * H), p(i + 1, (j / 13) * H), p(i + 1, ((j + 1) / 13) * H), p(i, ((j + 1) / 13) * H)], star ? [0.05, 0.06, 0.17] : j % 2 ? WHITE : RED); } break; }
    case 11: { const L = r[5] / 10, D = r[6] / 10, n = Math.max(2, Math.min(12, Math.round(D / 0.75))), d = D / n; for (let i = 0; i < n; i++) { const v = D / 2 - (i + 0.5) * d, y = 0.42 + i * 0.24; block(-L / 2, L / 2, v - 0.14, v + 0.14, y - 0.05, y, ALU); if (i) block(-L / 2, L / 2, v + 0.18, v + Math.min(0.5, d * 0.7), y - 0.44, y - 0.4, STEEL); } const top = 0.42 + (n - 1) * 0.24, m = Math.max(1, Math.round(L / 2.4)); for (let i = 0; i <= m; i++) { const u = ((i / m) * 2 - 1) * (L / 2 - 0.1); kit.bar(at(u, D / 2 - d / 2, 0.36), at(u, -D / 2 + d / 2, top - 0.06), 0.035, STEEL, 4); for (const t of [0.15, 0.55, 0.97]) post(u, D / 2 - d / 2 - t * (D - d), 0.36 + t * (top - 0.42), STEEL, 0.03, 4); if (n > 4) post(u, -D / 2, top + 0.95, STEEL, 0.025, 4); } if (n > 4) for (const y of [0.5, 0.95]) kit.bar(at(-L / 2, -D / 2, top + y), at(L / 2, -D / 2, top + y), 0.025, STEEL, 4); break; }
    case 12: { const t = how ? YELLOW : RED; can(0, 0.17, -0.05, 0.06, t); can(0, 0.11, 0.06, 0.6, t); can(0, 0.14, 0.58, 0.63, t); can(0, 0.08, 0.63, 0.74, t); kit.bar(at(-0.2, 0, 0.45), at(0.2, 0, 0.45), 0.055, t, 6); kit.bar(at(0, 0, 0.42), at(0, 0.21, 0.42), 0.07, t, 6); break; }
    case 13: { for (const u of [-0.2, 0.2]) for (const v of [-0.18, 0.18]) post(u, v, 0.2, BLUE, 0.03, 4); block(-0.26, 0.26, -0.24, 0.24, 0.15, 1.05, BLUE); const n = 6, p = (i: number, u: number) => { const q = (i / n) * Math.PI; return at(u, Math.cos(q) * 0.24, 1.05 + Math.sin(q) * 0.24); }; for (let i = 0; i < n; i++) { kit.board([p(i, -0.26), p(i, 0.26), p(i + 1, 0.26), p(i + 1, -0.26)], BLUE); for (const u of [-0.26, 0.26]) kit.board([p(i, u), p(i + 1, u), at(u, 0, 1.05), at(u, 0, 1.05)], BLUE); } break; }
    case 15: { trough(kit, [0, r[7], ...r.slice(5)], own, up); if (!how) break; const h = r[7] / 10, w = 1.5, dx = r[8] - r[5], dz = r[9] - r[6], l = Math.hypot(dx, dz) || 1, q = (u: number, v: number, y: number): P3 => [x + (dz / l) * u - (dx / l) * (v + w), base + y, z - (dx / l) * u - (dz / l) * (v + w)]; // its stairs go up behind it, floor by floor
      for (const u of [-w, w]) for (const v of [-w, w]) kit.bar(q(u, v, -0.2), q(u, v, h + 1.1), 0.09, STEEL, 5); kit.board([q(-w, -w, h), q(w, -w, h), q(w, w, h), q(-w, w, h)], GRAY);
      for (const y of [0.55, 1.05]) for (const [a0, b0, a1, b1] of [[-w, -w, -w, w], [-w, w, w, w], [w, w, w, -w]]) kit.bar(q(a0, b0, h + y), q(a1, b1, h + y), 0.03, STEEL, 4);
      const floors = Math.max(1, Math.round(h / 2.4)), H = h / floors; for (let i = 0; i < floors; i++) { const e = i % 2 ? -1 : 1, s0 = i * H, s1 = s0 + H, m = e * 0.7; kit.board([q(m - 0.55, -w * e, s0), q(m + 0.55, -w * e, s0), q(m + 0.55, w * e, s1), q(m - 0.55, w * e, s1)], GRAY); for (const u of [m - 0.55, m + 0.55]) kit.bar(q(u, -w * e, s0 + 0.95), q(u, w * e, s1 + 0.95), 0.025, STEEL, 4); } break; }
    case 18: { /* felt between bricks, straight or round a corner, with a cup and its flag, and something to play round */
      const FELT: RGB = [0.05, 0.2, 0.085], KERB: RGB = [0.3, 0.13, 0.09], bend = how % 2 === 1, e = how === 3 ? -1 : 1, slab = (u0: number, u1: number, v0: number, v1: number) => { block(u0 - 0.12, u1 + 0.12, v0 - 0.12, v1 + 0.12, up(x, z) > base - 0.12 ? -0.35 : -1.2, 0.07, KERB); block(u0, u1, v0, v1, 0, 0.085, FELT); };
      slab(-0.65, 0.65, -3.4, bend ? 2 : 3.4); if (bend) slab(e > 0 ? 0.65 : -2.2, e > 0 ? 2.2 : -0.65, 0.7, 2); const cu = bend ? e * 1.7 : 0, cv = bend ? 1.35 : 2.9; kit.bar(at(cu, cv, 0.05), at(cu, cv, 1.1), 0.012, WHITE, 4); kit.board([at(cu, cv, 0.85), at(cu + 0.3, cv, 0.97), at(cu, cv, 1.1), at(cu, cv, 1.1)], [RED, BLUE, YELLOW][own % 3]);
      if (how === 0) { block(-0.5, 0.5, 0, 0.8, 0.08, 1.3, WHITE); for (const s of [-1, 1]) kit.board([at(s * 0.62, -0.1, 1.25), at(s * 0.62, 0.9, 1.25), at(0, 0.9, 1.8), at(0, -0.1, 1.8)], RED); for (let j = 0; j < 4; j++) { const q = (j * Math.PI) / 2 + own, p = (r: number, w: number) => at(Math.cos(q) * r - Math.sin(q) * w, -0.16, 1.35 + Math.sin(q) * r + Math.cos(q) * w); kit.board([p(0.1, -0.1), p(0.95, -0.1), p(0.95, 0.1), p(0.1, 0.1)], BLUE); } }
      else if (how === 2) { block(-0.65, -0.12, -0.4, -0.15, 0.08, 0.3, KERB); block(0.12, 0.65, 0.9, 1.15, 0.08, 0.3, KERB); } else if (how === 4) for (const [u, v, w] of [[-0.35, 0.2, 0.22], [0.3, 1.2, 0.26]]) { const p = (j: number, r: number, y: number) => at(u + Math.cos(j * 1.0472) * r, v + Math.sin(j * 1.0472) * r, y); for (let j = 0; j < 6; j++) { kit.board([p(j, w, 0.05), p(j + 1, w, 0.05), p(j + 1, w * 0.6, w * 1.1), p(j, w * 0.6, w * 1.1)], STONE); kit.board([p(j, w * 0.6, w * 1.1), p(j + 1, w * 0.6, w * 1.1), at(u, v, w * 1.2), at(u, v, w * 1.2)], STONE); } } break;
    }
    case 16: { const c = [WHITE, BLUE, WHITE, PAPER][how & 3]; for (const u of [-0.27, 0.27]) for (const v of [-0.6, 0.75]) post(u, v, 0.34, ALU, 0.018, 4); block(-0.3, 0.3, -0.35, 0.95, 0.32, 0.37, c); kit.board([at(-0.3, -0.35, 0.36), at(0.3, -0.35, 0.36), at(0.3, -0.9, 0.86), at(-0.3, -0.9, 0.86)], c); break; }
    case 17: { const c = [BLUE, YELLOW, RED, WHITE][how & 3], n = 8, p = (j: number) => at(Math.cos((j / n) * 6.2832) * 1.25, Math.sin((j / n) * 6.2832) * 1.25, 2.05); post(0, 0, 2.4, ALU, 0.025, 5); can(0, 0.24, -0.05, 0.1, STONE); for (let j = 0; j < n; j++) { const q = j % 2 ? c : WHITE; kit.board([p(j), p(j + 1), at(0, 0, 2.5), at(0, 0, 2.5)], q); } break; }
    case 14: post(0, 0, 1.5, GRAY, 0.04, 4); block(-0.09, 0.09, -0.08, 0.1, 1.45, 1.72, WOOD); break;
  }
}

const /** side of a square that is put together at once, metres */ SQUARE = 250, /** how far off they are still seen */ FAR = 520, KEPT = 70;
/** Draws rows into a kit for some `ms`, from `w.at` on. True when all of them are in it: a square full of flowers takes sixty, in which the picture would stand still. */
export function some(w: { at: number }, rows: number[][], draw: (r: number[]) => void, ms: number, now: () => number = () => performance.now()): boolean { const end = now() + ms; while (w.at < rows.length) { draw(rows[w.at++]); if (now() > end) return false; } return true; }
/** Things put together by squares of the map while the camera is near them. */
abstract class Near {
  /** side of a square, how far off it is still seen, and how many are kept: what is dense goes by smaller ones, each of which is put together within a frame */ protected side = SQUARE; protected reach = FAR; protected kept = KEPT;
  group = new THREE.Group(); private squares = new Map<string, number[][]>(); private built = new Map<string, { mesh: THREE.Mesh; used: number }>(); private frame = 0; private from = { x: 1e9, y: 0, z: 0, px: 0, pz: 0, n: 0 }; private mats: THREE.Material[] | null = null; private shade: THREE.Material | null = null;
  constructor(protected en: Engine, protected on: () => boolean) { this.group.visible = false; en.scene.add(this.group); }
  protected abstract draw(kit: Kit, r: number[], up: Up): void;
  /** Puts all of it together anew, as in another season. */
  protected again() { this.work = null; for (const k of [...this.built.keys()]) this.drop(k); this.from.x = 1e9; }
  private drop(k: string) { const m = this.built.get(k)!.mesh; this.group.remove(m); this.en.casters.splice(this.en.casters.indexOf(m), 1); m.geometry.dispose(); for (const c of m.children) (c as THREE.Mesh).geometry.dispose(); this.built.delete(k); }
  /** Keeps a row that stands at x, z, in tenths of a metre. */
  protected keep(x: number, z: number, r: number[]) { const k = `${Math.floor(x / 10 / this.side)},${Math.floor(z / 10 / this.side)}`, l = this.squares.get(k); if (l) l.push(r); else this.squares.set(k, [r]); }
  /** the square that is not finished yet */ private work: { k: string; kit: Kit; at: number } | null = null; private up: Up = (x, z) => this.en.city.height(x, z);
  /** Goes on with a square. Null until it is finished. */
  private make(k: string) {
    const w = (this.work = this.work?.k === k ? this.work : { k, kit: new Kit(), at: 0 }), kit = w.kit; if (!some(w, this.squares.get(k)!, (r) => this.draw(kit, r, this.up), 3)) return null; this.work = null; this.mats ??= gear();
    const g = lean(packed(kit)); const o = new THREE.Mesh(g, this.mats[0]); o.renderOrder = 7; o.matrixAutoUpdate = false; o.userData.depth = this.shade ??= kitShade(); this.en.casters.push(o); this.group.add(o);
    if (kit.nidx.length) { const w = new THREE.BufferGeometry(); w.setAttribute('position', new THREE.Float32BufferAttribute(kit.net, 3)); w.setAttribute('weave', new THREE.Float32BufferAttribute(kit.uv, 4)); w.setIndex(kit.nidx); lean(w); const n = new THREE.Mesh(w, this.mats[1]); n.renderOrder = 9; n.matrixAutoUpdate = false; o.add(n); } return o;
  }
  update() {
    this.frame++; const p = this.en.rig.pose, e = this.en.rig.cam.position, far = this.reach * this.en.city.more, show = this.on() && this.squares.size > 0 && !!this.en.city.heightData && e.y - Math.max(0, this.en.city.height(e.x, e.z)) < far; this.group.visible = show; if (!show) return; const w = this.from; /* what is near changes with the eye, not with the clock */ if (w.n === this.squares.size * 1e5 + far && Math.hypot(e.x - w.x, e.y - w.y, e.z - w.z) < this.side * 0.06 && Math.hypot(p.x - w.px, p.z - w.pz) < this.side * 0.06) return; let left = false;
    for (const b of this.built.values()) b.mesh.visible = false; const close: [number, string][] = [], x = p.dist < far ? p.x : e.x, z = p.dist < far ? p.z : e.z, R = far + this.side;
    for (let i = Math.floor((x - R) / this.side); i <= Math.floor((x + R) / this.side); i++) for (let j = Math.floor((z - R) / this.side); j <= Math.floor((z + R) / this.side); j++) { const k = `${i},${j}`; if (!this.squares.has(k)) continue; const cx = (i + 0.5) * this.side, cz = (j + 0.5) * this.side, d = Math.hypot(Math.max(0, Math.abs(cx - e.x) - this.side / 2), e.y - Math.max(0, this.en.city.height(cx, cz)), Math.max(0, Math.abs(cz - e.z) - this.side / 2)); if (d < far) close.push([d, k]); }
    close.sort((a, b) => a[0] - b[0]); { const i = close.findIndex(([, k]) => k === this.work?.k); if (i > 0) close.unshift(...close.splice(i, 1)); /* what was begun is finished first */ } for (const [, k] of close) { let b = this.built.get(k); if (!b) { const mesh = this.en.build(() => this.make(k)); if (!mesh) { left = true; continue; } b = { mesh, used: 0 }; this.built.set(k, b); } b.used = this.frame; b.mesh.visible = true; }
    this.from = left ? { x: 1e9, y: 0, z: 0, px: 0, pz: 0, n: 0 } : { x: e.x, y: e.y, z: e.z, px: p.x, pz: p.z, n: this.squares.size * 1e5 + far };
    const most = this.en.keeps(this.kept); if (this.built.size > most) for (const [k, b] of [...this.built].sort((a, c) => a[1].used - c[1].used).slice(0, this.built.size - most)) { if (b.used === this.frame) break; this.drop(k); }
  }
}
export class Furniture extends Near {
  load(f: FurnitureFile) { for (const r of f.things) this.keep(r[1], r[2], r); }
  protected draw(kit: Kit, r: number[], up: Up) { thing(kit, r, up); }
}
const MULCH: RGB = [0.105, 0.072, 0.05], SOIL: RGB = [0.115, 0.083, 0.06], BLOOMS: RGB[] = [[0.5, 0.05, 0.07], [0.62, 0.22, 0.34], [0.64, 0.62, 0.56], [0.64, 0.42, 0.06], [0.27, 0.13, 0.44], [0.62, 0.2, 0.05]], LEAVES: RGB[] = [[0.07, 0.13, 0.045], [0.1, 0.165, 0.05], [0.085, 0.14, 0.075], [0.13, 0.17, 0.06]];
const within = (P: [number, number][], x: number, z: number) => { let o = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) if (P[i][1] > z !== P[j][1] > z && x < ((P[j][0] - P[i][0]) * (z - P[i][1])) / (P[j][1] - P[i][1]) + P[i][0]) o = !o; return o; };
/** A piece of a flowerbed (0), rose bed (1) or a plot of vegetables (2), of tools/bake/beds.py. Its outline is the map's, its plants are made up. Leaves have 10 added to their red and blossoms 20, for the season (KIT_FRAG). */
export function bed(kit: Kit, k: number, P: [number, number][], up: Up) {
  const v = P.map(([x, z]) => new THREE.Vector2(x, z)), soil = k === 2 ? SOIL : MULCH, own = Math.floor(P[0][0] / 9) * 7 + Math.floor(P[0][1] / 9) * 13, rnd = (x: number, z: number, n: number) => { const s = Math.sin(x * 12.9898 + z * 78.233 + n * 37.719) * 43758.5453; return s - Math.floor(s); }, pick = <T>(l: T[], n: number) => l[(((Math.floor(n) % l.length) + l.length) % l.length)];
  for (const t of THREE.ShapeUtils.triangulateShape(v, [])) { const q = t.map((i): P3 => [P[i][0], up(P[i][0], P[i][1]) + (k === 2 ? 0.16 : 0.07), P[i][1]]); kit.board([q[0], q[1], q[2], q[2]], soil); }
  const step = k === 2 ? 0.75 : k === 1 ? 1 : 1.1, xs = P.map((p) => p[0]), zs = P.map((p) => p[1]), a = pick(BLOOMS, own), b = pick(BLOOMS, own * 3 + 2);
  for (let i = Math.floor(Math.min(...xs) / step); i * step < Math.max(...xs); i++) for (let j = Math.floor(Math.min(...zs) / step); j * step < Math.max(...zs); j++) {
    const r0 = rnd(i, j, 1), x = (i + 0.5 + (r0 - 0.5) * 0.7) * step, z = (j + 0.5 + (rnd(i, j, 2) - 0.5) * 0.7) * step, m = 0.22; if (![[m, 0], [-m, 0], [0, m], [0, -m]].every(([e, f]) => within(P, x + e, z + f))) continue;
    const s = rnd(i, j, 3), w = k === 2 ? 0.2 + s * 0.16 : 0.34 + s * 0.24, h = k === 2 ? 0.25 + s * 0.45 : k === 1 ? 0.65 + s * 0.35 : 0.3 + s * s * 0.7, y = up(x, z), g = pick(LEAVES, k === 2 ? own + j : own + r0 * 3), ever = k === 0 && r0 < 0.16, leaf: RGB = ever ? [0.045, 0.085, 0.04] : [g[0] + 10, g[1], g[2]], low: RGB = [leaf[0] - (ever ? 0.015 : 0.03), leaf[1] * 0.62, leaf[2] * 0.62], N = 5, turn = s * 6.28, p = (n: number, q: number, t: number): P3 => { const c = turn + (n / N) * 6.2832, d = w * q * (0.85 + 0.3 * rnd(i, j, 4 + (n % N))); return [x + Math.cos(c) * d, y + h * t, z + Math.sin(c) * d]; };
    for (let n = 0; n < N; n++) { kit.board([p(n, 0.8, 0.02), p(n + 1, 0.8, 0.02), p(n + 1, 1, 0.6), p(n, 1, 0.6)], low); kit.board([p(n, 1, 0.6), p(n + 1, 1, 0.6), [x, y + h, z], [x, y + h, z]], leaf); }
    if (k === 2 || ever || (k === 0 && s > 0.8)) continue; const c = rnd(i, j, 9) < 0.7 ? a : b, f: RGB = [c[0] + 20, c[1], c[2]], z0 = k === 1 ? 0.075 : 0.1;
    for (let n = 0; n < 6; n++) { const t = turn * 2 + n * 2.4, d = w * (n ? 0.45 + 0.35 * rnd(i, j, 10 + n) : 0), o: P3 = [x + Math.cos(t) * d, y + h * (1.06 - 0.38 * (d / w)), z + Math.sin(t) * d], tilt = (d / w) * 0.09; kit.board([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([e, q]): P3 => [o[0] + e * z0, o[1] - (e * Math.cos(t) + q * Math.sin(t)) * tilt, o[2] + q * z0]), f); }
  }
}
export interface BarrierIndex { asOf: string; /** how wide a square of the files is, in metres */ cell: number; /** which there are, as x_z.json beside the index */ cells: string[]; /** where no tree stands: x, z and a radius in metres */ bare?: [number, number, number][] }
/** The points of a row of tools/bake/barriers.py: what it is (fence() in zoo.ts), how high in tenths of a metre or 0, x, z, then steps, all in tenths of a metre. */
export function line(r: number[]): [number, number][] { let x = r[2], z = r[3]; const out: [number, number][] = [[x / 10, z / 10]]; for (let i = 4; i + 1 < r.length; i += 2) { x += r[i]; z += r[i + 1]; out.push([x / 10, z / 10]); } return out; }
/** Fences, walls, hedges and guard rails outside the parks, whose files are fetched when the camera comes near. */
export class Barriers extends Near {
  private cell = 0; private left = new Set<string>();
  constructor(en: Engine, on: () => boolean, private get: (cell: string) => Promise<number[][]>) { super(en, on); }
  load(f: BarrierIndex) { this.cell = f.cell; this.left = new Set(f.cells); }
  protected draw(kit: Kit, r: number[], up: Up) { fence(kit, r[0], line(r), up, r[1] / 10); }
  update() {
    const p = this.en.rig.pose, e = this.en.rig.cam.position; if (this.left.size && this.on() && p.dist < FAR * 3) for (const [x, z] of [[p.x, p.z], [e.x, e.z]]) for (const a of [-FAR, FAR]) for (const b of [-FAR, FAR]) { const k = `${Math.floor((x + a) / this.cell)}_${Math.floor((z + b) / this.cell)}`; if (this.left.delete(k)) void this.get(k).then((l) => { for (const r of l) this.keep(r[2], r[3], r); }).catch(() => { setTimeout(() => this.left.add(k), 20e3); }); }
    super.update();
  }
}
const GRANITE: RGB[] = [[0.3, 0.3, 0.3], [0.36, 0.355, 0.34], [0.45, 0.44, 0.41], [0.24, 0.24, 0.25], [0.3, 0.215, 0.19], [0.4, 0.37, 0.32]];
/** A headstone of tools/bake/graves.py: a slab (0), a tall stone (1) or a low one (2), its height, x and z in tenths of a metre and the way its row runs in degrees from east to north. Where it stands and how high it is was measured, its look is made up, and it bears nothing. */
export function stone(kit: Kit, r: number[], up: Up) {
  const [k, H, X, Z, turn] = r, x = X / 10, z = Z / 10, own = Math.abs(X * 7 + Z * 13) % 97, a = ((turn + (own % 7) - 3) * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), y = up(x, z), h = H / 10, G = GRANITE[own % GRANITE.length], side = G.map((v) => v * 0.8) as RGB;
  const at = (u: number, v: number, t: number): P3 => [x + u * c + v * s, y + t, z - u * s + v * c], block = (w: number, d: number, y0: number, y1: number, w1 = w, d1 = d) => { const q = [[-1, -1], [1, -1], [1, 1], [-1, 1]]; for (let i = 0; i < 4; i++) { const [p, o] = [q[i], q[(i + 1) % 4]]; kit.board([at(p[0] * w, p[1] * d, y0), at(o[0] * w, o[1] * d, y0), at(o[0] * w1, o[1] * d1, y1), at(p[0] * w1, p[1] * d1, y1)], i % 2 ? side : G); } kit.board(q.map(([u, v]) => at(u * w1, v * d1, y1)), G); };
  if (k === 2) return block(0.3 + (own % 5) * 0.04, 0.16, -0.1, h * 0.8, 0.3, 0.1);
  if (k === 1) { block(0.42, 0.42, -0.1, h * 0.22); return block(0.24, 0.24, h * 0.22, h, 0.15, 0.15); }
  const w = 0.28 + (own % 9) * 0.045, base = w > 0.4; if (base) block(w + 0.1, 0.2, -0.1, 0.16); const y0 = base ? 0.16 : -0.1; if (own % 3) return block(w, 0.09, y0, h); // cut straight, or with a round head
  const e = h - w * 0.35, n = 4, p = (i: number, v: number) => at(Math.cos((i / n) * Math.PI) * w, v, e + Math.sin((i / n) * Math.PI) * w * 0.35); block(w, 0.09, y0, e); for (let i = 0; i < n; i++) { kit.board([p(i, -0.09), p(i + 1, -0.09), p(i + 1, 0.09), p(i, 0.09)], G); for (const v of [-0.09, 0.09]) kit.board([p(i, v), p(i + 1, v), at(0, v, e), at(0, v, e)], G); }
}
/** Headstones, kept in the same way. */
export class Graves extends Barriers { protected side = 80; protected reach = 360; protected kept = 120; protected draw(kit: Kit, r: number[], up: Up) { stone(kit, r, up); } }
/** Flowerbeds and garden plots, kept in the same way. */
export class Beds extends Barriers { protected draw(kit: Kit, r: number[], up: Up) { bed(kit, r[0], line(r), up); } }
