import { expect, it } from 'vitest';
import { basin, fountainName, fountainRows, type FountainRow, jetsOf, RIM, runs } from '../web/src/live/fountains.ts';

const ring = [-60, -40, 60, -40, 60, 40, -60, 40], round: FountainRow = [7, 0, 1000, 2000, 55, '', ring, []];
it('water of a basin lands inside its rim, whichever way the outline runs', () => {
  for (const r of [round, [...round.slice(0, 6), [60, 40, 60, -40, -60, -40, -60, 40], []] as unknown as FountainRow]) {
    const j = jetsOf(r); expect(j.length).toBeGreaterThan(8); for (const [x, z, way, far] of j) { expect(Math.abs(x + Math.cos(way) * far)).toBeLessThan(6); expect(Math.abs(z + Math.sin(way) * far)).toBeLessThan(4); }
    const b = basin(r, 280), up = (k: number) => { const [a, c, d] = [0, 1, 2].map((q) => b.i[k + q] * 3); return (b.p[c + 2] - b.p[a + 2]) * (b.p[d] - b.p[a]) - (b.p[c] - b.p[a]) * (b.p[d + 2] - b.p[a + 2]); };
    expect(Math.max(...b.p.filter((_, i) => i % 3 === 1))).toBeCloseTo(280 + RIM); const wet = b.p.filter((_, i) => b.part[Math.floor(i / 3)] === 1); expect(Math.max(...wet.filter((_, i) => i % 3 === 0))).toBeLessThan(106); expect(Math.max(...wet.filter((_, i) => i % 3 === 1))).toBeLessThan(280 + RIM); expect(up(b.i.length - 3)).toBeGreaterThan(0);
  }
});
it('jets that are mapped are used instead of the usual ones, and a pond or splash pad gets no wall', () => {
  expect(Math.max(...jetsOf([7, 1, 0, 0, 6, '', [], []]).map((j) => j[3]))).toBeLessThan(0.8); // a jet in a small pool stays over it
  expect(jetsOf([...round.slice(0, 7), [10, -20, 30, 5]] as unknown as FountainRow).map((j) => j.slice(0, 2))).toEqual([[1, -2], [3, 0.5]]); for (const k of [1, 2]) expect(basin([7, k, 0, 0, 30, '', ring, []], 0).i).toHaveLength(0);
});
it('they run in the warm months only, and the card says what is assumed and from when the map is', () => {
  expect([115, 414, 415, 715, 1015, 1016, 1228].map(runs)).toEqual([false, false, true, true, true, false, false]); expect(fountainName(round)).toBe('Fountain'); const rows = fountainRows(round, '2026-12-19', false, (d) => 'day ' + d); expect(rows.map(([k]) => k)).toEqual(['Size', 'Water', 'Last updated']); expect(rows[0][1]).toBe('About 36 ft across, as mapped'); expect(rows[2][1]).toBe('day 2026-12-19');
});
