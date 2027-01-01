import { describe, expect, it } from 'vitest';
import { shades, shadesOf } from '../web/src/engine/shades.ts';
import { LAMPS } from '../web/src/engine/lamps.ts';

const street = LAMPS.findIndex((l) => l.id === 'street-3000'), L = LAMPS[street], lamp = { x: 100, z: 50, kind: street };
describe('the shade of trees under lamps', () => {
  it('points away from the lamp and never reaches past its light', () => {
    for (const [dx, dz] of [[6, 0], [-6, 0], [0, 7], [-4, -4]]) {
      const s = shades([lamp], [100 + dx, 50 + dz, 12, 3]), [x, z, ax, az] = s.from; expect([x, z]).toEqual([100 + dx, 50 + dz]);
      expect(ax * dx + az * dz).toBeGreaterThan(0); expect(Math.abs(ax * dz - az * dx)).toBeLessThan(1e-3); expect(Math.hypot(x + ax - 100, z + az - 50)).toBeCloseTo(L.reach, 3);
    }
  });
  it('is the same from the trees as a tile holds them, with a crown that was measured or a third of the height', () => {
    const inst = Int16Array.from([105 * 16, 900, 50 * 16, 60, 97 * 16, 900, 44 * 16, 120]), s = shadesOf({ lamps: [lamp], inst, crown: Uint8Array.from([25, 0]), unit: 1 / 16 }), want = shades([lamp], [105, 50, 6, 2.5, 97, 44, 12, 4.2]);
    expect(s.from.length).toBe(8); s.from.forEach((v, i) => expect(v).toBeCloseTo(want.from[i], 3)); s.wide.forEach((v, i) => expect(v).toBeCloseTo(want.wide[i], 3));
  });
  it('is short for a bush, as the lamp stands above it', () => {
    const [, , ax] = shades([lamp], [105, 50, L.height / 4, 1]).from; expect(ax).toBeCloseTo((5 * L.height) / (L.height * 0.75) - 5, 3);
  });
  it('is not there for a tree out of the light, one right at the post, or without lamps', () => {
    expect(shades([lamp], [100 + L.reach + 1, 50, 12, 3]).from.length).toBe(0); expect(shades([lamp], [100.2, 50, 12, 3]).from.length).toBe(0); expect(shades([], [100, 50, 12, 3]).from.length).toBe(0);
  });
  it('finds a lamp across the squares it sorts them by, also below zero, and keeps to the two nearest', () => {
    const at = (x: number, z: number) => ({ x, z, kind: street }); expect(shades([at(-41, -1)], [-38, 1, 12, 3]).from.length).toBe(4);
    const s = shades([at(0, 9), at(0, 3), at(0, -4)], [0, 0, 12, 3]); expect(s.from.length).toBe(8); expect(s.from[3]).toBeLessThan(0); expect(s.from[7]).toBeGreaterThan(0);
  });
});
