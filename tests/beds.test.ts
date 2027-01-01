import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { bed, type BarrierIndex, line, some } from '../web/src/live/furniture.ts';
import { Kit } from '../web/src/live/pitches.ts';

const P: [number, number][] = [[0, 0], [8, 0], [8, 5], [0, 5]], plant = (k: number, p = P) => { const kit = new Kit(); bed(kit, k, p, () => 240); const reds = kit.col.filter((_, i) => i % 3 === 0); return { kit, leaves: reds.filter((r) => r > 9 && r < 15).length, blossoms: reds.filter((r) => r > 15).length }; };
describe('flowerbeds', () => {
  it('grow within their outline and no higher than such plants are', () => { for (const k of [0, 1, 2]) { const q = plant(k).kit.pos; expect(q.every(Number.isFinite)).toBe(true); for (let i = 0; i < q.length; i += 3) { expect(q[i]).toBeGreaterThan(-0.6); expect(q[i]).toBeLessThan(8.6); expect(q[i + 2]).toBeGreaterThan(-0.6); expect(q[i + 2]).toBeLessThan(5.6); expect(q[i + 1]).toBeGreaterThan(239.99); expect(q[i + 1]).toBeLessThan(241.3); } } });
  it('have leaves and blossoms marked for the season, and a plot of vegetables no blossoms', () => { expect(plant(0).blossoms).toBeGreaterThan(20); expect(plant(1).leaves).toBeGreaterThan(20); expect(plant(2).leaves).toBeGreaterThan(20); expect(plant(2).blossoms).toBe(0); });
  it('are planted over several pictures, and come out as if planted at once', () => {
    const rows = Array.from({ length: 40 }, (_, i) => i), at = (i: number) => P.map(([x, z]): [number, number] => [x + i * 12, z]), once = new Kit(), steps = new Kit(), w = { at: 0 }; for (const i of rows) bed(once, i % 3, at(i), () => 240);
    let t = 0, pictures = 1; while (!some(w, rows.map((i) => [i]), ([i]) => { bed(steps, i % 3, at(i), () => 240); t++; }, 3, () => t)) pictures++; expect(pictures).toBe(11); /* four at a time, and one more to finish */  expect(steps.pos).toEqual(once.pos); expect(steps.col).toEqual(once.col); expect(steps.idx).toEqual(once.idx);
  });
  it('look the same every time they come into view', () => { expect(plant(0).kit.pos).toEqual(plant(0).kit.pos); });
  it('leave the inner corner of a bent bed free', () => { const { kit } = plant(0, [[0, 0], [9, 0], [9, 2], [2, 2], [2, 9], [0, 9]]); for (let i = 0; i < kit.pos.length; i += 3) expect(kit.pos[i] > 2.7 && kit.pos[i + 2] > 2.7).toBe(false); });
  it('lie in the square whose file holds them', () => {
    const dir = new URL(`../cities/${CITY.id}/static/beds/`, import.meta.url); if (!CITY.beds || !existsSync(dir)) return; const f = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8')) as BarrierIndex; expect(f.cells.length).toBeGreaterThan(10);
    for (const c of f.cells.slice(0, 12)) for (const r of JSON.parse(readFileSync(new URL(`${c}.json`, dir), 'utf8')) as number[][]) { expect([0, 1, 2]).toContain(r[0]); expect(`${Math.floor(r[2] / 10 / f.cell)}_${Math.floor(r[3] / 10 / f.cell)}`).toBe(c); expect(line(r).length).toBeGreaterThan(2); }
  });
});
