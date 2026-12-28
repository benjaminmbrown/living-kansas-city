import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { type BarrierIndex, stone } from '../web/src/live/furniture.ts';
import { Kit } from '../web/src/live/pitches.ts';

const put = (r: number[]) => { const kit = new Kit(); stone(kit, r, () => 240); return kit; };
describe('headstones', () => {
  it('stand where they were measured and as high, whatever their look', () => {
    for (let i = 0; i < 40; i++) for (const [k, h] of [[0, 8], [1, 18], [2, 3]]) { const q = put([k, h, 1000 + i, 2000, 90]).pos, ys = q.filter((_, j) => j % 3 === 1); expect(q.every(Number.isFinite)).toBe(true); for (let j = 0; j < q.length; j += 3) expect(Math.hypot(q[j] - 100 - i / 10, q[j + 2] - 200)).toBeLessThan(0.9); expect(Math.max(...ys)).toBeGreaterThan(240 + h * 0.075); expect(Math.max(...ys)).toBeLessThan(240.01 + h / 10); expect(Math.min(...ys)).toBeLessThan(240); }
  });
  it('stand side by side in their row, and face across it', () => { const wide = (turn: number, j: number) => { const v = put([0, 8, 1002, 2000, turn]).pos.filter((_, i) => i % 3 === j); return Math.max(...v) - Math.min(...v); }; expect(wide(90, 2)).toBeGreaterThan(wide(90, 0) * 1.3); expect(wide(0, 0)).toBeGreaterThan(wide(0, 2) * 1.3); });
  it('cost little, as there are thousands in view', () => { for (let i = 0; i < 40; i++) expect(put([0, 8, 1000 + i, 2000, 0]).pos.length / 3).toBeLessThan(100); });
  it('lie in the square whose file holds them', () => {
    const dir = new URL(`../cities/${CITY.id}/static/graves/`, import.meta.url); if (!CITY.graves || !existsSync(dir)) return; const f = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8')) as BarrierIndex; expect(f.cells.length).toBeGreaterThan(10); expect(f.asOf > '2020').toBe(true);
    for (const c of f.cells) for (const r of JSON.parse(readFileSync(new URL(`${c}.json`, dir), 'utf8')) as number[][]) { expect(r.length).toBe(5); if (`${Math.floor(r[2] / 10 / f.cell)}_${Math.floor(r[3] / 10 / f.cell)}` !== c || r[0] > 2 || r[1] > 20) expect.fail(`${c} ${r}`); }
  });
});
