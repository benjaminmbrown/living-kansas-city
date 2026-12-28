import { describe, expect, it } from 'vitest';
import { strip } from '../web/src/live/ways.ts';

/** The builder was rewritten to be faster; the ribbon has to be the very same one, or lines gain gaps and turned-over pieces. */
describe('a ribbon along a line', () => {
  const plain = (q: number[][], c: number[], w: number) => { const P: number[] = [], C: number[] = [], O: number[] = []; const n = q.map((_, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [-(b[2] - a[2]) / L, (b[0] - a[0]) / L]; });
    for (let i = 0; i + 1 < q.length; i++) for (const [k, s] of [[i, 1], [i, -1], [i + 1, 1], [i, -1], [i + 1, -1], [i + 1, 1]]) { P.push(...q[k]); O.push(n[k][0] * s, n[k][1] * s, w); C.push(...c); } return [P, C, O]; };
  const near = (a: number[], b: number[]) => { expect(a.length).toBe(b.length); a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9)); };
  it.each([[[[0, 1, 0], [10, 2, 0], [10, 3, 8], [4, 1, 9]]], [[[5, 0, 5], [5, 0, 5], [6, 0, 7]]], [[[1, 1, 1]]], [[]]])('is as it was before: %j', (q) => { const P: number[] = [], C: number[] = [], O: number[] = []; strip(q as any, [0.1, 0.2, 0.3, 0.4], -3, P, C, O); const [p, c, o] = plain(q, [0.1, 0.2, 0.3, 0.4], -3); near(P, p); near(C, c); near(O, o); });
});
