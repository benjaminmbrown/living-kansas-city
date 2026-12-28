import { Barriers } from './furniture.ts';
import type { Kit, P3, RGB } from './pitches.ts';

/**
 * What stands beside and across streets and paths, from the files of tools/bake/roadside.py: bus stops, bollards, gates, barrier arms, billboards, storm sirens, utility cabinets, charging stations and concrete blocks.
 * That one is there is OpenStreetMap's; what it looks like is the usual for its kind. Billboards are blank and nothing bears a name.
 */
export const ROADSIDE = ['bus stop', 'bollard', 'gate', 'barrier arm', 'billboard', 'siren', 'cabinet', 'charging station', 'block'];
type Up = (x: number, z: number) => number;
const STEEL: RGB = [0.3, 0.31, 0.32], ZINC: RGB = [0.38, 0.39, 0.39], DARK: RGB = [0.05, 0.055, 0.06], WHITE: RGB = [0.6, 0.6, 0.58], YELLOW: RGB = [0.5, 0.34, 0.03], RED: RGB = [0.36, 0.04, 0.035], BLUE: RGB = [0.05, 0.12, 0.3], GREEN: RGB = [0.1, 0.16, 0.1], BROWN: RGB = [0.2, 0.13, 0.08], CONCRETE: RGB = [0.42, 0.41, 0.38], STONE: RGB = [0.36, 0.32, 0.25], GLASS: RGB = [0.3, 0.38, 0.39], PAPER: RGB = [0.5, 0.5, 0.47];
const TONES = [YELLOW, YELLOW, DARK, RED, WHITE, CONCRETE, GREEN, BROWN];

/** One thing: what it is, variant, x, z, the way it faces in degrees, size, lengths in tenths of a metre. Its front is at +v. */
export function roadside(kit: Kit, r: number[], up: Up) {
  const [k, how, X, Z, turn, size] = r, x = X / 10, z = Z / 10, a = (turn * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a), base = up(x, z), own = Math.abs(X * 7 + Z * 13) % 97, at = (u: number, v: number, y: number): P3 => [x + u * c + v * s, base + y, z - u * s + v * c];
  /** a block from u0 to u1 across, v0 to v1 deep and y0 to y1 high */
  const block = (u0: number, u1: number, v0: number, v1: number, y0: number, y1: number, t: RGB) => { const q = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], side = t.map((n) => n * 0.85) as RGB; kit.board(q.map(([u, v]) => at(u, v, y1)), t); for (let i = 0; i < 4; i++) { const [p, o] = [q[i], q[(i + 1) % 4]]; kit.board([at(p[0], p[1], y0), at(o[0], o[1], y0), at(o[0], o[1], y1), at(p[0], p[1], y1)], side); } };
  const post = (u: number, v: number, top: number, t: RGB, w = 0.03, sides = 5) => kit.bar(at(u, v, -0.15), at(u, v, top), w, t, sides);
  switch (k) {
    case 0: {
      post(0, 0, 2.7, ZINC, 0.03); for (const v of [-0.012, 0.012]) block(-0.2, 0.2, v - 0.008, v + 0.008, 2.05, 2.65, BLUE); block(-0.15, 0.15, 0.021, 0.024, 2.4, 2.55, WHITE); // it is seen by those who come along the street as well
      if (how & 2) { const w = 1.6; for (const u of [-w, w]) for (const v of [-2.1, -1]) post(u - 2.6, v, 2.35, DARK, 0.035, 4); block(-w - 2.75, w - 2.45, -2.25, -0.8, 2.35, 2.45, DARK); kit.board([at(-w - 2.6, -2.1, 0.25), at(w - 2.6, -2.1, 0.25), at(w - 2.6, -2.1, 2.15), at(-w - 2.6, -2.1, 2.15)], GLASS); kit.board([at(-w - 2.6, -2.1, 0.25), at(-w - 2.6, -1.1, 0.25), at(-w - 2.6, -1.1, 2.15), at(-w - 2.6, -2.1, 2.15)], GLASS); }
      if (how & 3) { const u0 = -3.5, v = how & 2 ? -1.75 : -0.9; block(u0, u0 + 1.8, v - 0.2, v + 0.2, 0.42, 0.47, STEEL); for (const u of [u0 + 0.2, u0 + 1.6]) block(u - 0.03, u + 0.03, v - 0.17, v + 0.17, -0.1, 0.42, DARK); }
      if (how & 4) kit.bar(at(0.7, -0.6, -0.05), at(0.7, -0.6, 0.9), 0.24, DARK, 8); break;
    }
    case 1: { const h = (size || 9.5) / 10, t = TONES[how] ?? YELLOW, w = how === 5 ? 0.13 : 0.075; kit.bar(at(0, 0, -0.1), at(0, 0, h), w, t, 7); kit.bar(at(0, 0, h), at(0, 0, h + w * 0.5), w * 0.65, t, 7); if (how < 4) kit.bar(at(0, 0, h - 0.2), at(0, 0, h - 0.1), w + 0.004, how === 1 || !how ? DARK : WHITE, 7); break; }
    case 2: { // one wing over a path or a lane, two over what is wider; open, they stand along the way
      const w = size / 10, two = w > 4, h = w < 2 ? 1.1 : 1.25, t = [ZINC, ZINC, GREEN, DARK][own % 4], wing = two ? w / 2 : w, swing = how ? 0 : 1.45;
      for (const e of two ? [-1, 1] : [-1]) {
        const u0 = (e * w) / 2, p = (d: number, y: number) => at(u0 - e * Math.cos(swing) * d, -Math.sin(swing) * d, y); post(u0, 0, h + 0.15, t, 0.055); for (const y of w < 2 ? [0.12, 0.6, h] : [0.2, 0.45, 0.72, 1, h]) kit.bar(p(0.06, y), p(wing - 0.05, y), 0.022, t, 4); for (const d of [0.08, wing / 2, wing - 0.06]) kit.bar(p(d, 0.15), p(d, h), 0.022, t, 4); kit.bar(p(0.08, 0.2), p(wing / 2, h), 0.016, t, 3);
      }
      if (!two) post(w / 2, 0, h + 0.05, t, 0.05); break;
    }
    case 3: { const w = size / 10, u0 = -w / 2 - 0.35, lift = 1.35, p = (d: number) => at(u0 + 0.1 + Math.cos(lift) * d, 0.24, 0.95 + Math.sin(lift) * d), L = Math.max(2.4, w - 0.3), n = 6; block(u0 - 0.17, u0 + 0.17, -0.17, 0.17, -0.1, 1.1, own % 2 ? YELLOW : WHITE); for (let i = 0; i < n; i++) kit.bar(p((i / n) * L), p(((i + 1) / n) * L), 0.04, i % 2 ? RED : WHITE, 4); break; } // up, as cars go through
    case 4: { const h = 6 + (own % 5), w = own % 3 ? 5.2 : 3.6, H = w > 5 ? 3.2 : 1.9; kit.bar(at(0, 0, -0.3), at(0, 0, h + 0.4), 0.42, STEEL, 10); for (const v of [-0.55, 0.55]) { const e = Math.sign(v); block(-w, w, Math.min(v, v + e * 0.14), Math.max(v, v + e * 0.14), h, h + H, DARK); kit.board([at(-w + 0.12, v + e * 0.15, h + 0.12), at(w - 0.12, v + e * 0.15, h + 0.12), at(w - 0.12, v + e * 0.15, h + H - 0.12), at(-w + 0.12, v + e * 0.15, h + H - 0.12)], PAPER); block(-w, w, Math.min(v + e * 0.14, v + e * 0.9), Math.max(v + e * 0.14, v + e * 0.9), h - 0.12, h - 0.06, ZINC); } block(-w * 0.8, w * 0.8, -0.5, 0.5, h + 0.2, h + 0.5, STEEL); break; }
    case 5: { const h = 13.5; kit.bar(at(0, 0, -0.3), at(0, 0, h), 0.15, own % 2 ? BROWN : ZINC, 7); const t: RGB = own % 3 ? [0.44, 0.4, 0.26] : WHITE; for (let i = 0; i < 4; i++) { const y = h + 0.1 + i * 0.28; kit.bar(at(0, 0, y), at(0, 0, y + 0.12), 0.42, t, 10); kit.bar(at(0, 0, y + 0.12), at(0, 0, y + 0.28), 0.2, DARK, 8); } kit.bar(at(0, 0, h + 1.2), at(0, 0, h + 1.3), 0.5, t, 10); block(-0.25, 0.25, 0.14, 0.45, 1.3, 2.3, ZINC); break; }
    case 6: { const h = (size || 11) / 10, w = 0.3 + (own % 5) * 0.09, t = how ? TONES[how] : [GREEN, ZINC, [0.34, 0.33, 0.27] as RGB][own % 3]; block(-w - 0.08, w + 0.08, -0.33, 0.33, -0.15, 0.06, CONCRETE); block(-w, w, -0.25, 0.25, 0.06, h, t); kit.board([at(-0.008, 0.256, 0.15), at(0.008, 0.256, 0.15), at(0.008, 0.256, h - 0.1), at(-0.008, 0.256, h - 0.1)], DARK); break; }
    case 7: { const n = Math.max(1, Math.min(6, Math.ceil(size / 20))); for (let i = 0; i < n; i++) { const u = (i - (n - 1) / 2) * 3, h = 1.65; block(u - 0.2, u + 0.2, -0.12, 0.12, 0, h, own % 2 ? WHITE : ZINC); block(u - 0.14, u + 0.14, 0.12, 0.13, 1.05, 1.45, DARK); for (const e of [-1, 1]) for (let j = 0; j < 4; j++) { const q = (m: number) => at(u + e * 0.23, 0.05 + Math.sin((m / 4) * Math.PI) * 0.12, 1.2 - Math.sin((m / 4) * Math.PI) * 0.75 + (m / 4) * 0.1); kit.bar(q(j), q(j + 1), 0.016, DARK, 3); } } break; }
    case 8: { const t = how ? STONE : CONCRETE, h = 0.6 + (own % 3) * 0.08; block(-0.45, 0.45, -0.4, 0.4, -0.15, h, t); break; }
  }
}
/** They are fetched and put together near the camera, as the fences are. */
export class Roadside extends Barriers { protected draw(kit: Kit, r: number[], up: Up) { roadside(kit, r, up); } }
