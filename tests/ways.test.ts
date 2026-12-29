import { describe, expect, it } from 'vitest';
import { insideWay, nearWay, showThrough, through, wayMesh } from '../web/src/live/ways.ts';

const trail: [number, number][] = [[0, 0], [100, 0], [100, 100]], field: [number, number][] = [[0, 0], [50, 0], [50, 40], [0, 40], [0, 0]];
describe('pointing at a line on the map', () => {
  it('counts any part of a trail, not only its bends', () => { expect(nearWay(trail, 50, 4)).toBeCloseTo(4); expect(nearWay(trail, 103, 60)).toBeCloseTo(3); });
  it('measures to the end of a trail and not along where it would run on', () => { expect(nearWay(trail, -30, 0)).toBeCloseTo(30); });
  it('never joins across a part behind the camera', () => { expect(nearWay([[0, 0], null, [100, 0]], 50, 0)).toBe(Infinity); expect(insideWay([[0, 0], null, [50, 40], [0, 0]], 20, 10)).toBe(0); });
  it('finds the inside of a field and its size', () => { expect(insideWay(field, 25, 20)).toBe(2000); expect(insideWay(field, 60, 20)).toBe(0); });
});

describe('lines that show through what stands before them', () => {
  it('do so from above, where a path runs under trees, and never at the height of the street', () => {
    expect(through(300, 0.7)).toBe(1); expect(through(22, 0.87)).toBeGreaterThan(0.9); // above a park, and close over it
    for (const down of [-0.5, 0, 0.05, 0.6]) expect(through(1.7, down), `on a walk, ${down}`).toBe(0); // they would shine through walls and trunks
    expect(through(200, 0.05)).toBe(0); // almost level: a line behind a hill stays behind it
  });
  it('are put behind things and over them again', () => {
    const m = wayMesh(2, false, 1), low = wayMesh(2, true, 1); showThrough(0); expect(m.material.depthTest).toBe(true); showThrough(1); expect(m.material.depthTest).toBe(false); expect(low.material.depthTest).toBe(true);
  });
});
