import { describe, expect, it } from 'vitest';
import { Fans, fanShape, type Fan } from '../web/src/live/cones.ts';
import { toX, toZ } from '../shared/geo.ts';
import { CITY } from '../shared/city.ts';

const [lat, lon] = [CITY.center?.lat ?? 39.1, CITY.center?.lon ?? -94.58].map(Number);
const fan = (o: Partial<Fan> = {}): Fan => ({ lat, lon, heading: 0, len: 60, wide: 60, r: 1, g: 0.5, b: 0.25, ...o });
const flat = () => 10;

describe('camera view fans', () => {
  it('opens north for a camera that faces north, starting at the camera', () => {
    const { pos, col } = fanShape([fan()], flat);
    expect(pos.length).toBe(6 * 9); expect(col.length).toBe(6 * 12);
    expect([pos[0], pos[1], pos[2]]).toEqual([Math.fround(toX(lon)), 11.5, Math.fround(toZ(lat))]);
    // the fourth slice starts on the heading itself: straight ahead, 60 m out
    const x = pos[3 * 9 + 3], z = pos[3 * 9 + 5];
    expect(x).toBeCloseTo(toX(lon), 0); expect(z).toBeCloseTo(toZ(lat + 60 / 111320), 0); expect(z).toBeLessThan(toZ(lat));
    expect([col[3], col[7], col[11]]).toEqual([0, 1, 1]);
  });
  it('follows the ground, but does not dive far below the camera', () => {
    const z0 = toZ(lat), { pos } = fanShape([fan()], (_x, z) => (Math.abs(z - z0) < 1 ? 50 : 0));
    expect(pos[1]).toBe(51.5); expect(pos[4]).toBe(43.5);
  });
  it('makes shapes again only when a view changes', () => {
    const f = new Fans(); f.set([fan(), fan({ heading: 90 })]);
    expect(f.shape(flat)?.pos.length).toBe(2 * 6 * 9);
    f.set([fan(), fan({ heading: 90 })]); expect(f.shape(flat)).toBeNull();
    f.set([fan(), fan({ heading: 91 })]); expect(f.shape(flat)).not.toBeNull();
    f.set([fan()]); expect(f.shape(flat)?.pos.length).toBe(6 * 9);
    f.set([]); expect(f.shape(flat)?.pos.length).toBe(0); // the layer was switched off
  });
  it('leaves out views with an impossible reach or width', () => {
    const f = new Fans(); f.set([fan({ len: 0 }), fan({ len: 900 }), fan({ wide: 200 }), fan({ wide: NaN }), fan()]); expect(f.count).toBe(1);
  });
});
