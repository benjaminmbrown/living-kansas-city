import { describe, expect, it } from 'vitest';
import { heighten, undeck } from '../web/src/engine/clearing.ts';
import { pieces } from '../web/src/live/bridges.ts';

/** From a terminal at the origin 30 m north, then a bend of 6 m to a door that the cab meets looking east. */
const row = (what: number): [number[], number, number] => [[0, 0, 0, -300, 60, -300], 90, what];
describe('jet bridges', () => {
  it('end with the hood of the cab at the door, looking at the plane', () => {
    const c = pieces(row(2)).find((q) => q.k === 'jbcab')!; expect([c.x + Math.sin(c.head) * 1.75, c.z - Math.cos(c.head) * 1.75].map((v) => +v.toFixed(2))).toEqual([6, -30]);
  });
  it('come down to a small jet lower than to a large one, and never steeper than a walkway may be', () => {
    const at = (w: number) => pieces(row(w)), sill = (w: number) => at(w).find((q) => q.k === 'jbcab')!.y; expect(sill(1)).toBeLessThan(sill(2)); for (const w of [0, 1, 2]) for (const q of at(w)) expect(Math.abs(Math.tan(q.pitch))).toBeLessThanOrEqual(1 / 12 + 1e-9);
  });
  it('leave no gap: the tunnels together are as long as the way, and the posts reach the floor they carry', () => {
    const l = pieces(row(2)), first = l.find((q) => q.k === 'jbtunnel')!, joint = l.find((q) => q.k === 'jbjoint')!, post = l.find((q) => q.k === 'jbpost')!; expect(first.long * Math.cos(first.pitch)).toBeCloseTo(30); expect([joint.x, joint.z]).toEqual([0, -30]); expect(post.high + 0.35).toBeCloseTo(joint.y);
  });
});
describe('leaving a bridge out of a tile', () => {
  /** a deck from (x0, z) to (x1, z), w wide, as two triangles */
  const deck = (x0: number, x1: number, z: number, w: number) => [[x0, z - w / 2], [x1, z - w / 2], [x1, z + w / 2], [x0, z + w / 2]].flatMap(([x, y]) => [x * 16, 0, y * 16, 0]);
  it('takes the deck along the line, and not the road over it nor the one beside it', () => {
    const s = { sp: new Int16Array([...deck(0, 40, 0, 4), ...deck(-30, 60, 0, 14), ...deck(0, 40, 9, 4)]), si: new Uint32Array([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]) }; undeck(s, [[0, 0, 40, 0]]); expect([...s.si]).toEqual([4, 5, 6, 4, 6, 7, 8, 9, 10, 8, 10, 11]);
  });
});
describe('a terminal newer than the survey', () => {
  /** walls 2 m high over ground at 300 m, of a block from (x, 0) to (x + 20, 20) */
  const block = (x: number, high = 2) => [[x, 0], [x + 20, 0], [x + 20, 20], [x, 20]].flatMap(([a, b]) => [a * 16, 298 * 16, b * 16, -32, a * 16, (300 + high) * 16, b * 16, high * 16]);
  const ring = [-1, -1, 21, -1, 21, 21, -1, 21];
  it('gets its roof up to the height given, and the one beside it does not', () => {
    const s = { p: new Int16Array([...block(0), ...block(40)]), a: new Uint8Array(16 * 4), info: new Int16Array([0, -80, 80, 0, 1200, 1208, 0, 160, -80, 240, 0, 1200, 1208, 0]) }; heighten(s, [[ring, 9]]);
    expect([s.p[1] / 16, s.p[5] / 16, s.p[7] / 16, s.p[8 * 4 + 5] / 16]).toEqual([298, 309, 9, 302]); expect([s.info[5] / 4, s.info[12] / 4]).toEqual([309, 302]);
  });
  it('is left alone where it is taller already', () => { const p = new Int16Array(block(0, 14)), was = [...p]; heighten({ p }, [[ring, 9]]); expect([...p]).toEqual(was); });
});
