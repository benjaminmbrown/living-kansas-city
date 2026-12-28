import { describe, expect, it } from 'vitest';
import { ROUND, Showcase, type Stop, TURN } from '../web/src/ui/showcase.ts';

const at = (name: string, lon: number, day = false): Stop => ({ name, lat: 39, lon, dist: 400, tilt: 25, ...(day ? { day } : {}) });
const run = (s: Showcase, n: number, dark = false) => { let lon = 0; return Array.from({ length: n }, () => { const q = s.next(39, lon, dark); lon = q.lon; return q.name; }); };
describe('the full screen tour', () => {
  const stops = [...'abcdefghij'].map((n, i) => at(n, i / 10, n === 'c'));
  it('shows every stop before any comes again, so whoever watches for long sees the whole city', () => { const l = run(new Showcase(stops), 10); expect(new Set(l).size).toBe(10); });
  it('never shows a stop twice in a row, not even from one round to the next', () => { for (let k = 0; k < 20; k++) { const l = run(new Showcase(stops), 60); for (let i = 1; i < l.length; i++) expect(l[i]).not.toBe(l[i - 1]); } });
  it('goes to one of the nearest three, so that it does not cross the city each time', () => { const s = new Showcase(stops, () => 0.99); expect(s.next(39, 0, false).name).toBe('c'); });
  it('leaves out after dark what has no lights', () => { expect(run(new Showcase(stops), 40, true)).not.toContain('c'); expect(run(new Showcase(stops), 10)).toContain('c'); });
  it('still has something to show with a single stop', () => { expect(run(new Showcase([at('a', 0, true)]), 3, true)).toEqual(['a', 'a', 'a']); });
  it('goes all the way round', () => { expect(TURN * ROUND).toBeCloseTo(360); });
});
