import { describe, expect, it } from 'vitest';
import { roadIds, THROUGH, uncap } from '../web/src/engine/roads.ts';

/** strips laid the way the bake does: all sidewalks first, then the streets, each with its two rounded ends */
function tile(roads: { x: number; z: number; long: number; mat: number; wide: number; walk?: number }[]) {
  const p: number[] = [], a: number[] = [], at: number[][] = [];
  const lay = (x: number, z: number, long: number, mat: number, wide: number) => {
    const from = a.length / 4, h = wide * 2; for (let k = 0; k <= 3; k++) { p.push((x + (long * k) / 3) * 16, 0, z * 16 - h, 0, (x + (long * k) / 3) * 16, 0, z * 16 + h, 0); a.push(mat, 0, wide, 2, mat, 255, wide, 2); }
    for (let e = 0; e < 2; e++) for (const c of [0, 37, 127, 218, 255]) { p.push((x + long * e) * 16, 0, z * 16, 0); a.push(mat, c, wide, 2); } at.push([from, a.length / 4]);
  };
  for (const r of roads) if (r.walk) lay(r.x, r.z, r.long, 27, r.walk); const first = at.length; for (const r of roads) lay(r.x, r.z, r.long, r.mat, r.wide);
  return { ids: roadIds(new Int16Array(p), new Uint8Array(a)), at: at.slice(first), walks: at.slice(0, first) };
}

describe('what the traffic knows of each road', () => {
  it('gives streets that look the same different numbers, or their cars would all come and go together', () => {
    const { ids, at } = tile(Array.from({ length: 24 }, (_, k) => ({ x: -400, z: -460 + k * 40, long: 300, mat: 30, wide: 31, walk: 42 })));
    expect(new Set(at.map(([f]) => ids[f])).size).toBeGreaterThan(18);
  });
  it('gives the whole of a road one number, its rounded ends too, or cars would be cut in two', () => {
    const { ids, at } = tile([{ x: 0, z: 0, long: 200, mat: 30, wide: 31, walk: 42 }, { x: 0, z: 90, long: 200, mat: 31, wide: 60 }]);
    for (const [f, t] of at) expect(new Set(ids.slice(f, t)).size).toBe(1);
  });
  it('tells a through street from a street of homes by its sidewalk, also where the two meet at one corner', () => {
    const { ids, at, walks } = tile([{ x: 0, z: 0, long: 200, mat: 30, wide: 31, walk: 46 }, { x: 0, z: 0, long: 120, mat: 30, wide: 31, walk: 42 }, { x: 0, z: 200, long: 90, mat: 30, wide: 31 }]);
    expect(at.map(([f]) => (ids[f] & THROUGH) > 0)).toEqual([true, false, false]); expect(ids[walks[0][0]]).toBe(0);
  });
});

describe('the round ends of streets', () => {
  // a street from the middle of the tile to its east edge at 500 m: two triangles, then a round end at each
  const at = [[0, -4], [0, 4], [500, -4], [500, 4], [0, 4], [-3, 3], [-4, 0], [-3, -3], [0, -4], [500, -4], [503, -3], [504, 0], [503, 3], [500, 4]];
  const op = Int16Array.from(at.flatMap(([x, z]) => [x * 16, 0, z * 16, 0])), fan = (n: number) => [n, n + 1, n + 2, n, n + 2, n + 3, n, n + 3, n + 4], strip = [1, 3, 0, 0, 3, 2];
  const of = (mat: number) => Uint8Array.from(at.flatMap(() => [mat, 0, 32, 2]));
  it('go where the tile stops, since the street goes on in the next, and stay where the street does', () => { expect([...uncap(op.slice(), of(30), Uint16Array.from([...strip, ...fan(4), ...fan(9)]))]).toEqual([...strip, ...fan(4)]); });
  it('leave a sidewalk ending right on the edge and a street just past it', () => { for (const [mat, end] of [[27, 8000], [30, 8003]]) { const q = op.slice(); for (const v of [2, 3, 9, 10, 11, 12, 13]) q[v * 4] += 1; uncap(q, of(mat), Uint16Array.from([...strip, ...fan(4), ...fan(9)])); expect([q[8], q[12], q[0]]).toEqual([end, end, 0]); } });
  it('are left alone on anything that is not a street or its sidewalk', () => { const oi = Uint16Array.from([...strip, ...fan(4), ...fan(9)]); expect(uncap(op, of(3), oi)).toBe(oi); });
});
