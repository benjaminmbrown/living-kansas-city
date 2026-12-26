import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { groundOf, read, within } from '../../../web/src/live/districts.ts';
import { toX, toZ } from '../../../shared/geo.ts';

const list = read(JSON.parse(readFileSync(new URL('../static/parks/grounds.json', import.meta.url), 'utf8')));
const at = (lat: number, lon: number) => list.find((d) => within(d, toX(lon), toZ(lat)));
const row = (d: { rows: [string, string][] }, k: string) => d.rows.find((r) => r[0] === k)?.[1];

describe('park outlines', () => {
  it('have an outline for parks large and small', () => {
    expect(at(39.0325, -94.594)?.name).toBe('Jacob L. Loose Memorial Park');
    for (const [n, acres] of [['Swope Park', 1795], ['Shawnee Mission Park', 1349], ['Ironwoods Park', 65]] as const) { const d = list.find((q) => q.name === n)!; expect(row(d, 'Size')).toBe(`About ${acres.toLocaleString('en-US')} acres`); }
    expect(list.filter((d) => /half an acre|an acre/.test(row(d, 'Size')!)).length).toBeGreaterThan(100); expect(list.length).toBeGreaterThan(1100);
  });
  it('put a small one before the larger one around it, since the first under the pointer is taken, and say which that is', () => {
    const area = (d: (typeof list)[0]) => (d.box[2] - d.box[0]) * (d.box[3] - d.box[1]), i = list.findIndex((d) => row(d, 'Inside') === 'Swope Park' || row(d, 'Inside') === 'Shawnee Mission Park');
    expect(i).toBeGreaterThanOrEqual(0); const big = list.findIndex((d) => d.name === row(list[i], 'Inside')); expect(i).toBeLessThan(big); expect(area(list[i])).toBeLessThan(area(list[big]));
  });
  it('tell parks of one name apart by where they are, for a name picked in the search', () => {
    const two = list.filter((d) => d.name === 'Santa Fe Trail Park'); expect(two.map((d) => row(d, 'City')).sort()).toEqual(['Independence, Missouri', 'Prairie Village, Kansas']);
    for (const d of two) expect(groundOf(list, d.name, (d.box[0] + d.box[2]) / 2, (d.box[1] + d.box[3]) / 2)).toBe(d); expect(groundOf(list, 'Santa Fe Trail Park', 0, 0)).toBeUndefined();
  });
  it('say so when the map has no name or does not know who may use a place, and keep those out of the search', () => {
    for (const d of list) { expect(row(d, 'City'), d.name).toMatch(/Missouri|Kansas/); expect(!!d.unnamed).toBe(/without a name on the map$/.test(d.name)); if (d.unnamed) expect(row(d, 'Access'), d.id).toBeTruthy(); }
  });
});
