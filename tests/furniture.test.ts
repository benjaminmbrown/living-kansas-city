import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Kit } from '../web/src/live/pitches.ts';
import { KINDS, thing } from '../web/src/live/furniture.ts';

const drawn = (r: number[]) => { const k = new Kit(); thing(k, r, () => 240); const of = (n: number) => k.pos.filter((_, i) => i % 3 === n); return { k, x: of(0), y: of(1), z: of(2) }; };
describe('benches, racks and the like', () => {
  it('stands every kind on its own ground, in its place and no larger than such a thing is', () => {
    KINDS.forEach((name, i) => { const { k, x, y, z } = drawn([i, 1000, -500, 35, 1, 60, 30]); expect(k.pos.every(Number.isFinite), name).toBe(true); expect(Math.min(...y), name).toBeGreaterThan(239.5); expect(Math.min(...y), name).toBeLessThan(240.2); expect(Math.max(...y), name).toBeLessThan(name === 'flag' ? 248 : 243); expect(Math.max(...x.map((v) => Math.abs(v - 100))), name).toBeLessThan(4.5); expect(Math.max(...z.map((v) => Math.abs(v + 50))), name).toBeLessThan(4.5); });
  });
  it('has one sit on a bench looking the way it faces, and only a bench with a back has one', () => {
    const { y, z } = drawn([0, 0, 0, 0, 0]), back = z.filter((_, i) => y[i] > 240.7); expect(back.length).toBeGreaterThan(0); expect(Math.max(...back)).toBeLessThan(0); expect(Math.max(...drawn([0, 0, 0, 0, 1]).y)).toBeLessThan(240.5);
  });
  it('raises the rows of bleachers away from the field', () => { const { y, z } = drawn([11, 0, 0, 0, 0, 100, 40]), mean = (f: (v: number) => boolean) => { const l = y.filter((_, i) => f(z[i])); return l.reduce((a, b) => a + b, 0) / l.length; }; expect(mean((v) => v < -1)).toBeGreaterThan(mean((v) => v > 1) + 0.5); });
  it('knows the kinds in the order the bake numbers them', () => { const s = readFileSync(new URL('../tools/bake/furniture.py', import.meta.url), 'utf8').match(/^(BENCH.*) = range\((\d+)\)/m)!; expect(s[1].split(', ')).toHaveLength(KINDS.length); expect(+s[2]).toBe(KINDS.length); });
});
