import { describe, expect, it } from 'vitest';
import { BED, RAIL, RAILS, TIES, TRAM, YARD, beside, runsOf, split, tracks } from '../web/src/engine/tracks.ts';

/** a tile's ground of strips running east, each at its own z, as the bake lays them */
function ground(strips: { mat: number; z: number; info?: number; wide?: number; from?: number }[]) {
  const p: number[] = [], a: number[] = [], i: number[] = [];
  for (const { mat, z, info = 0, wide = 3, from = 0 } of strips) { const f = p.length / 4; for (const x of [from, from + 24, from + 48]) for (const [s, c] of [[1, 0], [-1, 255]]) { p.push(x * 16, 160, (z - (s * wide) / 2) * 16, (x - from) * 4); a.push(mat, c, wide * 4, info); } for (const k of [0, 2]) i.push(f + k + 1, f + k + 3, f + k, f + k, f + k + 3, f + k + 2); }
  return { p: Int16Array.from(p), a: Uint8Array.from(a), i: Uint16Array.from(i) };
}
const kinds = (a: Uint8Array, i: ArrayLike<number>) => { const out: string[] = []; for (let k = 0; k < i.length; k += 3) { const v = i[k] * 4, s = `${a[v]}/${a[v] === RAIL ? a[v + 3] & 48 : 0}`; if (out.at(-1) !== s) out.push(s); } return out; };

describe('train tracks', () => {
  it('lie under the road that crosses, with their rails over it', () => {
    const g = ground([{ mat: 3, z: 0, wide: 40 }, { mat: 30, z: 5, wide: 8 }, { mat: RAIL, z: 0 }]), t = tracks(g.p, g.a, g.i)!;
    expect(kinds(t.a, t.i)).toEqual(['3/0', `35/${BED}`, `35/${TIES}`, '30/0']); // the baked strip, which lay over the road, is gone
    expect(new Set(t.ra.filter((_, k) => k % 4 === 3).map((v) => v & 48))).toEqual(new Set([RAILS]));
  });
  it('have a bed wider than the ties, on the same middle', () => {
    const g = ground([{ mat: RAIL, z: 10 }]), t = tracks(g.p, g.a, g.i)!, z = (lay: number) => { const l: number[] = []; for (let v = 0; v < t.a.length / 4; v++) if (t.a[v * 4] === RAIL && (t.a[v * 4 + 3] & 48) === lay) l.push(t.p[v * 4 + 2] / 16); return [Math.min(...l), Math.max(...l)]; };
    const [a, b] = z(BED), [c, d] = z(TIES); expect(b - a).toBeCloseTo(5.2, 0); expect(d - c).toBeCloseTo(3, 1); expect((a + b) / 2).toBeCloseTo(10, 1);
  });
  it('keep every triangle facing up, or they would not be drawn', () => {
    const g = ground([{ mat: RAIL, z: 0 }]), t = tracks(g.p, g.a, g.i)!, up = (p: ArrayLike<number>, i: ArrayLike<number>) => { for (let k = 0; k < i.length; k += 3) { const [u, v, w] = [i[k] * 4, i[k + 1] * 4, i[k + 2] * 4]; expect(Math.sign((p[v] - p[u]) * (p[w + 2] - p[u + 2]) - (p[v + 2] - p[u + 2]) * (p[w] - p[u]))).toBe(s0); } };
    const q = g.i, s0 = Math.sign((g.p[q[1] * 4] - g.p[q[0] * 4]) * (g.p[q[2] * 4 + 2] - g.p[q[0] * 4 + 2]) - (g.p[q[1] * 4 + 2] - g.p[q[0] * 4 + 2]) * (g.p[q[2] * 4] - g.p[q[0] * 4])); up(t.p, t.i); up(t.rp, t.ri);
  });
  it('of a streetcar are rails in the street and nothing else', () => {
    const g = ground([{ mat: 30, z: 0, wide: 8 }, { mat: RAIL, z: 0, info: TRAM }]), t = tracks(g.p, g.a, g.i)!;
    expect(kinds(t.a, t.i)).toEqual(['30/0']); expect(t.ra[3]).toBe(RAILS | TRAM);
  });
  it('are a yard where four run side by side, and a line where one has a siding', () => {
    const yard = ground([0, 5, 10, 15].map((z) => ({ mat: RAIL, z }))), t = tracks(yard.p, yard.a, yard.i)!; expect(t.ra[3] & YARD).toBe(YARD);
    const two = ground([0, 5].map((z) => ({ mat: RAIL, z }))), u = tracks(two.p, two.a, two.i)!; expect(u.ra[3] & YARD).toBe(0); expect(beside(two.p, split(runsOf(two.a), two.i))).toEqual([1, 1]);
  });
  it('are not joined where one strip ends and the next begins', () => {
    const g = ground([{ mat: RAIL, z: 0 }, { mat: RAIL, z: 200, from: 300 }]), l = split(runsOf(g.a), g.i); expect(l.map((r) => [r.from, r.to])).toEqual([[0, 6], [6, 12]]);
  });
  it('leave a tile without tracks as it is', () => { const g = ground([{ mat: 30, z: 0 }]); expect(tracks(g.p, g.a, g.i)).toBeNull(); });
});
