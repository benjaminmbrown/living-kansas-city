import { describe, expect, it } from 'vitest';
import { busyAt } from '../web/src/live/traffic.ts';

describe('simulated traffic by the hour', () => {
  it('has two rush hours on a weekday, well above the hours around them, and hardly anyone at night', () => {
    for (const day of [1, 2, 3, 4, 5]) { const f = (h: number) => busyAt(h, day).fill; expect(f(7.5)).toBeGreaterThan(f(10.5) * 1.8); expect(f(17)).toBeGreaterThan(f(12) * 1.8); expect(f(3)).toBeLessThan(0.06); }
  });
  it('leads into the city in the morning and out of it in the evening', () => { expect(busyAt(7.8, 2).lean).toBeCloseTo(1, 1); expect(busyAt(17, 2).lean).toBeCloseTo(-1, 1); expect(busyAt(12.5, 2).lean).toBeCloseTo(0, 5); });
  it('has no rush hour on a weekend', () => { for (const day of [0, 6]) for (let h = 0; h < 24; h += 0.5) { const b = busyAt(h, day); expect(b.lean).toBe(0); expect(b.fill).toBeLessThan(0.65); } });
  it('slows the big roads when they are full, not the side streets', () => { const p = busyAt(17, 3).pace, n = busyAt(11, 3).pace; expect(p[2]).toBeLessThan(n[2] * 0.7); expect(p[1]).toBeLessThan(n[1]); expect(p[0]).toBe(1); });
  it('runs on without a jump past midnight', () => expect(Math.abs(busyAt(23.999, 2).fill - busyAt(0, 3).fill)).toBeLessThan(0.01));
});
