import { describe, expect, it } from 'vitest';
import adapter, { BANDS, FLOOR, dataset, draw, gather, type Row } from '../adapters/civic/kcpd-map.ts';
import { toLat, toLon } from '../../../shared/geo.ts';
import { CITY } from '../../../shared/city.ts';
import { Areas } from '../../../web/src/live/areas.ts';

const city: [number, number][][] = [[[0, 0], [1000, 0], [1000, 1000], [0, 1000], [0, 0]]];
let n = 0; const row = (description: string, x = 100, z = 100, more: Partial<Row> = {}): Row => ({ report: `R${n++}`, description, dvflag: false, location: { coordinates: [toLon(x), toLat(z)] }, ...more });
const many = (k: number, f: () => Row) => Array.from({ length: k }, f);
/** What a visitor's page would say about a spot. */
async function says(rows: Row[], x = 100, z = 100, map = 'crime-violent') {
  const { runs, ...meta } = draw(gather(rows), city, '2025-12-22', '2026-12-21')[map], a = new Areas(map, '', async () => ({ meta, runs: new Uint8Array(Buffer.from(runs, 'base64')) }), 1); await a.load(); return a.at(x, z)?.[0] ?? null;
}
describe('the KCPD count maps', () => {
  it('never let a square with one to four reports be told from a square with none: it could be one household', async () => {
    const none = JSON.stringify(draw(gather([]), city, 'a', 'b')); for (let k = 1; k < FLOOR; k++) expect(JSON.stringify(draw(gather(many(k, () => row('Simple Assault'))), city, 'a', 'b')), String(k)).toBe(none);
    expect(await says(many(FLOOR, () => row('Simple Assault')))).toBe('5 to 9 reports');
  });
  it('leave out a whole report when any one of its rows is a domestic, sexual or family matter', async () => {
    const base = many(9, () => row('Robbery')); expect(await says([...base, row('Robbery')])).toBe('10 to 24 reports');
    for (const bad of [{ dvflag: true }, { description: 'Forcible Rape' }, { description: 'Forcible Fondling' }, { description: 'Family Offenses, Nonviolent' }, { description: 'Kidnapping / Abduction' }]) {
      const r = row('Simple Assault'); expect(await says([...base, r, { ...r, ...bad }]), JSON.stringify(bad)).toBe('5 to 9 reports'); expect(await says([...base, { ...r, ...bad }, r])).toBe('5 to 9 reports');
    }
  });
  it('count a report once, though it has a row for each person and offence', async () => { const r = row('Aggravated Assault'); expect(await says(many(40, () => r))).toBe(BANDS[0][1]); });
  it('count no warrant, crash or other record without an offence, and keep the two maps apart', async () => {
    expect(await says(many(30, () => row('', 100, 100, { description: undefined })))).toBe(BANDS[0][1]); const theft = many(30, () => row('Shoplifting')); expect(await says(theft)).toBe(BANDS[0][1]); expect(await says(theft, 100, 100, 'crime-property')).toBe('25 to 49 reports');
  });
  it('say nothing outside the city, even where a report was placed there', async () => { expect(await says(many(30, () => row('Robbery', -100, 100)), -100, 100)).toBeNull(); expect(await says([], 900, 900)).toBe(BANDS[0][1]); });
  it('use a dataset only by its exact name and only while the city marks it public domain', async () => {
    const answer = (name: string, license: string | null) => ({ json: async () => ({ results: [{ resource: { name, id: 'abcd-1234' }, metadata: { license } }] }) }) as any;
    expect(await dataset(answer('KCPD Crime Data 2027', 'Public Domain'), 2027)).toBe('abcd-1234'); expect(await dataset(answer('KCPD Crime Data 2027', null), 2027)).toBeNull(); expect(await dataset(answer('KCPD Crime Data Map 2027', 'Public Domain'), 2027)).toBeNull();
  });
  it('ask the city for no address and nothing about a person', async () => {
    const urls: string[] = []; const ctx: any = { json: async (u: string) => { urls.push(decodeURIComponent(u)); if (u.includes('catalog')) return { results: [{ resource: { name: new URL(u).searchParams.get('names'), id: 'abcd-1234' }, metadata: { license: 'Public Domain' } }] }; if (u.includes('max(')) return [{ m: '2026-12-21T06:21:09.000' }]; return []; }, setMap() {} };
    await expect((adapter as any).poll(ctx)).rejects.toThrow(/only 0 reports/); const asked = urls.filter((u) => u.includes('report,')); expect(asked.length).toBeGreaterThan(0); for (const u of urls) expect(u).not.toMatch(/address|race|sex|age_range|\bage\b|involvement/);
  });
  it('are kept off buildings’ cards and carry the police board’s own caution', () => { const l = CITY.areas!.filter((a) => a.file.startsWith('/api/maps/crime')); expect(l).toHaveLength(2); for (const a of l) { expect(a.ground).toBe(true); expect(a.credit.note).toMatch(/no judgment about how safe/); expect(CITY.layersOffAtStart).toContain(a.id); } expect(CITY.text?.standing).toContain("used at one's own risk"); });
});
