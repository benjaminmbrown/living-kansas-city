import { describe, expect, it } from 'vitest';
import type { Lanes } from '../web/src/engine/roads.ts';
import { clear, crossable, type Line, linesOn } from '../web/src/live/queues.ts';
import { SIGNAL, STOP, type Sign } from '../web/src/live/signs.ts';

const sig = (across: number, own: number, heads = 2) => across | (own << 1) | ((heads - 1) << 6);
describe('giving way after a stop sign', () => {
  // one stands at 0,0 and wants to go north (z falls); the street ahead runs east and west some 12 m on
  const sign: Line = { s: 0, kind: STOP, value: 0, at: { x: 0, z: 0, ux: 0, uz: -1 } }, go = (...o: [number, number, number, number][]) => clear(sign, o.map(([x, z, vx, vz]) => ({ x, z, vx, vz })));
  it('waits for whoever is about to come by, from either side', () => { expect(go([-30, -12, 10, 0])).toBe(false); expect(go([25, -9, -10, 0])).toBe(false); });
  it('goes when they are far off, gone by, standing, driving away, or on another street further on', () => { expect(go([-80, -12, 10, 0])).toBe(true); expect(go([9, -12, 10, 0])).toBe(true); expect(go([-12, -12, 0.2, 0])).toBe(true); expect(go([-20, -12, -10, 0])).toBe(true); expect(go([-20, -60, 10, 0])).toBe(true); expect(go([-20, 15, 10, 0])).toBe(true); });
  it('does not mind those who go the same way or come towards them', () => { expect(go([0, 12, 0, -8], [4, -40, 0, 8])).toBe(true); });
  it('does not wait for oneself, who already looks round the corner', () => { for (const deg of [30, 45, 60, -45]) { const a = (deg * Math.PI) / 180, me = { x: 0.8, z: 2, vx: Math.sin(a) * 8, vz: -Math.cos(a) * 8 }; expect(clear(sign, [me], me)).toBe(true); expect(clear(sign, [me, { x: -30, z: -12, vx: 10, vz: 0 }], me)).toBe(false); } });
});
describe('crossing a street on foot', () => {
  // from the curb at 0,0 north over a street 12 m wide: nine seconds' walk
  const go = (...o: [number, number, number, number][]) => crossable([0, 0], [0, -12], o.map(([x, z, vx, vz]) => ({ x, z, vx, vz })));
  it('waits for a car that would come by just then, in the near lane or the far one', () => { expect(go([-20, -3, 10, 0])).toBe(false); expect(go([65, -9, -10, 0])).toBe(false); });
  it('goes when it will have passed, comes long after, stands, or drives along the way one walks', () => { expect(go([-20, -10, 10, 0])).toBe(true); expect(go([-90, -3, 10, 0])).toBe(true); expect(go([-20, -3, 0.2, 0])).toBe(true); expect(go([5, 40, 0, -9])).toBe(true); expect(go([-20, -30, 10, 0])).toBe(true); expect(go()).toBe(true); });
});
describe('where the line is', () => {
  // an avenue east through 0,0, 15 m wide, and a cross street 10 m wide; both cut in the middle of the crossing or not
  const make = (ways: [number, number, number, number, number][]) => { const at: number[] = [], W: any[] = []; for (const [x0, z0, x1, z1, wide] of ways) { const L = Math.hypot(x1 - x0, z1 - z0), from = at.length / 4; at.push(x0, 0, z0, 0, x1, 0, z1, L); W.push({ from, to: from + 2, mat: 31, wide, info: 4, a: 0, b: L }); } const l = { at: new Float32Array(at), ways: new Int32Array(0) } as Lanes; return { l, W, all: W.map((w) => [l, w]) as [Lanes, any][] }; };
  const pole = (x: number, z: number, head: number): Sign => ({ x, z, head, kind: SIGNAL, guess: false, value: sig(0, 1) }), east = pole(8, 9, Math.PI / 2);
  it('is before the street that is crossed, for those the signal is for only', () => { const { l, W, all } = make([[-300, 0, 300, 0, 60], [0, -300, 0, 300, 40]]); const [q] = linesOn(l, W[0], 1, [east], all, 0, 0); expect(q.s).toBeCloseTo(300 - 5 - 5.4, 1); expect(linesOn(l, W[0], -1, [east], all, 0, 0)).toEqual([]); expect(linesOn(l, W[1], 1, [east], all, 0, 0)).toEqual([]); });
  it('is the same for a road that ends in the crossing and for the one that goes on from it, so that none come out of it while the light is red', () => { const { l, W, all } = make([[-300, 0, 0, 0, 60], [0, 0, 300, 0, 60], [0, -300, 0, 300, 40]]); expect(linesOn(l, W[0], 1, [east], all, 0, 0)[0].s).toBeCloseTo(289.6, 1); expect(linesOn(l, W[1], 1, [east], all, 0, 0)[0].s).toBeCloseTo(-10.4, 1); });
  it('is found on a road drawn the other way', () => { const { l, W, all } = make([[300, 0, -300, 0, 60], [0, -300, 0, 300, 40]]); expect(linesOn(l, W[0], -1, [east], all, 0, 0)[0].s).toBeCloseTo(-300 - 10.4, 1); });
  it('is before both halves of a divided street', () => { const { l, W, all } = make([[-300, 0, 300, 0, 60], [0, -300, 0, 300, 30], [-16, -300, -16, 300, 30]]); expect(linesOn(l, W[0], 1, [pole(6, 9, Math.PI / 2)], all, 0, 0)[0].s).toBeCloseTo(300 - 16 - 3.75 - 5.4, 1); });
});
