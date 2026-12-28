import { expect, it } from 'vitest';
import { grow, hall, inside, rib, shaft } from '../web/src/live/monuments.ts';
import { toLat, toLon } from '../shared/geo.ts';

const at = (x: number, z: number): [number, number] => [toLon(x), toLat(z)];
it('a shaft is as tall as surveyed, ribbed in the middle and round at its foot', () => {
  const m = shaft({ at: at(100, 200), height: 60, foot: 6, top: 5, lobes: 4 }, 280), y = m.p.filter((_, k) => k % 3 === 1); expect(Math.max(...y)).toBeCloseTo(340); expect(Math.min(...y)).toBeLessThan(275);
  const wide = (v: number) => { const all = Array.from({ length: 96 }, (_, k) => rib((k / 96) * Math.PI * 2, 4, v)); return Math.max(...all) - Math.min(...all); }; expect(wide(0.5)).toBeGreaterThan(0.25); expect(wide(0.03)).toBe(0); expect(wide(0.98)).toBe(0);
  expect(rib(0, 4, 0.5)).toBe(1); expect(rib(Math.PI / 4, 4, 0.5)).toBeLessThan(0.7); // a rib faces each way, the flutes are at the corners
});
it('a hall stands on the survey’s foot, and its ring takes in the corners of the map’s own building', () => {
  const ring = [at(0, 0), at(20, 0), at(20, 10), at(0, 10)], m = hall({ ring, top: 13 }, 280); expect(Math.max(...m.p.filter((_, k) => k % 3 === 1))).toBeCloseTo(293); expect(Math.max(...m.i)).toBeLessThan(m.h.length);
  expect(inside([0, 0, 20, 0, 20, 10, 0, 10], 5, 5)).toBe(true); expect(inside([0, 0, 20, 0, 20, 10, 0, 10], 25, 5)).toBe(false); // the card of a building finds its shape by this
  const g = grow([0, 0, 20, 0, 20, 10, 0, 10], 0.6); expect(g[0]).toBeLessThan(0); expect(g[1]).toBeLessThan(0); expect(g[4]).toBeGreaterThan(20); expect(g[5]).toBeGreaterThan(10);
});
