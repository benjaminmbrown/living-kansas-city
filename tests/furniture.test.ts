import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kit } from '../web/src/live/pitches.ts';
import { fence } from '../web/src/live/zoo.ts';
import { KINDS, line, thing } from '../web/src/live/furniture.ts';

const drawn = (r: number[]) => { const k = new Kit(); thing(k, r, () => 240); const of = (n: number) => k.pos.filter((_, i) => i % 3 === n); return { k, x: of(0), y: of(1), z: of(2) }; };
describe('benches, racks and the like', () => {
  it('stands every kind on its own ground, in its place and no larger than such a thing is', () => {
    KINDS.forEach((name, i) => { if (name === 'water slide') return; const { k, x, y, z } = drawn([i, 1000, -500, 35, 1, 60, 30]); expect(k.pos.every(Number.isFinite), name).toBe(true); expect(Math.min(...y), name).toBeGreaterThan(239.5); expect(Math.min(...y), name).toBeLessThan(240.2); expect(Math.max(...y), name).toBeLessThan(name === 'flag' ? 248 : 243); expect(Math.max(...x.map((v) => Math.abs(v - 100))), name).toBeLessThan(4.5); expect(Math.max(...z.map((v) => Math.abs(v + 50))), name).toBeLessThan(4.5); });
  });
  it('has one sit on a bench looking the way it faces, and only a bench with a back has one', () => {
    const { y, z } = drawn([0, 0, 0, 0, 0]), back = z.filter((_, i) => y[i] > 240.7); expect(back.length).toBeGreaterThan(0); expect(Math.max(...back)).toBeLessThan(0); expect(Math.max(...drawn([0, 0, 0, 0, 1]).y)).toBeLessThan(240.5);
  });
  it('raises the rows of bleachers away from the field', () => { const { y, z } = drawn([11, 0, 0, 0, 0, 100, 40]), mean = (f: (v: number) => boolean) => { const l = y.filter((_, i) => f(z[i])); return l.reduce((a, b) => a + b, 0) / l.length; }; expect(mean((v) => v < -1)).toBeGreaterThan(mean((v) => v > 1) + 0.5); });
  it('runs a water slide from its top down to the pool, with a tower only where it has none to start from', () => {
    const row = (own: number) => [15, 0, 0, 0, own, 0, 0, 60, 60, 0, 30, 120, 0, 5], a = drawn(row(1)), b = drawn(row(0)), top = (d: typeof a, f: (v: number) => boolean) => Math.max(...d.y.filter((_, i) => f(d.x[i])));
    expect(top(b, (v) => v < 1)).toBeCloseTo(246.5, 1); expect(top(b, (v) => v > 11)).toBeLessThan(241.2); expect(top(a, (v) => v < 0)).toBeGreaterThan(247); expect(a.y.length).toBeGreaterThan(b.y.length); expect(Math.min(...a.x)).toBeGreaterThan(-3.5); expect(Math.min(...b.x)).toBeGreaterThan(-0.3);
  });
  it('knows the kinds in the order the bake numbers them', () => { const s = readFileSync(new URL('../tools/bake/furniture.py', import.meta.url), 'utf8').match(/^(BENCH.*) = range\((\d+)\)/m)!; expect(s[1].split(', ')).toHaveLength(KINDS.length); expect(+s[2]).toBe(KINDS.length); });
});
describe('fences and walls outside the parks', () => {
  it('reads a line as steps from its first point', () => { expect(line([0, 18, 100, -200, 20, 0, 0, -55])).toEqual([[10, -20], [12, -20], [12, -25.5]]); });
  it('draws each kind on the ground along its line, as high as it is said to be', () => { for (const kind of [0, 1, 3, 4, 7, 8, 9, 10, 11]) { const k = new Kit(); fence(k, kind, [[0, 0], [30, 0]], () => 240, 1.5); const y = k.pos.filter((_, i) => i % 3 === 1), x = k.pos.filter((_, i) => i % 3 === 0); expect(k.pos.every(Number.isFinite), String(kind)).toBe(true); expect(Math.min(...y), String(kind)).toBeLessThan(240.2); expect(Math.max(...y), String(kind)).toBeGreaterThan(241.4); expect(Math.max(...y), String(kind)).toBeLessThan(241.7); expect(Math.min(...x)).toBeLessThan(0.1); expect(Math.max(...x)).toBeGreaterThan(29.9); } });
  it('stands a cliff between the high and the low ground, whichever way it was drawn, and none on a gentle slope', () => {
    const up = (x: number, z: number) => 200 + 6 / (1 + Math.exp(-z)), L: [number, number][] = [[0, 0], [30, 0]], b = (l: [number, number][], u = up) => { const k = new Kit(); fence(k, 12, l, u); return k.pos; };
    for (const l of [L, [...L].reverse()]) { const p = b(l), y = p.filter((_, i) => i % 3 === 1); expect(Math.max(...y)).toBeLessThan(206.3); expect(Math.max(...y)).toBeGreaterThan(205.8); expect(Math.min(...y)).toBeLessThan(200.1); expect(p.every(Number.isFinite)).toBe(true); for (let i = 0; i < p.length; i += 3) if (p[i + 2] < -1.6) expect(p[i + 1]).toBeLessThan(203.5); }
    expect(b(L, (_x, z) => 200 + z * 0.05)).toHaveLength(0);
  });
  it('lets water fall to the right of a weir, from its sill down to the water, and foam no higher than that', () => {
    const k = new Kit(); fence(k, 15, [[0, 0], [20, 0]], () => 240, 0.8); const wet: number[][] = []; for (let i = 0; i < k.pos.length; i += 3) if (k.col[i] >= 30) wet.push(k.pos.slice(i, i + 3)); expect(wet.length).toBeGreaterThan(50); expect(k.pos.every(Number.isFinite)).toBe(true);
    for (const [x, y, z] of wet) { expect(x).toBeGreaterThanOrEqual(0); expect(x).toBeLessThanOrEqual(20); expect(y).toBeGreaterThan(240); expect(y).toBeLessThanOrEqual(240.81); if (z > 2) expect(y).toBeLessThan(240.3); } expect(Math.max(...wet.map((w) => w[2]))).toBeGreaterThan(3); expect(Math.min(...wet.map((w) => w[2]))).toBeLessThan(-3); // on a creek the water rises to its lip
    const d = new Kit(); fence(d, 15, [[0, 0], [20, 0]], () => 250, 2385006 / 10); const y = d.pos.filter((_, i) => i % 3 === 1); expect(Math.max(...y)).toBeCloseTo(239.1, 1); expect(Math.min(...y)).toBeGreaterThan(238); // where the level of the water is known, the ground counts for nothing
  });
  it('lays the track of a park train on the ground, and level over a dip on a trestle', () => {
    const dip = (_x: number, z: number) => 200 - 4 * Math.exp(-(((z - 10) / 4) ** 2)), tops = (kind: number) => { const k = new Kit(); fence(k, kind, [[0, 0], [0, 20]], dip); expect(k.pos.every(Number.isFinite)).toBe(true); const m = k.pos.flatMap((v, i) => (i % 3 === 1 && Math.abs(k.pos[i + 1] - 10) < 1 ? [v] : [])); return [Math.max(...m), Math.min(...m)]; };
    expect(tops(13)[0]).toBeLessThan(196.6); expect(tops(14)[0]).toBeGreaterThan(200); expect(tops(14)[1]).toBeLessThan(196.3);
  });
  it('has the numbers that the bake gives the kinds', () => { const s = readFileSync(new URL('../tools/bake/barriers.py', import.meta.url), 'utf8'); expect(s).toMatch(/^LINK, RAILS, WALL, STONE, HEDGE, BLOCK, STEEL, BOARDS, RAILING, CLIFF, TRACK, TRESTLE, FALL = 0, 1, 3, 4, 7, 8, 9, 10, 11, 12, 13, 14, 15/m); });
});
