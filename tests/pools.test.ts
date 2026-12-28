import { describe, expect, it } from 'vitest';
import { decks, wide } from '../web/src/engine/pools.ts';

/** A pool of w by d metres on ground that rises to the east, between a lawn and a street. */
const tile = (w: number, d: number, x = 0) => {
  const box = (m: number, x0: number, x1: number, z0: number, z1: number) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]].map(([a, b]) => [Math.round(a * 16), Math.round((200 + a * 0.05) * 16), Math.round(b * 16), m]), all = [...box(1, x - 40, x + 40, -40, 40), ...box(26, x, x + w, 0, d), ...box(30, x - 40, x + 40, 30, 36)];
  return { op: Int16Array.from(all.flatMap((v) => [v[0], v[1], v[2], 0])), oa: Uint8Array.from(all.flatMap((v) => [v[3], 128, 0, 0])), oi: Uint16Array.from([0, 4, 8].flatMap((o) => [o, o + 1, o + 2, o, o + 2, o + 3])) };
};
const laid = (s: ReturnType<typeof tile>) => { let area = 0; const order: number[] = [], x: number[] = [], z: number[] = [], off: number[] = []; for (let t = 0; t < s.oi.length; t += 3) { const c = [s.oi[t], s.oi[t + 1], s.oi[t + 2]], q = (v: number, k: number) => s.op[v * 4 + k] / 16; order.push(s.oa[c[0] * 4]); if (s.oa[c[0] * 4] !== 17) continue; area += Math.abs((q(c[1], 0) - q(c[0], 0)) * (q(c[2], 2) - q(c[0], 2)) - (q(c[2], 0) - q(c[0], 0)) * (q(c[1], 2) - q(c[0], 2))) / 2; for (const v of c) { x.push(q(v, 0)); z.push(q(v, 2)); off.push(Math.abs(q(v, 1) - 200 - q(v, 0) * 0.05)); } } return { area, order, x, z, off }; };
describe('the deck of a pool', () => {
  it('goes all round the water, corners and all, once, and follows the slope of the ground', () => {
    const s = tile(20, 10); decks(s); const d = laid(s), w = wide(200); expect(d.area).toBeCloseTo((20 + 2 * w) * (10 + 2 * w) - 200, 0); expect(Math.min(...d.x)).toBeCloseTo(-w, 1); expect(Math.max(...d.z)).toBeCloseTo(10 + w, 1); expect(Math.max(...d.off)).toBeLessThan(0.15);
  });
  it('lies on the lawn and under the water and the street', () => { const s = tile(20, 10); decks(s); const { order } = laid(s); expect(order.slice(0, 2)).toEqual([1, 1]); expect(order.slice(-4)).toEqual([26, 26, 30, 30]); expect(order.slice(2, -4).every((m) => m === 17)).toBe(true); });
  it('is not laid across a pool that goes on in the next tile, nor where there is no pool', () => {
    const s = tile(20, 10, 480), w = wide(200); decks(s); const d = laid(s); expect(d.area).toBeLessThan((20 + w) * (10 + 2 * w) - 200 + 1); expect(Math.max(...d.x)).toBeLessThan(500.1);
    const n = tile(1, 1), was = n.oi.length; n.oa.fill(1); decks(n); expect(n.oi.length).toBe(was);
  });
});
