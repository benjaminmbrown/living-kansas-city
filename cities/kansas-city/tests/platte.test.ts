import { readdirSync, readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { read, within } from '../../../web/src/live/districts.ts';
import { toX, toZ } from '../../../shared/geo.ts';

const dir = new URL('../static/records/', import.meta.url), get = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const files = readdirSync(dir).filter((f) => f !== 'meta.json'), all = files.map(get), meta = get('meta.json'), recs = all.flatMap((t) => t.p);
const districts = read(JSON.parse(readFileSync(new URL('../static/tax/districts.json', import.meta.url), 'utf8')));

describe('Platte County property records', () => {
  it('hold only what we said we would show: never an owner, a mailing address or a legal description', () => {
    expect([...new Set(recs.flatMap((r) => Object.keys(r)))].sort()).toEqual(['a', 'est', 'lots', 'mv', 'td', 'u', 'v']);
    expect([...new Set(recs.map((r) => r.u).filter(Boolean))].sort()).toEqual(['Commercial', 'Exempt', 'Farm home', 'Farmland', 'Industrial', 'Multi-family residential', 'Residential']);
  });
  it('call the right number assessed: 19% of the appraised value for homes in Missouri, 32% for businesses', () => {
    for (const [use, share, most] of [['Residential', 0.19, 0.95], ['Commercial', 0.32, 0.9]] as const) { const l = recs.filter((r) => r.u === use && r.v && !r.lots), ok = l.filter((r) => Math.abs(r.v[0] / r.mv - share) < 0.006); expect(ok.length / l.length, use).toBeGreaterThan(most); }
    expect(recs.some((r) => r.v && r.v[0] === 0)).toBe(false);
  });
  it('estimate the tax of homes and farms only, from the rates of the district they are in: a business pays a further tax we have no rate for', () => {
    // Kansas City with Park Hill schools and county roads (district 9), added up by hand from the State Auditor's 2024 report:
    // schools 4.8354 + 0.5601, city 0.5469 + 0.3799 + 0.1672 + 0.0151 + 0.42, roads 0.331, county 0.01 + 0.1175 + 0.0902 + 0.0452, health 0.0722, library 0.3152, college 0.1806, state 0.03
    const nine = recs.filter((r) => r.td === '9' && r.est); expect(nine.length).toBeGreaterThan(1000); for (const r of nine) expect(Math.abs(r.est - r.v[0] * 0.081165)).toBeLessThanOrEqual(5.01);
    for (const r of recs) { if (r.est) expect(r.v && r.td).toBeTruthy(); if (['Commercial', 'Industrial', 'Exempt'].includes(r.u)) expect(r.est).toBeUndefined(); }
    expect(districts.find((d) => d.id === '9')!.rows.find((r) => r[0] === 'Tax rate (2024)')![1]).toBe('$8.12 for each $100 of assessed value'); expect(districts.every((d) => d.rows.some((r) => r[0] === 'Tax rate (2024)'))).toBe(true);
  });
  it('were matched to the tiles this city is pinned to; other tiles number their buildings differently', () => {
    expect(readFileSync(new URL('../tiles.env', import.meta.url), 'utf8')).toContain(`-${meta.tiles}.tar`);
    for (const t of all) for (const i of t.b) expect(i < t.p.length).toBe(true);
  });
  it('name districts that can be opened, and every place asked is in one district only', () => {
    const ids = new Set(districts.map((d) => d.id)); for (const r of recs) if (r.td) expect(ids.has(r.td), r.td).toBe(true);
    const at = (la: number, lo: number) => districts.filter((d) => within(d, toX(lo), toZ(la))); expect(at(39.195, -94.682).map((d) => d.sub)).toEqual(['Parkville']); expect(at(39.3, -94.71).map((d) => d.sub)).toEqual(['Kansas City']); expect(at(39.0, -94.6)).toEqual([]);
  });
});
describe('recordOf', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('shows nothing when the tiles are not the ones the records were matched to, rather than a neighbour\'s value', async () => {
    const f = files.find((x) => get(x).b[0] >= 0)!, id = `${f.slice(0, -5)}:0`; vi.stubGlobal('fetch', async (u: string) => ({ ok: true, json: async () => get(u.split('/').pop()!.split('?')[0]) }));
    const { recordOf } = await import('../../../web/src/live/records.ts'); expect((await recordOf(id, meta.tiles))!.rec.mv).toBe(get(f).p[get(f).b[0]].mv); expect(await recordOf(id, 'other')).toBeNull();
  });
  it('estimate what a district raises, never more than if all of it were assessed as business', () => {
    const of = (d: { rows: string[][] }, k: string) => d.rows.find((r) => r[0] === k)?.[1] ?? '', num = (s: string) => { const m = /\$([\d.,]+)( million| billion)?/.exec(s); return m ? Number(m[1].replaceAll(',', '')) * (m[2] === ' billion' ? 1e9 : m[2] ? 1e6 : 1) : 0; };
    const with_ = districts.filter((d) => of(d, 'Raised here (2024)')); expect(with_.length).toBeGreaterThan(25);
    for (const d of with_) { const most = num(of(d, 'Appraised (2024)')) * 0.32 * num(of(d, 'Tax rate (2024)')) / 100, got = num(of(d, 'Raised here (2024)')); expect(got, d.id).toBeGreaterThan(0); expect(got, `${d.id}: all of it assessed as business, at 32%`).toBeLessThan(most * 1.05); expect(of(d, 'Raised here (2024)')).toMatch(/estimated/); }
  });
});
