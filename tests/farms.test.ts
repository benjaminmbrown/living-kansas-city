import { describe, expect, it } from 'vitest';
import { fieldDay } from '../web/src/engine/sky.ts';
import { dayOf } from '../web/src/engine/ground.ts';
import { MATS } from '../web/src/engine/ground.ts';
import { CITY } from '../shared/city.ts';
import { readFileSync } from 'node:fs';

describe('farm fields', () => {
  it('count days as the calendar does', () => { expect([dayOf('01-01'), dayOf('04-15'), dayOf('12-31')]).toEqual([1, 105, 365]); expect(fieldDay(Date.UTC(2026, 3, 15, 18), null)).toBe(105); expect(fieldDay(Date.UTC(2028, 11, 31), null)).toBe(365); });
  it('follow the season a visitor chose, whatever today is, half a year on in the south', () => {
    const today = Date.UTC(2026, 11, 26); expect(fieldDay(today, 'summer')).toBe(fieldDay(Date.UTC(2026, 2, 1), 'summer')); expect(fieldDay(today, 'summer', 'south')).toBeLessThan(60);
  });
  it('take grass for the ground that the tiles tell apart', () => { expect(readFileSync('tools/bake/farms.py', 'utf8')).toContain(`GRASS, MEADOW, PASTURE = ${MATS.grass}, 200, 201`); });
  it.runIf(CITY.farms)('show every season as something else: shoots, tall crops, harvest under way, and none growing in winter but winter crops', () => {
    // the same sums as fieldAt in ground.ts, for the first and last fields of each crop to be planted and cut
    const state = (day: number, plant: number, cut: number) => { const age = (day - plant + 365) % 365, life = (cut - plant + 365) % 365; return age >= life ? 'cut' : age < 58 ? 'young' : 'grown'; };
    const all = (s: 'spring' | 'summer' | 'autumn' | 'winter') => CITY.farms!.crops.filter((c) => !c.id.startsWith('winter')).flatMap((c) => { const [a, b, x, y] = [...c.plant, ...c.harvest].map(dayOf); return [state(fieldDay(0, s, 'north'), a, x), state(fieldDay(0, s, 'north'), b, y)]; });
    expect(all('spring')).toContain('young'); expect(all('spring')).toContain('cut'); expect(all('summer')).not.toContain('cut'); expect(all('summer')).toContain('grown'); expect(new Set(all('autumn'))).toEqual(new Set(['cut', 'grown'])); expect(new Set(all('winter'))).toEqual(new Set(['cut']));
  });
});
