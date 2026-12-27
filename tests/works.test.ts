import { describe, expect, it } from 'vitest';
import { cover, shape, type Work } from '../web/src/live/works.ts';
import { round, wider } from '../web/src/live/golf.ts';

const box: Work = [0, 0, 0, 40, 0, 40, 20, 0, 20], disc: Work = [1, ...Array.from({ length: 20 }, (_, i) => [Math.cos((i / 20) * 2 * Math.PI) * 10, Math.sin((i / 20) * 2 * Math.PI) * 10]).flat()];
const tops = (w: Work, k: number) => { const s = shape(w, 100); return s.k.flatMap((v, i) => (v === k ? [[s.p[i * 3], s.p[i * 3 + 1], s.p[i * 3 + 2]]] : [])); };
describe('tanks and basins of a water works', () => {
  it('hold their water below the rim and inside the wall, whichever way round the outline is drawn', () => {
    const back: Work = [0, 0, 20, 40, 20, 40, 0, 0, 0]; for (const w of [box, back]) { const water = tops(w, 4), rim = Math.max(...tops(w, 0).map((p) => p[1])); expect(water.length).toBeGreaterThan(3); for (const [x, y, z] of water) { expect(y).toBeLessThan(rim - 0.2); expect(x).toBeGreaterThan(0.1); expect(x).toBeLessThan(39.9); expect(z).toBeGreaterThan(0.1); expect(z).toBeLessThan(19.9); } }
  });
  it('have a bridge from the middle of a round tank to its wall', () => { const d = tops(disc, 3).map(([x, , z]) => Math.hypot(x, z)); expect(Math.min(...d)).toBeLessThan(1); expect(Math.max(...d)).toBeGreaterThan(9); expect(Math.max(...d)).toBeLessThan(10.4); });
  it('keep trees out of the water and not off the lawn beside it, and their dividers inside an outline with a corner cut out', () => {
    const l: Work = [0, 0, 0, 60, 0, 60, 22, 6, 22, 6, 24, 0, 24]; for (const [x, z, r] of cover(box)) { expect(x - r).toBeGreaterThan(-3); expect(x + r).toBeLessThan(43); expect(z + r).toBeLessThan(23); } expect(cover(disc)).toHaveLength(1);
    const low = tops(l, 0).filter((p) => Math.abs(p[1] - 101.05) < 1e-6); expect(low.length).toBeGreaterThan(0); for (const [x, , z] of low) expect(z < 22.2 || x < 6.3).toBe(true);
  });
  it('are nothing when the outline is broken', () => expect(shape([0, 1, 1, 2, 2], 0).i).toEqual([]));
});
describe('greens and fairways', () => {
  it('lose their corners and keep their place and nearly their size', () => { const q: [number, number][] = [[0, 0], [30, 0], [30, 30], [0, 30], [0, 0]], r = round(q), area = Math.abs(r.reduce((s, [a, b], i) => { const [c, d] = r[(i + 1) % r.length]; return s + a * d - c * b; }, 0)) / 2; expect(r.length).toBe(16); expect(area).toBeGreaterThan(700); expect(area).toBeLessThan(900); expect(Math.min(...wider(r, 2).map((p) => p[0]))).toBeLessThan(0); });
});
