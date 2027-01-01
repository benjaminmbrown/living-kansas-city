import { BED, gardens, WALK } from '../web/src/engine/gardens.ts';
import { describe, expect, it } from 'vitest';
import { beyond, CELLS, drives, freeDrives, groundMap, halls, lots, nextDoor, paving, pavingBy, platted, spread } from '../web/src/engine/yards.ts';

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
  it('take in all the open grass of a large property, as far as a street, trees or 150 m', () => {
    // a house alone, a street 8 m wide 40 m south of it and woods from 80 m to the west; before, the mowing stopped 20 m past its side walls
    const g = new Uint8Array(CELLS * CELLS); for (let z = 0; z < CELLS; z++) for (let x = 0; x < CELLS; x++) if (z === 135 || z === 136) g[z * CELLS + x] = 30; else if (x < 105) g[z * CELLS + x] = 2;
    const h = run([house(0, 0)], STREET, g).homes, l = spread(lots(h, 150), h, g), who = (x: number, z: number) => { const o = (Math.floor(z / 4 + 125) * CELLS + Math.floor(x / 4 + 125)) * 4; return l.map[o] + l.map[o + 1] * 256; };
    expect(who(100, 0)).toBe(1); expect(who(0, -140)).toBe(1); expect(who(-70, 0)).toBe(1); // open grass
    expect(who(-90, 0)).toBe(0); expect(who(0, 100)).toBe(0); expect(who(0, 52)).toBe(0); expect(who(170, 0)).toBe(0); // woods, over the street, too far
  });
  it('are kept by big buildings too, but not on fields or in car parks', () => {
    const info = Int16Array.from([-120, -80, 120, 80, 400, 440, 0]), on = (m: number) => halls(info, Float32Array.from(STREET), new Uint8Array(CELLS * CELLS).fill(m)); // 60 by 40 m
    expect(on(10)).toMatchObject([{ x: 0, w: 30, d: 20, hall: true }]); expect(on(3)).toEqual([]); expect(on(16)).toEqual([]); expect(halls(Int16Array.from(house(0, 0).info), Float32Array.from(STREET), new Uint8Array(CELLS * CELLS))).toEqual([]);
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
  it('come out the same when they are laid with pauses, and there are pauses', () => {
    const d = run(Array.from({ length: 9 }, (_, k) => house(k * 24 - 96, 0)), STREET).drives, high = (x: number, z: number) => 100 + x / 20 + z / 10, it = pavingBy(d, high, [], 2); let n = 0, r = it.next(); while (!r.done) { n++; r = it.next(); }
    expect(d.length).toBeGreaterThan(3); expect(n).toBe(Math.floor(d.length / 2) + 2); expect(r.value).toEqual(paving(d, high));
  });
  it('lie on the ground, facing up', () => { const q = paving(run([house(0, 0)], STREET).drives, (_, z) => 100 + z / 10)!; for (let v = 0; v < q.p.length; v += 4) expect(q.p[v + 1] / 16).toBeCloseTo(100 + q.p[v + 2] / 160 + 0.07, 0); for (let t = 0; t < q.i.length; t += 3) { const [a, b, c] = [q.i[t] * 4, q.i[t + 1] * 4, q.i[t + 2] * 4]; expect((q.p[b + 2] - q.p[a + 2]) * (q.p[c] - q.p[a]) - (q.p[b] - q.p[a]) * (q.p[c + 2] - q.p[a + 2])).toBeGreaterThan(0); } });
});

describe('trees in driveways', () => {
  const d = { x: 0, z: 0, sx: 0, sz: 12, wide: 5.4, paved: 'concrete' as const };
  it('step to the nearer edge and stand on the ground there; the others stay', () => {
    const t = Int16Array.from([[1, 5, 4, 80], [-2, 5, 9, 90], [4, 5, 4, 70], [0, 5, 20, 60]].flatMap(([x, y, z, h]) => [x * 16, y * 16, z * 16, h])), was = t.slice();
    expect(freeDrives(t, [d], () => 7)).toBe(2); expect(t[0] / 16).toBeCloseTo(3.3, 1); expect(t[4] / 16).toBeCloseTo(-3.3, 1); expect([t[2], t[6]]).toEqual([64, 144]); expect([t[1], t[5]]).toEqual([112, 112]); expect([...t.slice(8)]).toEqual([...was.slice(8)]); expect(t[3]).toBe(80);
    expect(freeDrives(t, [d], () => 7)).toBe(0); // once is enough
  });
});
describe('front gardens', () => {
  const at = [-420, -300, -180, -60, 60, 180, 300, 420], list = at.map((x) => house(x, 0)), r = run(list, [-499, 25, 499, 25]), walls = Float32Array.from(list.flatMap((h) => h.walls.flat())), g = gardens(r.homes, walls, r.drives, new Uint8Array(CELLS * CELLS));
  const driveAt = (x: number) => r.drives.find((d) => Math.abs(d.x - x) < 14)!;
  it('lie before the wall that looks at the street, and never on the drive', () => {
    const beds = g.strips.filter((s) => s.m === BED); expect(beds.length).toBeGreaterThan(5);
    for (const b of beds) { const d = driveAt((b.x0 + b.x1) / 2), lo = Math.min(b.x0, b.x1), hi = Math.max(b.x0, b.x1); expect(b.z0).toBeGreaterThan(5); expect(b.z0).toBeLessThan(7); expect(hi < d.x - d.wide / 2 || lo > d.x + d.wide / 2).toBe(true); }
    for (let k = 0; k < g.plants.length; k += 5) { const d = driveAt(g.plants[k]); expect(Math.abs(g.plants[k] - d.x)).toBeGreaterThan(d.wide / 2); expect(g.plants[k + 1]).toBeGreaterThan(5); }
  });
  it('have a walk from the door that ends where the drive begins', () => {
    const w = g.strips.filter((s) => s.m === WALK); expect(g.doors.length / 5).toBe(w.length / 2); expect([g.doors[2], g.doors[3]]).toEqual([0, 1]); expect(w.length).toBeGreaterThan(3); expect(w.length % 2).toBe(0);
    for (let k = 0; k < w.length; k += 2) { const d = driveAt(w[k].x0); expect(w[k].z0).toBeCloseTo(5); expect(Math.abs(Math.abs(w[k + 1].x1 - d.x) - d.wide / 2)).toBeLessThan(0.05); expect(w[k + 1].z1).toBeLessThan(25); }
  });
  it('are left out where a car park or a drive of the map lies at the wall, and where no street is near', () => { expect(gardens(r.homes, walls, r.drives, new Uint8Array(CELLS * CELLS).fill(29)).strips).toEqual([]); const far = run([house(0, 0)], [-100, 90, 100, 90]); expect(gardens(far.homes, walls, far.drives, new Uint8Array(CELLS * CELLS)).plants.length).toBe(0); });
  it('give a house without a drive of ours a door, and a walk only where the street is close', () => {
    const go = (z: number) => gardens(r.homes, walls, [], new Uint8Array(CELLS * CELLS), Float32Array.from([-499, z, 499, z])), near = go(20), far = go(40), w = near.strips.filter((s) => s.m === WALK);
    expect(w.length).toBeGreaterThan(3); expect(near.doors.length / 5).toBe(w.length); for (const s of w) { expect(s.x1).toBeCloseTo(s.x0); expect(s.z1).toBeCloseTo(20); }
    expect(far.doors.length).toBe(near.doors.length); expect(far.strips.some((s) => s.m === WALK)).toBe(false);
  });
});
