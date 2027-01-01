import { describe, expect, it } from 'vitest';
import { Kit, packed } from '../web/src/live/pitches.ts';

describe('a kit packed for the graphics card', () => {
  const read = (g: any, n: string, i: number) => { const a = g.getAttribute(n); return [a.getX(i), a.getY(i), a.getZ(i)]; };
  it('keeps place, direction and color, in less room', () => { const k = new Kit(); k.bar([1, 2, 3], [4, 6, 3], 0.1, [0.02, 0.3, 0.97]); const g = packed(k), n = k.pos.length / 3; expect(g.getAttribute('position').count).toBe(n); for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { expect(read(g, 'position', i)[c]).toBeCloseTo(k.pos[i * 3 + c], 4); expect(read(g, 'normal', i)[c]).toBeCloseTo(k.nor[i * 3 + c], 1); expect(read(g, 'tone', i)[c]).toBeCloseTo(k.col[i * 3 + c], 4); } expect(Object.values(g.attributes).reduce((s, a: any) => s + a.array.byteLength, 0) / n).toBe(24); });
  it('leaves colors above 1 alone, which stand for a pattern', () => { const k = new Kit(); k.bar([0, 0, 0], [0, 1, 0], 0.1, [30.4, 0.2, 0.1]); expect(read(packed(k), 'tone', 0)[0]).toBeCloseTo(30.4, 4); });
});
