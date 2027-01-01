import { describe, expect, it } from 'vitest';
import { facing, porches, sidesLit, streetsBy, streetsOf, wallsOf } from '../web/src/engine/porches.ts';

/** a box house as the tiles hold it: walls 12 by 8 m around x, z, with the outward side of each triangle in front */
function house(x: number, z: number) {
  const p: number[] = [], a: number[] = [], i: number[] = [], c = [[x - 6, z - 4], [x + 6, z - 4], [x + 6, z + 4], [x - 6, z + 4]];
  for (let k = 0; k < 4; k++) {
    const [q, r] = [c[k], c[(k + 1) % 4]], o = p.length / 4; for (const [u, h] of [[q, 0], [r, 0], [q, 5], [r, 5]] as [number[], number][]) { p.push(u[0] * 16, h * 16, u[1] * 16, h * 16); a.push(0, 9, 5, 0); }
    i.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
  }
  return { p, a, i };
}
const grid = Array.from({ length: 900 }, (_, k) => [((k % 30) - 15) * 33 + (k % 7), (Math.floor(k / 30) - 15) * 33 + (k % 5)]);
const info = new Int16Array(grid.flatMap(([x, z]) => [(x - 6) * 4, -(z + 4) * 4, (x + 6) * 4, -(z - 4) * 4, 0, 20, 0]));
const walls = new Float32Array(grid.flatMap(([x, z]) => { const h = house(x, z); return [...wallsOf(new Int16Array(h.p), new Uint8Array(h.a), h.i)]; }));
const south = new Float32Array(grid.flatMap(([x, z]) => [x - 20, z + 14, x + 20, z + 14])); // a street 14 m south (+z) of every house

describe('outside lights of houses', () => {
  it('a house finds the same street among those of its square as among all of them', () => {
    let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, v = () => (rnd() - 0.5) * 1100, l: number[] = []; for (let i = 0; i < 400; i++) { const x = v(), z = v(), far = rnd() < 0.1 ? 400 : 60; l.push(x, z, x + (rnd() - 0.5) * far, z + (rnd() - 0.5) * far); }
    for (const count of [400, 40]) { const streets = new Float32Array(l.slice(0, count * 4)), by = streetsBy(streets); let none = 0; for (let i = 0; i < 2000; i++) { const x = v(), z = v(), want = facing(x, z, streets); if (!want) none++; expect(facing(x, z, streets, by(x, z))).toEqual(want); } if (count === 40) expect(none).toBeGreaterThan(50); }
  });
  it('stand clear of a wall, never in the middle of the house, and four houses in ten have one', () => {
    const { rows, kinds } = porches(info, walls, south), lit = new Set(kinds); expect(lit.size / grid.length).toBeGreaterThan(0.33); expect(lit.size / grid.length).toBeLessThan(0.47);
    for (let k = 0; k < kinds.length; k++) { expect(kinds[k]).toBeLessThanOrEqual(0); const [x, z] = grid.reduce((b, g) => (Math.hypot(g[0] - rows[k * 4], g[1] - rows[k * 4 + 2]) < Math.hypot(b[0] - rows[k * 4], b[1] - rows[k * 4 + 2]) ? g : b)); expect(Math.abs(rows[k * 4] - x) > 6 || Math.abs(rows[k * 4 + 2] - z) > 4).toBe(true); }
  });
  it('hang on the street side for most, and only there for seven in ten', () => {
    const { rows, kinds } = porches(info, walls, south), by = new Map<number, number[]>(); kinds.forEach((h, k) => by.set(h, [...(by.get(h) ?? []), k]));
    const front = (k: number) => grid.some(([x, z]) => Math.abs(rows[k * 4] - x) < 6 && Math.abs(rows[k * 4 + 2] - (z + 5.6)) < 0.1), all = [...by.values()], n = all.length;
    expect(all.filter((l) => l.every(front)).length / n).toBeGreaterThan(0.6); expect(all.filter((l) => l.every(front)).length / n).toBeLessThan(0.8); expect(all.filter((l) => l.some(front)).length / n).toBeGreaterThan(0.8); expect(all.some((l) => l.length === 4)).toBe(true);
  });
  it('still hang on a wall where no street is near', () => { expect(porches(info, walls, new Float32Array(0)).kinds.length).toBeGreaterThan(200); });
  it('take the front from the nearest point of a street, not its nearest end', () => {
    expect(facing(0, 0, new Float32Array([-500, 20, 500, 20, 0, -30, 0, -90]))).toEqual([0, 1]); expect(facing(0, 0, new Float32Array([-500, 300, 500, 300]))).toBeNull();
  });
  it('know a street by its material and its long sides', () => {
    const p = new Int16Array([0, 0, 0, 0, 0, 0, 160, 0, 1600, 0, 0, 0, 1600, 0, 160, 0]), i = [0, 1, 2, 2, 1, 3], a = (m: number) => new Uint8Array([m, 0, 40, 0, m, 255, 40, 0, m, 0, 40, 0, m, 255, 40, 0]);
    const s = streetsOf(p, a(30), i); expect(s.length).toBe(8); expect(Math.abs(s[0] - s[2])).toBe(100); expect(streetsOf(p, a(32), i).length).toBe(0); // no house faces a freeway
  });
  it('favour the front', () => { const n = Array.from({ length: 1000 }, (_, k) => sidesLit(k / 1000)); expect(n.filter((s) => s.includes('front')).length).toBeGreaterThan(850); expect(n.filter((s) => s.length === 4).length).toBeLessThan(100); });
});
