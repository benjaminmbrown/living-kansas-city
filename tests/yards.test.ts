import { describe, expect, it } from 'vitest';
import { beyond, CELLS, drives, groundMap, lots, nextDoor, paving, platted } from '../web/src/engine/yards.ts';

// a house 14 by 10 m with its front to a street 20 m south of it; walls as wallsOf() gives them, x0 z0 x1 z1 foot and the way out
const house = (x: number, z: number) => ({ info: [(x - 7) * 4, -(z + 5) * 4, (x + 7) * 4, -(z - 5) * 4, 400, 428, 0], walls: [[x - 7, z + 5, x + 7, z + 5, 100, 0, 1], [x - 7, z - 5, x + 7, z - 5, 100, 0, -1], [x - 7, z - 5, x - 7, z + 5, 100, -1, 0], [x + 7, z - 5, x + 7, z + 5, 100, 1, 0]] });
const run = (homes: ReturnType<typeof house>[], streets: number[], ground: Uint8Array = new Uint8Array(CELLS * CELLS)) => drives(Int16Array.from(homes.flatMap((h) => h.info)), Float32Array.from(homes.flatMap((h) => h.walls.flat())), Float32Array.from(streets), ground);
const STREET = [-100, 25, 100, 25];

describe('driveways', () => {
  it('run from the front of a house to the edge of its street', () => { const { drives: [d], tally } = run([house(0, 0)], STREET); expect(tally).toMatchObject({ homes: 1, built: 1 }); expect(d.z).toBe(5); expect(d.sz).toBeCloseTo(25); expect(Math.abs(d.x) + d.wide / 2).toBeLessThan(7); });
  it('never cross another house', () => { const { drives: l, tally } = run([house(0, -14), house(0, 0)], STREET); expect(l.length).toBe(1); expect(l[0].z).toBe(5); expect(tally.blocked).toBe(1); });
  it('are not made up where the map has one, and not where no street is near', () => { const op = Int16Array.from([8, 5, 8, 9, 25, 9, 8, 25].reduce<number[]>((s, v, i, a) => (i % 2 ? s : [...s, v * 16, 0, a[i + 1] * 16, 0]), [])), oa = Uint8Array.from([29, 0, 0, 0, 29, 0, 0, 0, 29, 0, 0, 0, 29, 0, 0, 0]); expect(run([house(0, 0)], STREET, groundMap(op, oa, [0, 1, 2, 0, 2, 3])).tally).toMatchObject({ mapped: 1, built: 0 }); expect(run([house(0, 0)], [-100, 90, 100, 90]).tally).toMatchObject({ far: 1, built: 0 }); });
  it('of neighbours do not run into one another', () => { const { drives: l } = run([-30, -15, 0, 15, 30].map((x) => house(x, 0)), STREET); expect(l.length).toBe(5); const at = l.map((d) => d).sort((a, b) => a.sx - b.sx); for (let i = 1; i < at.length; i++) expect(at[i].sx - at[i - 1].sx).toBeGreaterThan((at[i].wide + at[i - 1].wide) / 2); });
  it('are divided as plats are: square to the street beside, midway behind, however far back a house stands', () => {
    const at = (x: number, z: number, turn: number, w = 7, d = 5) => ({ x, z, turn, w, d, own: 0 }) as Parameters<typeof beyond>[2], a = at(0, 0, Math.PI / 2), set = at(20, -6, Math.PI / 2), back = at(4, -50, -Math.PI / 2);
    for (const z of [-20, 0, 15]) { expect(beyond(9.9, z, a, set)).toBeLessThan(0); expect(beyond(10.1, z, a, set)).toBeGreaterThan(0); expect(beyond(9.9, z, set, a)).toBeGreaterThan(0); }
    for (const x of [-12, 0, 12]) { expect(beyond(x, -24.9, a, back)).toBeLessThan(0); expect(beyond(x, -25.1, a, back)).toBeGreaterThan(0); }
    expect(beyond(12, 0, a, at(24, 0, 0))).toBeCloseTo(0);
  });
  it('go on over the edge of a tile, the same seen from both sides', () => {
    // a house 6 m inside the west tile's east edge, and one in the east tile; the west tile is 1000 m to the west
    const west = run([house(490, 0)], [400, 25, 499, 25]).homes, east = run([house(-450, 0)], [-499, 25, -300, 25]).homes, near = nextDoor(west, -1000, 0); expect(near).toEqual([{ ...west[0], x: -510 }]); expect(near[0].own).toBe(west[0].own); expect(nextDoor(run([house(0, 0)], STREET).homes, -1000, 0)).toEqual([]);
    const l = lots([...east, ...near]), who = (x: number) => { const o = (125 * CELLS + Math.floor(x / 4 + 125)) * 4; return l.map[o] + l.map[o + 1] * 256; }; expect(who(-498)).toBe(2); expect(who(-460)).toBe(1); // the strip along the edge is the neighbour's yard
  });
  it('follow the real lots where a city has them', () => {
    // two houses; the lot line between them runs at x = 4, far from the middle, and a lot without a house lies east of x = 30
    const h = run([house(-10, 0), house(16, 0)], STREET).homes, box = (x0: number, x1: number) => [x0, -20, x1, -20, x1, 20, x0, 20].map((v) => v * 10), l = platted(lots(h), h, { l: [box(-30, 4), box(4, 30), box(30, 60)], s: [[0, 1, 40, 200, 40, -200], [1, 2, 300, 200, 300, -200]] });
    const own = (x: number, z: number) => { const c = Math.floor(z / 4 + 125) * CELLS + Math.floor(x / 4 + 125), u = (o: number) => l.map[o] + l.map[o + 1] * 256, a = u(c * 4), b = u(c * 4 + 2), half = CELLS * CELLS * 4 + c * 4, way = (u(half) / 65535) * 2 * Math.PI - Math.PI, off = u(half + 2) / 2047 - 16, cx = (Math.floor(x / 4) + 0.5) * 4, cz = (Math.floor(z / 4) + 0.5) * 4; return b && (x - cx) * Math.cos(way) + (z - cz) * Math.sin(way) + off > 0 ? b : a; };
    for (const z of [-15, 0, 15]) { expect(own(3.8, z)).toBe(1); expect(own(4.2, z)).toBe(2); expect(own(29.8, z)).toBe(2); expect(own(30.2, z)).toBe(65535); }
    expect(own(3.8, 23)).toBe(1); expect(own(4.2, 23)).toBe(2); // the strip out to the street
    expect(own(-10, 60)).toBe(0);
  });
  it('leave each yard to the nearest house, with the next one known for the line between', () => { const h = run([house(0, 0), house(20, 0)], STREET).homes, l = lots(h), at = (x: number, z: number) => { const o = (Math.floor(z / 4 + 125) * CELLS + Math.floor(x / 4 + 125)) * 4; return [l.map[o], l.map[o + 2]]; }; expect(h.length).toBe(2); expect(at(-3, 9)).toEqual([1, 2]); expect(at(24, 9)).toEqual([2, 1]); expect(at(0, 90)).toEqual([0, 0]); expect(l.table[2]).toBeCloseTo(Math.PI / 2); });
  it('lie on the ground, facing up', () => { const q = paving(run([house(0, 0)], STREET).drives, (_, z) => 100 + z / 10)!; for (let v = 0; v < q.p.length; v += 4) expect(q.p[v + 1] / 16).toBeCloseTo(100 + q.p[v + 2] / 160 + 0.07, 0); for (let t = 0; t < q.i.length; t += 3) { const [a, b, c] = [q.i[t] * 4, q.i[t + 1] * 4, q.i[t + 2] * 4]; expect((q.p[b + 2] - q.p[a + 2]) * (q.p[c] - q.p[a]) - (q.p[b] - q.p[a]) * (q.p[c + 2] - q.p[a + 2])).toBeGreaterThan(0); } });
});
