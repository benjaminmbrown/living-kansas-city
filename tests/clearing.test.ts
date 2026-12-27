import { describe, expect, it } from 'vitest';
import { clearing } from '../web/src/engine/clearing.ts';

/** A water tower that was also mapped as a building must not have a block of windows between its legs, nor trees that a survey took its tank for; but the house beside it stays. */
describe('making room for something drawn better', () => {
  const box = (x: number, z: number, w: number) => [[x - w, z - w], [x + w, z - w], [x + w, z + w]].flatMap(([a, b]) => [a * 16, 0, b * 16, 0]);
  it('takes out the building and the trees inside a circle, and nothing beside or across its edge', () => {
    const s = { p: new Int16Array([...box(100, 50, 5), ...box(125, 50, 5), ...box(108, 50, 12)]), i: new Uint32Array([0, 1, 2, 3, 4, 5, 6, 7, 8]), t: new Int16Array([100 * 16, 0, 50 * 16, 9, 125 * 16, 0, 50 * 16, 7]), c: new Uint8Array([1, 2]), info: new Int16Array([95 * 4, -55 * 4, 105 * 4, -45 * 4, 0, 160, 0, 120 * 4, -55 * 4, 130 * 4, -45 * 4, 0, 20, 1]) };
    const u = { ...s, p: s.p.slice(), i: s.i.slice(), t: s.t.slice(), c: s.c.slice(), info: s.info.slice() }; clearing(u, [[100, 50, 9, 1]]); expect([...u.i]).toEqual([...s.i]); expect([...u.info]).toEqual([...s.info]); expect([...u.t]).toEqual([125 * 16, 0, 50 * 16, 7]); // for trees only: a coaster that runs past a house must not cut holes in its walls
    clearing(s, [[100, 50, 9]]); expect([...s.i]).toEqual([3, 4, 5, 6, 7, 8]); expect([...s.t]).toEqual([125 * 16, 0, 50 * 16, 7]); expect([...s.c]).toEqual([2]); expect(s.info[5]).toBeLessThan(-4000); expect(s.info[12]).toBe(20);
  });
});
