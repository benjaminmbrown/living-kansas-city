import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { read, within } from '../../../web/src/live/districts.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { CITY } from '../../../shared/city.ts';

const open = (f: string) => read(JSON.parse(readFileSync(new URL(`../static${f}`, import.meta.url), 'utf8')));
const units = open('/tax/kansas.json'), at = (la: number, lo: number) => units.filter((d) => within(d, toX(lo), toZ(la)));
const row = (d: { rows: [string, string][] }, k: string) => d.rows.find((r) => r[0] === k)?.[1];

describe('Kansas tax units', () => {
  it('share a layer with the Missouri districts without either taking the other’s id: a building’s card opens its district by id', () => {
    const all = ([CITY.districts!.file].flat()).flatMap(open); expect(all.length).toBeGreaterThan(units.length); expect(new Set(all.map((d) => d.id)).size).toBe(all.length);
  });
  it('put a known spot in one unit, with its city and schools', () => {
    for (const [la, lo, county, city, schools] of [[38.9822, -94.6708, 'Johnson', 'Overland Park', 'Shawnee Mission'], [39.1141, -94.6275, 'Wyandotte', 'Kansas City, KS', 'Kansas City, KS'], [39.3111, -94.9225, 'Leavenworth', 'Leavenworth', 'Leavenworth']] as const) {
      const l = at(la, lo); expect(l, city).toHaveLength(1); expect([row(l[0], 'County'), row(l[0], 'City'), row(l[0], 'Schools')]).toEqual([`${county} County, Kansas`, city, schools]);
    }
    expect(at(39.0997, -94.5786), 'downtown, in Missouri').toEqual([]);
  });
  it('say plainly that no rate is known, so that nobody takes the card for a tax bill', () => { for (const d of units) { expect(row(d, 'Tax rate')).toMatch(/^Not in/); expect(row(d, 'Boundary certified')).toMatch(/ 202[56]$/); } });
});
