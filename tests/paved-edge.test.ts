import { describe, expect, it } from 'vitest';
import { overEdge, pavedToEdge } from '../web/src/engine/sidewalks.ts';

/** a street as the tiles have it: two corners at each end, cut square to its own direction */
function street(x0: number, z0: number, x1: number, z1: number, wide: number, m = 30) {
  const L = Math.hypot(x1 - x0, z1 - z0), nx = (-(z1 - z0) / L) * wide / 2, nz = ((x1 - x0) / L) * wide / 2, p: number[] = [], a: number[] = [];
  for (const [x, z] of [[x0, z0], [x1, z1]]) for (const s of [1, -1]) { p.push(Math.round((x + nx * s) * 16), 0, Math.round((z + nz * s) * 16), 0); a.push(m, s > 0 ? 0 : 255, wide * 4, 0); }
  return { p: Int16Array.from(p), a: Uint8Array.from(a) };
}
const xs = (s: { p: Int16Array }) => [s.p[8] / 16, s.p[12] / 16];
describe('what is paved goes on to the edge of its square of the map', () => {
  it('closes the wedge that a slanted street cut square leaves open', () => { const s = street(400, 100, 499.8, 140, 10); expect(Math.min(...xs(s))).toBeLessThan(499); pavedToEdge(s.p, s.a); expect(Math.min(...xs(s))).toBeGreaterThanOrEqual(499.9); });
  it('leaves a street alone that ends inside the square', () => { const s = street(400, 100, 480, 140, 10), was = [...s.p]; pavedToEdge(s.p, s.a); expect([...s.p]).toEqual(was); });
  it('leaves a street alone that runs along the edge: carried on, it would lie across everything there', () => { const s = street(499.6, 0, 499.9, 200, 10), was = [...s.p]; pavedToEdge(s.p, s.a); expect([...s.p]).toEqual(was); });
  it('is exported for walks too', () => { expect(typeof overEdge).toBe('function'); });
});
