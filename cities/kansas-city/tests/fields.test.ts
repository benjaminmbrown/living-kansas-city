import { describe, expect, it } from 'vitest';
import { load, toEntity } from '../adapters/culture/fields.ts';
import { load as schools } from '../adapters/culture/school-fields.ts';
import { insideWay } from '../../../web/src/live/ways.ts';

const d = load(), px = (p: number[]) => [p[1] * 86505, -p[0] * 111017] as [number, number], MNU = 'MidAmerica Nazarene University';

describe('kc-fields', () => {
  it('has the fields of a college by their own names, which school fields never covered', () => {
    const m = d.places.filter((r) => r.at === MNU).map((r) => r.name); for (const n of ['Pioneer Stadium', 'Robbie Jones Field', 'Williams Field']) expect(m).toContain(`${n}, ${MNU}`); expect(m.length).toBeGreaterThan(10);
  });
  it('shows no field twice: none is also on the list of school fields', () => { const s = new Set(schools().places.map((r) => r.id)); expect(d.places.filter((r) => s.has(r.id))).toEqual([]); expect(new Set(d.places.map((r) => r.id)).size).toBe(d.places.length); });
  it('says so when it does not know who may play, and never names a court after a home or an address', () => {
    for (const r of d.places) { if (/access unknown/.test(r.name)) { expect(r.access, r.name).toBe('Unknown: may be private'); expect(r.at, r.name).toBeUndefined(); } expect(r.name, r.name).not.toMatch(/\b\d{3,5} (N|S|E|W|North|South|East|West)?\.? ?\w+ (St|Street|Ave|Avenue|Rd|Road|Ter|Terrace|Dr|Drive)\b/); }
  });
  it('says when the map gives no sport, and guesses none', () => { for (const r of d.places) expect(r.sport === 'Not given on the map', r.name).toBe(r.type === 'Sports field'); });
  it('stands each marker inside its own outline, on the map', () => { for (const r of d.places) { expect(toEntity(r, d.asOf), r.id).not.toBeNull(); expect(insideWay(r.path.map(px), ...px([r.lat, r.lon])), `${r.id} ${r.name}`).toBeGreaterThan(0); } });
});
