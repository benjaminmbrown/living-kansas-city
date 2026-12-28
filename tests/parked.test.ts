import { describe, expect, it } from 'vitest';
import { full, fullBy } from '../web/src/live/parked.ts';
import { EVENTS, HOMES, SCHOOL, SEASON, SHOP, WORSHIP, type Now } from '../web/src/live/people.ts';
import { middles } from '../web/src/engine/stalls.ts';
describe('parked cars', () => {
  it('a lot of which nothing is known is nearly empty at night and fuller by day', () => { expect(full(3, false, 0.6)).toBeLessThan(0.05); expect(full(13, false, 0.6)).toBeGreaterThan(0.15); for (let o = 0; o < 1; o += 0.05) expect(full(4, false, o)).toBeLessThan(0.05); });
  it('a lot follows what it is beside: churches on Sunday, schools in the lessons, shops by day', () => { const n: Now = { hour: 11, day: 0, month: 10, date: 15, light: true, temp: 15, rain: 0, snow: 0 };
    expect(fullBy(WORSHIP, n, 1)).toBeGreaterThan(0.7); expect(fullBy(WORSHIP, { ...n, day: 2 }, 1)).toBeLessThan(0.1); expect(fullBy(SCHOOL, { ...n, day: 2 }, 1)).toBeGreaterThan(0.7); expect(fullBy(SCHOOL, n, 1)).toBeLessThan(0.1); expect(fullBy(SCHOOL, { ...n, day: 2, month: 7 }, 1)).toBeLessThan(0.1); expect(fullBy(SCHOOL, { ...n, day: 1, month: 12, date: 28 }, 1)).toBeLessThan(0.1); expect(fullBy(HOMES, { ...n, hour: 3 }, 1)).toBeGreaterThan(0.7); expect(fullBy(SEASON, { ...n, month: 12, hour: 13 }, 1)).toBeLessThan(0.05); expect(fullBy(EVENTS, n, 1)).toBeLessThan(0.05); expect(fullBy(SHOP, { ...n, hour: 14 }, 1)).toBeGreaterThan(0.4); expect(fullBy(SHOP, { ...n, hour: 3 }, 1)).toBeLessThan(0.05); });
  it('never fills a lot beyond its stalls', () => { for (let h = 0; h < 24; h += 0.5) for (let o = 0; o < 1; o += 0.05) { const f = full(h, true, o); expect(f).toBeGreaterThanOrEqual(0); expect(f).toBeLessThan(0.9); } });
  it('a car stands in the middle of its stall and points away from the aisle', () => {
    const m = middles([{ near: [[0, 5, 0], [2.75, 5, 0], [5.5, 5, 0]], far: [[0, 5, -5.2], [2.75, 5, -5.2], [5.5, 5, -5.2]], lot: 7, deep: 5.2 }]); expect(m.length).toBe(10); expect(m[0]).toBeCloseTo(1.375); expect(m[2]).toBeCloseTo(-2.6); expect(m[3]).toBeCloseTo(0); /* north */ expect(m[4]).toBe(7);
    const e = middles([{ near: [[0, 0, 0], [0, 0, 2.75]], far: [[5, 0, 0], [5, 0, 2.75]], lot: 1, deep: 5 }]); expect(e[3]).toBeCloseTo(Math.PI / 2); // east
  });
});
