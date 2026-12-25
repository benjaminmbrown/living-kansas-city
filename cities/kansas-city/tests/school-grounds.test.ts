import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY, check } from '../../../shared/city.ts';
import { canHighlight, layer } from '../../../web/src/live/layers.ts';

type File = { asOf: string; districts: { id: string; name: string; rows: [string, string][]; areas: [string, string, string][]; rings: number[][] }[] };
const read = (f: string) => JSON.parse(readFileSync(new URL(`../static${f}`, import.meta.url), 'utf8')) as File;
const own = CITY.outlines!.find((o) => o.quiet)!, d = read(own.file), of = (re: RegExp) => d.districts.filter((x) => re.test(x.name));

describe('school grounds', () => {
  it('are on from the start, since they show only when pointed at, and can be highlighted; the area layers stay off', () => {
    expect(layer(own.id).on).toBe(true); expect(canHighlight(layer(own.id))).toBe(true);
    for (const o of CITY.outlines!.filter((x) => !x.quiet)) { expect(layer(o.id).on, o.id).toBe(false); expect(canHighlight(layer(o.id)), o.id).toBe(false); }
    expect(() => check({ ...CITY, outlines: [{ ...own, quiet: 'yes' }] }, CITY.id)).toThrow(/quiet/);
  });
  it('every Boundaries button leads to an outline that is there, so that none does nothing', () => {
    const ids = new Map(CITY.outlines!.map((o) => [o.id, new Set((read(o.file)).districts.map((x) => x.id))]));
    for (const x of d.districts) { expect(x.areas.length, x.name).toBeGreaterThan(0); for (const [word, l, id] of x.areas) expect(ids.get(l)?.has(id), `${x.name}: ${word}`).toBe(true); }
  });
  it('the three schools on the shared site each show their own area', () => expect(of(/^Blue Valley West/).map((x) => x.areas.map((a) => a[0]))).toEqual([['Blue Valley West High', 'Pleasant Ridge Middle', 'Cedar Hills Elementary']]));
  it('two schools of one name do not share an area', () => { const s = of(/^Sunflower Elementary/); expect(s).toHaveLength(2); expect(new Set(s.map((x) => x.areas[0][2])).size).toBe(2); });
  it('a private school is given the public district by that name, never an attendance area', () => { for (const x of of(/^(Rockhurst|Bishop Miege|Saint Thomas Aquinas) High/)) expect(x.areas.map((a) => a[0])).toEqual(['School district']); });
  it('leaves out homes for young people, and has no place twice', () => { expect(of(/Residential Center|Detention|Juvenile/)).toEqual([]); expect(new Set(d.districts.map((x) => x.id)).size).toBe(d.districts.length); expect(d.districts.length).toBeGreaterThan(550); });
});
