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
  const by = (id: string) => units.find((d) => d.id === id)!, rate = (d: { rows: [string, string][] }) => row(d, 'Tax rate (2025)');
  it('give the total the county prints, where it prints one for each unit', () => {
    // read off the counties' own lists, so that a slip in the typed-in file or in matching the codes shows
    for (const [id, total] of [['KS052TU007', '138.92'], ['KS052TU114', '120.71'], ['KS061TU081', '102.72'], ['KS023TU066', '125.51'], ['KS030TU020', '115.88']]) expect(rate(by(id)), id).toBe(`$${total} for each $1,000 of assessed value`);
  });
  it('say "at least", and what is missing, where the parts were added up here', () => {
    const [op] = at(38.9822, -94.6708), [kck] = at(39.1141, -94.6275);
    expect(rate(op)).toBe('At least $98.93 for each $1,000 of assessed value'); expect(rate(kck), 'the sheet prints 160.381 for the city').toBe('At least $160.38 for each $1,000 of assessed value');
    for (const d of units.filter((q) => /^(Johnson|Wyandotte)/.test(row(q, 'County')!) && rate(q))) { expect(rate(d), d.id).toMatch(/^At least/); expect(row(d, 'Left out'), d.id).toMatch(/district/); }
    const country = units.filter((q) => /^Johnson/.test(row(q, 'County')!) && row(q, 'City') === 'Outside city limits' && rate(q)); expect(country.length).toBeGreaterThan(0);
    for (const d of country) expect(row(d, 'Left out'), 'a fire district is too much to leave unsaid').toMatch(/fire district \(13\.728 or 20\.964/);
  });
  it('show no rate for a unit whose city or schools are not known, or that the county does not list', () => {
    for (const d of units) { expect(!!rate(d), d.id).toBe(!row(d, 'Tax rate')); expect(row(d, 'Boundary certified')).toMatch(/ 202[56]$/); if (!row(d, 'City') || !row(d, 'Schools')) expect(rate(d), d.id).toBeUndefined(); }
    for (const id of ['KS052TU132', 'KS052TU134']) expect(row(by(id), 'Tax rate')).toMatch(/^Not shown: the county's 2025 list/);
  });
  it('say what the whole city and school district raise, and never pass that off as the unit\'s own', () => {
    const [op] = at(38.9822, -94.6708); // 5,608,148,149 at 14.540, by hand from the sheet
    expect(row(op, 'City raises (2025)')).toBe('About $81.5 million in property tax, citywide within Johnson County'); expect(row(op, 'Schools raise (2025)')).toBe('About $299 million in property tax, districtwide within Johnson County');
    for (const d of units) if (row(d, 'City raises (2025)') || row(d, 'Schools raise (2025)')) expect(row(d, 'Raised in this unit'), d.id).toMatch(/^Not known/);
  });
  it('have one rate for a school district, whichever county’s sheet it was read from', () => {
    const R = JSON.parse(readFileSync(new URL('../bake/kansas-rates.json', import.meta.url), 'utf8')), seen = new Map<string, number>(); let shared = 0;
    const note = (u: string, r: number, where: string) => { const had = seen.get(u); if (had !== undefined) { shared++; expect(r, `${u} in ${where}`).toBeCloseTo(had, 3); } else seen.set(u, r); };
    for (const [c, a] of Object.entries<any>(R.added)) for (const [u, l] of Object.entries<number[]>(a.schools)) note(u, l.reduce((x, y) => x + y, 0), c);
    for (const [c, l] of Object.entries<any>(R.listed)) for (const u of Object.values<any>(l)) note(String(u.usd), u.parts.schools, c);
    expect(shared).toBeGreaterThan(10);
  });
});
