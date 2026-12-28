import { describe, expect, it } from 'vitest';
import { lowest } from '../web/src/engine/camera.ts';
import { beanFar, beanShape, cornFar, cornShape, standsTo } from '../web/src/engine/plants.ts';

describe('a view from low down', () => {
  it('may be almost level from near by, and not from where it would look past the edge of the city', () => {
    expect(lowest(25)).toBeLessThanOrEqual(2); expect(lowest(12000)).toBe(12); expect(lowest(130000)).toBe(12);
    for (let d = 100; d < 20000; d += 100) expect(lowest(d + 100)).toBeGreaterThanOrEqual(lowest(d));
  });
  it('has plants to the end of a field on a good machine, and few of them on a slow one', () => { expect(standsTo(1)).toBeGreaterThan(300); expect(standsTo(0.72)).toBeLessThan(standsTo(1)); expect(standsTo(0.5)).toBeLessThan(60); });
  it('draws the far plants with a small part of the triangles, as tall as the near ones', () => {
    for (const [far, near] of [[cornFar(), cornShape(false)], [beanFar(), beanShape(false)]]) { expect(far.getIndex()!.count).toBeLessThan(near.getIndex()!.count / 2); far.computeBoundingBox(); near.computeBoundingBox(); expect(Math.abs(far.boundingBox!.max.y - near.boundingBox!.max.y)).toBeLessThan(0.15); }
  });
});
