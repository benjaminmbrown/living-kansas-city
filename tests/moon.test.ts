import { describe, expect, it } from 'vitest';
import { crossing, daysToPhase, elongation, moonAt, moonlight, moonTimes } from '../shared/astro.ts';

const min = 60e3, at = (s: string) => Date.parse(s);
// Times from the US Naval Observatory, aa.usno.navy.mil, for 39.0997, -94.5786
describe('the Moon', () => {
  it('is full, half and new when the almanac says', () => {
    for (const [angle, s] of [[180, '2026-12-24T01:28Z'], [270, '2026-12-30T18:59Z'], [90, '2027-01-15T20:34Z']] as const) expect(Math.abs(crossing(elongation, angle, at(s) - 3 * 864e5, at(s) + 3 * 864e5) - at(s))).toBeLessThan(2 * min);
  });
  it('rises and sets when the almanac says, as seen from the ground', () => {
    const near = (t: number | undefined, s: string) => expect(Math.abs(t! - at(s)), s).toBeLessThan(2 * min);
    const a = moonTimes(at('2026-12-26T00:00Z'), 39.0997, -94.5786), b = moonTimes(at('2027-01-02T00:00Z'), 39.0997, -94.5786); near(a.rise, '2026-12-26T01:08Z'); near(a.set, '2026-12-26T15:56Z'); near(b.rise, '2027-01-02T09:13Z'); near(b.set, '2027-01-02T19:04Z');
  });
  it('gives a tenth of its light when half of it is lit, and more when it is near', () => {
    expect(moonlight(0, 384400)).toBe(1); expect(moonlight(90, 384400)).toBeGreaterThan(0.08); expect(moonlight(90, 384400)).toBeLessThan(0.11); expect(moonlight(0, 357000)).toBeGreaterThan(1.1);
  });
  it('shows another phase on a real night near this one, at the same hour', () => {
    const now = at('2026-12-26T03:00Z'); for (const [angle, lo, hi] of [[0, 0, 0.03], [90, 0.38, 0.62], [180, 0.97, 1], [270, 0.38, 0.62]]) { const d = daysToPhase(now, angle), m = moonAt(now + d * 864e5, 39.1, -94.6); expect(Number.isInteger(d)).toBe(true); expect(Math.abs(d)).toBeLessThanOrEqual(15); expect(m.illum).toBeGreaterThanOrEqual(lo); expect(m.illum).toBeLessThanOrEqual(hi); }
  });
});
