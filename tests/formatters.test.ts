import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { dayKey, fDay, fTime, hourIn } from '../web/src/ui/dom.ts';

// The formatters are kept and used again. What they say must stay what a fresh toLocaleString says, all year round.
const TZ = CITY.tz, times = [0, 7, 13, 23].flatMap((h) => [0, 3, 6, 10].map((m) => Date.UTC(2026, m, 8, h, 5))).concat(Date.UTC(2026, 2, 8, 7, 59), Date.UTC(2026, 2, 8, 8, 1), Date.UTC(2026, 10, 1, 6, 59), Date.UTC(2019, 11, 31, 23, 30), Date.now());
describe('times and days in the panels', () => {
  it('fall on the day they fall on in the city, across midnight, clock changes and years', () => {
    for (const t of times) {
      expect(dayKey(t)).toBe(new Date(t).toLocaleDateString('en-CA', { timeZone: TZ }));
      const [h, m] = new Date(t).toLocaleTimeString('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit' }).split(':').map(Number); expect(hourIn(t)).toBeCloseTo((h % 24) + m / 60, 9);
    }
  });
  it('name the year only when it is another one', () => { expect(fDay(Date.UTC(2019, 5, 5, 18))).toContain('2019'); expect(fDay(Date.now())).not.toContain(String(new Date().getFullYear())); });
  it('do not stop the page on a time that is missing', () => { expect(fTime(NaN)).toBe('Invalid Date'); expect(fTime(undefined as unknown as number)).toBe('Invalid Date'); });
});
