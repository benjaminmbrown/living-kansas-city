import { describe, expect, it } from 'vitest';
import { onDay, sunDay, yearDay } from '../web/src/ui/clock.ts';
import { hourIn } from '../web/src/ui/dom.ts';
import { CITY } from '../shared/city.ts';

const WINTER = Date.UTC(2026, 11, 28, 18);
describe('another day of the year', () => {
  it('keeps the hour on the clock, also over the change to summer time', () => {
    for (const day of [15, 120, 172, 208, 300]) { const t = onDay(WINTER, day, 15.5); expect(yearDay(t)).toBe(day); expect(hourIn(t)).toBeCloseTo(15.5, 2); }
  });
  it('counts days by the city\'s own calendar, also late in the evening', () => {
    const late = Date.UTC(2026, 11, 28, 18) - (hourIn(WINTER) - 23) * 3600e3; expect(yearDay(late)).toBe(362); expect(yearDay(onDay(late, 172))).toBe(172); expect(hourIn(onDay(late, 172))).toBeCloseTo(23, 2);
  });
  it('stands the sun as high as that day does, and gives it that day\'s length', () => {
    const june = sunDay(onDay(WINTER, 172, 12)), dec = sunDay(onDay(WINTER, 355, 12));
    expect(june.high).toBeCloseTo(90 - Math.abs(CITY.center.lat) + 23.44, 0); expect(dec.high).toBeCloseTo(90 - Math.abs(CITY.center.lat) - 23.44, 0);
    expect(june.set! - june.rise!).toBeGreaterThan(dec.set! - dec.rise! + 4 * 3600e3);
  });
});
