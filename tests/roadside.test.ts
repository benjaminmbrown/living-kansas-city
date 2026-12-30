import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import type { BarrierIndex } from '../web/src/live/furniture.ts';
import { Kit } from '../web/src/live/pitches.ts';
import { ROADSIDE, camped, roadside } from '../web/src/live/roadside.ts';

const SIZE = [0, 10, 44, 44, 0, 0, 11, 40, 0, 0, 0, 0, 0, 0, 0, 100, 60, 0, 0, 0, 0, 240, 0, 0], put = (k: number, how = 0, turn = 0, size = SIZE[k], n = 0) => { const kit = new Kit(); roadside(kit, [k, how, 1000 + n, 2000, turn, size], () => 240); return kit.pos; };
const span = (p: number[], j: number) => { const v = p.filter((_, i) => i % 3 === j); return [Math.min(...v), Math.max(...v)]; };
describe('things beside the street', () => {
  it('stand on the ground at their place, whatever kind and look', () => { for (let k = 0; k < ROADSIDE.length; k++) for (let n = 0; n < 12; n++) for (const how of k === 0 || k === 1 ? [0, 1, 3, 7] : k === 11 || k === 13 || k === 22 ? [0, 1, 2] : [0, 1]) { const p = put(k, how, 40, SIZE[k], n); expect(p.length, ROADSIDE[k]).toBeGreaterThan(0); expect(p.every(Number.isFinite)).toBe(true); const [lo, hi] = span(p, 1); expect(lo).toBeLessThan(240.001); expect(hi - 240).toBeLessThan(16); for (const j of [0, 2]) for (const v of span(p, j)) expect(Math.abs(v - (j ? 200 : 100 + n / 10))).toBeLessThan(k === 21 ? 13 : 6); } });
  it('has a sign gantry high enough for trucks, with no post in the lanes', () => { const p = put(21, 1 + 32); for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - 100) < 10) expect(p[i + 1] - 240).toBeGreaterThan(4.9); const one = put(21, 1 + 8 + 32); expect(Math.max(...one.filter((_, i) => i % 3 === 0 && one[i + 1] < 242))).toBeLessThan(92); });
  it('has gates that let one through when they are open, and close the way when not', () => { // the way runs along z
    const mid = (how: number) => { const p = put(2, how); let n = 0; for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i] - 100) < 1 && p[i + 1] > 240.3) n++; return n; }; expect(mid(0)).toBe(0); expect(mid(1)).toBeGreaterThan(0);
  });
  it('has barrier arms up, clear of the cars that go through', () => { const p = put(3); for (let i = 0; i < p.length; i += 3) if (p[i] > 98.4) expect(p[i + 1]).toBeGreaterThan(242); });
  it('has the numbers that the bake gives the kinds', () => { expect(readFileSync(new URL('../tools/bake/roadside.py', import.meta.url), 'utf8')).toMatch(/^STOP, BOLLARD, GATE, ARM, BILLBOARD, SIREN, CABINET, CHARGER, BLOCK, BOOKS, REPAIR, FITNESS, CLOCK, STONE, GUN, CABOOSE, OBELISK, PLANTER, BAGS, TAP, WELL, GANTRY, CAMPER, TENT = range\(24\)/m); expect(ROADSIDE.length).toBe(24); });
  it('has campers and tents out in summer, and next to none when the trees are bare', () => { const out = (k: number, warm: boolean) => { let n = 0; for (let i = 0; i < 400; i++) n += +camped([k, 0, i * 137, i * i * 11], warm); return n / 400; }; expect(out(22, true)).toBeGreaterThan(0.35); expect(out(22, true)).toBeLessThan(0.75); expect(out(22, false)).toBeLessThan(0.15); expect(out(23, true)).toBeGreaterThan(0.35); expect(out(23, false)).toBe(0); });
  it('lie in the square whose file holds them', () => {
    const dir = new URL(`../cities/${CITY.id}/static/roadside/`, import.meta.url); if (!CITY.roadside || !existsSync(dir)) return; const f = JSON.parse(readFileSync(new URL('index.json', dir), 'utf8')) as BarrierIndex; expect(f.cells.length).toBeGreaterThan(10); for (const [x, z, r] of f.bare ?? []) { expect(Math.max(Math.abs(x), Math.abs(z))).toBeLessThan(6e4); expect(r).toBeLessThan(10); }
    for (const c of f.cells) for (const r of JSON.parse(readFileSync(new URL(`${c}.json`, dir), 'utf8')) as number[][]) if (r.length !== 6 || r[0] >= ROADSIDE.length || `${Math.floor(r[2] / 10 / f.cell)}_${Math.floor(r[3] / 10 / f.cell)}` !== c) expect.fail(`${c} ${r}`);
  });
});
