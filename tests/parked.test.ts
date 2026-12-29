import { describe, expect, it } from 'vitest';
import { full, fullBy, inDrives, mapped } from '../web/src/live/parked.ts';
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
describe('cars in driveways', () => {
  const row = (long: number, wide: number, n = 600) => Array.from({ length: n }, (_, k) => ({ x: k * 18 - 5400, z: 40, sx: k * 18 - 5400, sz: 40 + long, wide, paved: 'concrete' as const }));
  it('stand on some of them, on the pavement, clear of the garage door and of the walk along the street', () => {
    for (const [long, wide] of [[9, 5.4], [9, 3.2], [16, 3.2], [30, 5.4]]) {
      const at = inDrives(row(long, wide), 500, -500, 40); expect(at.length).toBeGreaterThan(180); expect(at.length).toBeLessThan(420);
      for (const [x, z, head] of at) { const across = Math.abs(x + 5400 - Math.round((x + 5400) / 18) * 18); expect(across + 0.95).toBeLessThan(wide / 2 + 0.25); expect(z - 40).toBeGreaterThan(2.7); expect(40 + long - z).toBeGreaterThan(3.2); expect(Math.abs(Math.sin(head))).toBeLessThan(0.05); }
    }
  });
  it('do not stand in one another', () => { const at = inDrives(row(30, 3.2), 0, 0, 3).sort((a, b) => a[0] - b[0]); let pairs = 0; for (let k = 1; k < at.length; k++) if (Math.abs(at[k][0] - at[k - 1][0]) < 2) { pairs++; expect(Math.abs(at[k][1] - at[k - 1][1])).toBeGreaterThan(5); } expect(pairs).toBeGreaterThan(30); });
  it('also stand in those that the map has, from the house outwards', () => { const at = inDrives(mapped(Array.from({ length: 200 }, (_, k) => [k * 100, 50, 0, -120])), 0, 0, 5); expect(at.length).toBeGreaterThan(50); for (const [, z] of at) { expect(z).toBeLessThan(2.4); expect(z).toBeGreaterThan(-3.8); } });
  it('mostly point at the garage', () => { const at = inDrives(row(9, 5.4), 0, 0, 3), out = at.filter(([, , head]) => Math.cos(head) < 0).length / at.length; expect(out).toBeGreaterThan(0.05); expect(out).toBeLessThan(0.3); });
  it('leave one that is too short alone', () => { expect(inDrives(row(6, 5.4), 0, 0, 1)).toEqual([]); });
  it('are drawn by lot anew each day and stay all day, so that nothing tells when a home is empty', () => {
    const d = row(9, 3.2), a = inDrives(d, 0, 0, 10), b = inDrives(d, 0, 0, 11), set = new Set(a.map((q) => Math.round(q[0] / 18))), both = b.filter((q) => set.has(Math.round(q[0] / 18))).length / b.length;
    expect(inDrives(d, 0, 0, 10)).toEqual(a); expect(both).toBeGreaterThan(0.25); expect(both).toBeLessThan(0.6); // as often as chance has it
  });
});
