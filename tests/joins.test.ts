import { describe, expect, it } from 'vitest';
import { join, JOIN, joinsOf, linesOf, mouth, outline, squares } from '../web/src/engine/joins.ts';
import { lanesOf, roadIds } from '../web/src/engine/roads.ts';

// roads as the bake lays them: pairs of corners either side of a line, left first; `h` is the height at both ends
type Road = { m?: number; w?: number; info?: number; h?: number; at: number[] };
function ground(roads: Road[]) {
  const p: number[] = [], a: number[] = [], i: number[] = [];
  const lay = (at: number[], m: number, w: number, info: number, h: number) => { const n = at.length / 2, first = a.length / 4; let s = 0; for (let k = 0; k < n; k++) { const q = Math.min(k, n - 2), dx = at[q * 2 + 2] - at[q * 2], dz = at[q * 2 + 3] - at[q * 2 + 1], L = Math.hypot(dx, dz); if (k) s += Math.hypot(at[k * 2] - at[k * 2 - 2], at[k * 2 + 1] - at[k * 2 - 1]); for (const o of [-1, 1]) { p.push(Math.round((at[k * 2] - (dz / L) * o * w / 2) * 16), h * 16, Math.round((at[k * 2 + 1] + (dx / L) * o * w / 2) * 16), Math.round(s * 4)); a.push(m, o < 0 ? 0 : 255, w * 4, info); } if (k) { const v = first + k * 2; i.push(v - 1, v + 1, v - 2, v - 2, v + 1, v); } } p.push(...p.slice(-4)); a.push(m, 128, w * 4, info); }; // the last stands for the rounded end, which keeps one strip from the next
  for (const r of roads) if ((r.m ?? 30) < 32) lay(r.at, 27, (r.w ?? 8) + 3, 0, r.h ?? 10); for (const r of roads) lay(r.at, r.m ?? 30, r.w ?? 8, r.info ?? 2, r.h ?? 10);
  return { p: Int16Array.from(p), a: Uint8Array.from(a), i: Uint16Array.from(i) };
}
const found = (roads: Road[]) => { const g = ground(roads), l = linesOf(g.p, g.a); return { l, j: joinsOf(l) }; };
const EW = { at: [-100, 0, 0, 0, 100, 0] }, NS = { at: [0, -100, 0, 100] };

describe('where streets meet', () => {
  it('is found where they cross and where one ends on another, not where one goes on in the next', () => {
    expect(found([EW, NS]).j.map((j) => j.arms.length)).toEqual([4]); expect(found([EW, { at: [0, 0, 0, 100] }]).j.map((j) => j.arms.length)).toEqual([3]);
    expect(found([{ at: [-100, 0, 0, 0] }, { at: [0, 0, 100, 0] }]).j).toEqual([]); expect(found([EW, { at: [0, 20, 0, 100] }]).j).toEqual([]);
  });
  it('is not a bridge over a road, nor a ramp that runs in at a slant', () => { expect(found([EW, { ...NS, h: 16 }]).j).toEqual([]); expect(found([{ ...EW, m: 32, w: 12 }, { m: 32, w: 5, info: 32 + 16 + 1, at: [-100, 30, 0, 0] }]).j).toEqual([]); });
  it('has rounded corners, and ends where the paint of each road starts again', () => {
    const { l, j } = found([EW, NS]), { ring, cut } = outline(j[0], l, (q) => q.half, 5); for (const c of cut) expect(c).toBeCloseTo(9, 0); // 4 m to the edge of the other and 5 m of curve
    const at = ring.filter(([x, , z]) => x > 0 && z > 0), sharp = Math.min(...at.map(([x, , z]) => Math.hypot(x - 4, z - 4))); expect(sharp).toBeGreaterThan(1.5); expect(sharp).toBeLessThan(2.5); // the corner itself, at 4, 4, is filled in
  });
  it('leaves the middle line of an avenue alone where a small street runs into its side, but not where two avenues cross', () => {
    const big = { ...EW, m: 31, w: 12 }, side = { at: [0, 0, 0, 100] }, t = found([big, side]), only = mouth(t.j[0], t.l); expect(only).not.toBeNull();
    expect(Math.min(...outline(t.j[0], t.l, (q) => q.half, 5, only).ring.map((q) => q[2]))).toBeGreaterThan(4.5); // all of it on the street's side, at the edge line
    const x = found([big, { ...NS, m: 31, w: 12 }]); expect(mouth(x.j[0], x.l)).toBeNull();
  });
  it('is road all over where two divided roads cross, but not in the middle of a roundabout', () => {
    // Ben's screenshot of 12-27: grass was left between the four crossings
    const one = 16 + 2, dual = [{ info: one, at: [-100, -10, 100, -10] }, { info: one, at: [-100, 10, 100, 10] }, { info: one, at: [-10, -100, -10, 100] }, { info: one, at: [10, -100, 10, 100] }], x = found(dual); expect(squares(x.j, x.l)).toHaveLength(1);
    const g = ground(dual), j = join(g.p, g.a, g.i), inside = (px: number, pz: number) => { for (let k = 0; k < j.ji!.length; k += 3) { const t = [0, 1, 2].map((o) => [j.jp![j.ji![k + o] * 4] / 16, j.jp![j.ji![k + o] * 4 + 2] / 16]), s = t.map((q, n) => { const r = t[(n + 1) % 3]; return (r[0] - q[0]) * (pz - q[1]) - (r[1] - q[1]) * (px - q[0]); }); if (s.every((v) => v <= 0)) return true; } return false; };
    expect(inside(0.3, 0.2)).toBe(true); expect(inside(30, 30)).toBe(false); expect(inside(0, 40)).toBe(false); // the middle, a corner lot, the median further out
    const ring = Array.from({ length: 13 }, (_, k) => [15 * Math.cos((k * Math.PI) / 6 + 0.2), 15 * Math.sin((k * Math.PI) / 6 + 0.2)]).flat(), r = found([{ info: one, at: ring }, { at: [-100, 0, -14.8, 0] }, { at: [14.8, 0, 100, 0] }, { at: [0, -100, 0, -14.8] }, { at: [0, 14.8, 0, 100] }]); expect(r.j.length).toBeGreaterThan(3); expect(squares(r.j, r.l)).toEqual([]);
  });
  it('is lit from the roads that have lamps and dark towards those without', () => {
    const g = ground([{ ...EW, m: 31, w: 12, info: 2 + 128 }, { ...NS, info: 2 + 64 }]), j = join(g.p, g.a, g.i), at = (far: (x: number, z: number) => boolean) => { const o: number[] = []; for (let v = 0; v < j.ja!.length; v += 4) if (far(Math.abs(j.jp![v]) / 16, Math.abs(j.jp![v + 2]) / 16)) o.push(j.ja![v + 3]); return o; };
    const e = at((x) => x > 9), n = at((x, z) => z > 11); expect(e.length).toBeGreaterThan(1); expect(n.length).toBeGreaterThan(1); expect(Math.min(...e)).toBeGreaterThan(40); expect(Math.max(...n)).toBeLessThan(20); expect(j.jp![3]).toBe(2 * 4); // the white lamps of the avenue
  });
  it('has a drive widen on both sides where it runs into a street, on the drive\'s side only and under the street', () => {
    for (const z of [60, -60]) { // either side of the street
      const g = ground([{ m: 29, w: 4, info: 1, at: [0, 0, 0, z] }, EW]), j = join(g.p, g.a, g.i), q: number[][] = []; for (let v = g.a.length / 4; v < j.a.length / 4; v++) q.push([j.p[v * 4] / 16, j.p[v * 4 + 2] / 16 * Math.sign(z)]);
      expect(j.n).toBe(0); expect(q.length).toBeGreaterThan(8); expect(Math.max(...q.map((o) => o[0]))).toBeCloseTo(6, 0); expect(Math.min(...q.map((o) => o[0]))).toBeCloseTo(-6, 0); expect(Math.min(...q.map((o) => o[1]))).toBeGreaterThan(2.9); expect(Math.max(...q.map((o) => o[1]))).toBeCloseTo(8, 0);
      const mats = Array.from(j.i, (v) => j.a[v * 4]); expect(mats.lastIndexOf(29)).toBeLessThan(mats.indexOf(30)); expect(mats.lastIndexOf(27)).toBeLessThan(mats.indexOf(29));
    }
  });
  it('is found where a loop ends on its own beginning', () => { expect(found([{ at: [0, -80, 0, 0] }, { at: [0, 0, 30, 0, 30, 30, -30, 30, -30, 0, 0, 0] }]).j.map((j) => j.arms.length)).toEqual([3]); });
  it('is whole at the edge of a tile, where the road goes on in the next', () => { const { l, j } = found([{ at: [480, -300, 480, 300] }, { at: [300, 0, 500, 0] }]); expect(j[0].arms).toHaveLength(4); expect(Math.max(...outline(j[0], l, (q) => q.half, 5).ring.map((q) => q[0]))).toBeCloseTo(489, 0); });
  it('shares the road between two crossings that lie close', () => { const { l, j } = found([EW, NS, { at: [16, -100, 16, 100] }]), r = j.map((q) => outline(q, l, (o) => o.half, 8.5).ring.map((o) => o[0])); expect(j).toHaveLength(2); const [a, b] = j[0].x < j[1].x ? r : [r[1], r[0]]; expect(Math.max(...a)).toBeLessThan(8.3); expect(Math.min(...b)).toBeGreaterThan(7.7); });
  it('changes nothing for whoever reads the roads, and is marked for the shader', () => {
    const g = ground([EW, NS]), j = join(g.p, g.a, g.i), was = lanesOf(g.p, g.a, roadIds(g.p, g.a)), is = lanesOf(j.p, j.a, roadIds(j.p, j.a)); expect(is).toEqual(was); expect([...j.p.subarray(0, g.p.length)]).toEqual([...g.p]);
    expect(j.n).toBe(1); for (let v = 0; v < j.ja!.length; v += 4) expect([j.ja![v], j.ja![v + 2]]).toEqual([30, JOIN]);
    for (let k = 0; k < j.ji!.length; k += 3) { const [A, B, C] = [0, 1, 2].map((o) => j.ji![k + o] * 4), q = j.jp!; expect((q[B] - q[A]) * (q[C + 2] - q[A + 2]) - (q[B + 2] - q[A + 2]) * (q[C] - q[A])).toBeLessThan(0); } // seen from above
    const mats = Array.from(j.i, (v) => j.a[v * 4]); expect(mats.lastIndexOf(27)).toBeLessThan(mats.indexOf(30)); // sidewalks stay under the roads
  });
});
