import { describe, expect, it } from 'vitest';
import { insideWay, nearWay } from '../web/src/live/ways.ts';

const trail: [number, number][] = [[0, 0], [100, 0], [100, 100]], field: [number, number][] = [[0, 0], [50, 0], [50, 40], [0, 40], [0, 0]];
describe('pointing at a line on the map', () => {
  it('counts any part of a trail, not only its bends', () => { expect(nearWay(trail, 50, 4)).toBeCloseTo(4); expect(nearWay(trail, 103, 60)).toBeCloseTo(3); });
  it('measures to the end of a trail and not along where it would run on', () => { expect(nearWay(trail, -30, 0)).toBeCloseTo(30); });
  it('never joins across a part behind the camera', () => { expect(nearWay([[0, 0], null, [100, 0]], 50, 0)).toBe(Infinity); expect(insideWay([[0, 0], null, [50, 40], [0, 0]], 20, 10)).toBe(0); });
  it('finds the inside of a field and its size', () => { expect(insideWay(field, 25, 20)).toBe(2000); expect(insideWay(field, 60, 20)).toBe(0); });
});
