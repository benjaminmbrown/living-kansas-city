import { describe, expect, it } from 'vitest';
import { Clearings, Places, touches } from '../web/src/engine/sorted.ts';
import { near, type Listing } from '../web/src/engine/listings.ts';
import type { Circle } from '../web/src/engine/clearing.ts';

// Sorting is there to be faster. If a tile got one circle or one building less than a search through everything finds, a house would stand where something better is drawn.
let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, spot = () => (rnd() < 0.2 ? Math.round(rnd() * 8 - 4) * 500 : (rnd() - 0.5) * 9000); /* often right on the edge of a square */
const tiles = [-4, -2, -1, 0, 1, 3].flatMap((i) => [-3, -1, 0, 2].map((j) => [i * 1000 + 500, j * 1000 + 500]));
describe('what a tile is told when it is fetched', () => {
  it('has the same clearings in the same order as a search through all of them, near and far tiles, wide circles too', () => {
    const all = Array.from({ length: 3000 }, (_, i): Circle => [spot(), spot(), i % 90 ? rnd() * 60 : rnd() * 2500, 1] as Circle), c = new Clearings(); c.add(all.slice(0, 2000)); c.add(all.slice(2000)); let found = 0;
    for (const [x, z] of tiles) for (const half of [500, 2000]) { const want = all.filter((q) => touches(q, x, z, half)); found += want.length; expect(c.near(x, z, half)).toEqual(want); expect(c.near(x, z, half, 2000)).toEqual(all.slice(2000).filter((q) => touches(q, x, z, half))); } expect(found).toBeGreaterThan(1000);
  });
  it('has the same buildings, trees, paving, plants, pools and fields', () => {
    const ring = () => { const x = spot(), z = spot(), r = 5 + rnd() * 900; return [x, z, x + r, z, x + r, z + r, x, z + r]; }, many = <T>(n: number, f: () => T) => Array.from({ length: n }, f);
    const all = many(30, (): Listing => ({ looks: many(20, () => ({ ring: ring(), style: 2, ...(rnd() < 0.3 ? { gone: 1 as const } : {}) })), trees: many(20, () => [spot(), 1, spot(), 5, 3]).flat(), plants: many(20, () => [spot(), spot(), 1, 2, 0.5]).flat(), dry: many(4, ring), paving: many(6, () => { const r = ring(); return { mat: 3, p: [r[0], 0, r[1], r[2], 0, r[3], r[4], 0, r[5]], i: [0, 1, 2] }; }), fields: many(5, () => ({ ring: ring(), turn: 1, kind: 2, num: 3 })) }));
    const p = new Places(); p.add(all.slice(0, 11)); p.add(all.slice(11)); let found = 0; for (const [x, z] of tiles) { const want = near(all, x, z); if (want) found++; expect(p.near(x, z)).toEqual(want); } expect(found).toBe(tiles.length);
  });
});
