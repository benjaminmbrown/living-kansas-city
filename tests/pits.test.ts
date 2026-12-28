import { describe, expect, it } from 'vitest';
import { pitsAt } from '../web/src/engine/canopy.ts';

describe('quarries from the air', () => {
  it('finds the place of a square in the picture from where it is, and none where there is no quarry', () => {
    const a = pitsAt({ picture: '', n: 120, pad: 4, wide: 12, at: [[-3, 5], [2, 5], [-3, 1]] }), of = (x: number, z: number) => a.data[Math.floor((z - a.z) / 1000) * a.w + Math.floor((x - a.x) / 1000)];
    expect([a.w, a.h]).toEqual([6, 5]); expect(of(-2500, -5500)).toBe(1); expect(of(2500, -5500)).toBe(2); expect(of(-2500, -1500)).toBe(3); expect(of(-1500, -1500)).toBe(0);
  });
});
