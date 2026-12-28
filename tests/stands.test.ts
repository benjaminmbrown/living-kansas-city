import { describe, expect, it } from 'vitest';
import { enrich } from '../web/src/engine/listings.ts';
import { frames, LAMPS, solid, type Stadium } from '../web/src/live/stands.ts';

const S: Stadium = { name: 'A stadium', at: [1000, 500], level: 100, seats: '#444444', ring: [], parts: [{ kind: 1, p: [0, 20, 0, 0, 300, 120, 0, 0, 300, 120, 300, 300], i: [0, 2, 1] }, { kind: 2, p: [300, 120, 0, 0, 300, 120, 300, 300, 300, -30, 300, 300], i: [0, 1, 2] }], racks: [{ line: [50, -20, 50, 20], top: 40, tall: 4, posts: 3 }], boards: [] };
describe('a stadium', () => {
  it('has its seats over the map’s ground, which is coarser than the survey, and its walls where they are', () => {
    const m = solid(S, () => 105), n = m.k.findIndex((k) => Math.floor(k) === 1); // the lowest row is surveyed at 102, under the map's ground
    expect(m.p[n * 3 + 1]).toBeCloseTo(105.3); expect(m.p[n * 3 + 4]).toBeCloseTo(112); expect(m.p[(n + 5) * 3 + 1]).toBeCloseTo(97); expect(Math.max(...m.i)).toBe(m.k.length - 1);
  });
  it('turns its lamps to the field, on whichever side their line was drawn from', () => {
    for (const line of [[50, -20, 50, 20], [50, 20, 50, -20]]) { const m = frames({ ...S, racks: [{ ...S.racks[0], line }] }, () => 100), at = (i: number) => [0, 1, 2].map((k) => m.p[m.i[i] * 3 + k]), [a, b, c] = [at(0), at(1), at(2)]; expect(m.k[m.i[0]]).toBe(LAMPS); expect((b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1])).toBeLessThan(0); }
  });
  it('takes the place of the map’s building, which can still be clicked, and of nothing beside it', () => {
    const q = (x: number) => [x, 0, 0, 0, x + 160, 0, 0, 0, x, 160, 160, 80], s = { p: Int16Array.from([...q(0), ...q(1600)]), a: new Uint8Array(24), i: Uint16Array.from([0, 1, 2, 3, 4, 5]), info: Int16Array.from([0, -40, 40, 0, 0, 40, 0]) };
    enrich(s, { looks: [{ ring: [-5, -5, 20, -5, 20, 20, -5, 20], gone: 1 }] }); expect([...s.i]).toEqual([3, 4, 5]); expect(s.info[5]).toBe(40);
  });
});
