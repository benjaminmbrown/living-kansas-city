import { describe, expect, it } from 'vitest';
import { FAR, Names, around, label } from '../web/src/live/names.ts';
import { check, CITY } from '../shared/city.ts';

const META = { cell: 8000, cells: ['0_0', '1_0', '-1_-1'] };
const site = (fail = new Set<string>()) => { const asked: string[] = [], got: string[] = []; const n = new Names('/names', (l) => got.push(...l.map((p) => p.n)), async (u) => { asked.push(u); if (fail.has(u)) throw new Error('503'); return u.endsWith('meta.json') ? META : [[u, 0, 0, 400, 0]]; }); return { n, asked, got, fail }; };

describe('subdivision and complex names', () => {
  it('fetches nothing until the view is close enough to show one, so a visitor who never zooms in downloads none', async () => {
    const s = site(); await s.n.update(0, FAR + 0.1, 100, 100, 5000); expect(s.asked).toEqual([]);
    await s.n.update(0, FAR - 0.1, 4000, 4000, 1000); expect(s.asked).toEqual(['/names/meta.json', '/names/0_0.json']);
  });
  it('asks only for cells in view that exist, once each', async () => {
    const s = site(); await s.n.update(0, 1, 7900, 4000, 1000); await s.n.update(1, 1, 7900, 4000, 1000);
    expect(s.asked.sort()).toEqual(['/names/0_0.json', '/names/1_0.json', '/names/meta.json']);
    expect(around(-10, -10, 100, 8000).sort()).toEqual(['-1_-1', '-1_0', '0_-1', '0_0']);
  });
  it('shows what arrived when one cell fails, and asks again for that one after a pause', async () => {
    const s = site(new Set(['/names/1_0.json'])); await s.n.update(0, 1, 7900, 4000, 1000); expect(s.got).toEqual(['/names/0_0.json']);
    s.fail.clear(); await s.n.update(1000, 1, 7900, 4000, 1000); expect(s.got).toHaveLength(1);
    await s.n.update(31000, 1, 7900, 4000, 1000); expect(s.got).toEqual(['/names/0_0.json', '/names/1_0.json']);
  });
  it('ranks them under neighborhoods (34) and landmarks (40 to 54), with complexes only at street level', () => {
    const big = label(['Riss Lake', 0, 0, 2400, 0]), small = label(['Bent Oak Court', 0, 0, 130, 0]), cx = label(['The Wade', 0, 0, 100, 1]);
    expect(big.rank).toBeGreaterThan(54); expect(small.rank).toBeGreaterThan(big.rank); expect(cx.rank).toBeGreaterThan(small.rank);
    expect(big.hi).toBeLessThan(4.2); expect(small.hi).toBeLessThan(big.hi); expect(cx.hi).toBeLessThanOrEqual(1);
  });
  it('takes a folder in city.json, and not an address elsewhere', () => {
    expect(() => check({ ...CITY, labels: { names: '/names' } }, CITY.id)).not.toThrow();
    for (const bad of ['https://example.com/names', '//example.com', 'names', '/../x']) expect(() => check({ ...CITY, labels: { names: bad } }, CITY.id)).toThrow(/labels\.names/);
  });
});
