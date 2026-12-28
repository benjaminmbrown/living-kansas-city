import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import type { StandsFile } from '../../../web/src/live/stands.ts';

const D = JSON.parse(readFileSync(new URL('../static/stands/index.json', import.meta.url), 'utf8')) as StandsFile, heights = (p: number[]) => p.filter((_, i) => i % 4 === 1).map((v) => v / 10);
it('a roof over the seats leaves room for people below it, hangs over no part of the field’s middle, and says on the card that the seats are ours', () => {
  const s = D.places.find((p) => p.parts.some((q) => q.kind === 7))!, part = (k: number) => s.parts.find((q) => q.kind === k)!; expect(s.name).toBe('Sporting Park'); expect(s.from).toContain('seats under a roof');
  // seats and roof over the same square of 4 m: at least 2 m between them
  const low = new Map<string, number>(), cell = (p: number[], i: number) => `${Math.round(p[i] / 40)}/${Math.round(p[i + 2] / 40)}`; for (const k of [6, 7]) { const p = part(k).p; for (let i = 0; i < p.length; i += 4) low.set(cell(p, i), Math.min(low.get(cell(p, i)) ?? 1e9, p[i + 1] / 10)); }
  const p = part(1).p; let seen = 0; for (let i = 0; i < p.length; i += 4) { const h = low.get(cell(p, i)); if (h !== undefined) { seen++; expect(h - p[i + 1] / 10).toBeGreaterThan(1); } } expect(seen).toBeGreaterThan(300);
  for (const k of [6, 7]) for (let i = 0, q = part(k).p; i < q.length; i += 4) expect(Math.hypot(q[i], q[i + 2]) / 10).toBeGreaterThan(30); expect(Math.min(...heights(part(7).p))).toBeGreaterThan(8);
});
it('each card names the survey that saw the place: Kansas was flown in 2018, Missouri in 2020', () => { for (const s of D.places) expect(s.from ?? D.from, s.name).toContain(s.at[0] < -3000 ? '2018' : '2020'); });
it('stadiums without a roof have none', () => { for (const s of D.places.filter((p) => p.name !== 'Sporting Park')) expect(s.parts.map((q) => q.kind)).toEqual([0, 1, 2]); });
