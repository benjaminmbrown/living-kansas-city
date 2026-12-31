import { describe, expect, it } from 'vitest';
import { sheet, strip } from '../web/src/live/ways.ts';

/** The builder was rewritten to be faster; the ribbon has to be the very same one, or lines gain gaps and turned-over pieces. */
describe('a ribbon along a line', () => {
  const plain = (q: number[][], c: number[], w: number) => { const P: number[] = [], C: number[] = [], O: number[] = []; const n = q.map((_, i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1; return [-(b[2] - a[2]) / L, (b[0] - a[0]) / L]; });
    for (let i = 0; i + 1 < q.length; i++) for (const [k, s] of [[i, 1], [i, -1], [i + 1, 1], [i, -1], [i + 1, -1], [i + 1, 1]]) { P.push(...q[k]); O.push(n[k][0] * s, n[k][1] * s, w); C.push(...c); } return [P, C, O]; };
  const near = (a: number[], b: number[]) => { expect(a.length).toBe(b.length); a.forEach((v, i) => expect(v).toBeCloseTo(b[i], 9)); };
  it.each([[[[0, 1, 0], [10, 2, 0], [10, 3, 8], [4, 1, 9]]], [[[5, 0, 5], [5, 0, 5], [6, 0, 7]]], [[[1, 1, 1]]], [[]]])('is as it was before: %j', (q) => { const P: number[] = [], C: number[] = [], O: number[] = []; strip(q as any, [0.1, 0.2, 0.3, 0.4], -3, P, C, O); const [p, c, o] = plain(q, [0.1, 0.2, 0.3, 0.4], -3); near(P, p); near(C, c); near(O, o); });
});
describe('very many lines at once', () => {
  const lines = Array.from({ length: 900 }, (_, i) => ({ q: Array.from({ length: i % 23 }, (_, k): [number, number, number] => [i * 7 + k * 5, (i + k) % 9, Math.sin(i + k) * 40]), c: { r: (i % 5) / 5, g: 0.031, b: 1 } }));
  it('are the very same ribbons, piece for piece, as each by itself', () => {
    const P: number[] = [], C: number[] = [], O: number[] = []; for (const { q, c } of lines) strip(q, [c.r, c.g, c.b, 0.75], 3, P, C, O); let stops = 0, g; for (const it = sheet(lines, 0.75, 3); ; stops++) { const r = it.next(); if (r.done) { g = r.value; break; } }
    const I = g.index!.array, all = (name: string, n: number) => { const a = g.attributes[name], out: number[] = []; for (const v of I) for (let k = 0; k < n; k++) out.push(a.getComponent(v, k)); return out; }, off = (a: number[], b: number[]) => { expect(a.length).toBe(b.length); let d = 0; a.forEach((v, i) => (d = Math.max(d, Math.abs(v - b[i])))); return d; };
    expect(P.length).toBeGreaterThan(1e5); expect(off(all('position', 3), P)).toBeLessThan(1e-3); expect(off(all('off', 3), O)).toBeLessThan(1e-6); expect(off(all('col', 4), C)).toBeLessThan(1e-4); expect(stops).toBeGreaterThan(1);
    g.boundingSphere!.radius += 0.01; for (let k = 0; k < P.length; k += 3) { const s = g.boundingSphere!, d = Math.hypot(P[k] - s.center.x, P[k + 1] - s.center.y, P[k + 2] - s.center.z); if (d > s.radius) throw new Error('outside'); }
  });
  it('none at all draw nothing', () => { const r = sheet([], 1, 3).next(); expect(r.done && r.value.index!.count).toBe(0); });
});
