import { expect, it } from 'vitest';
import { column, grow, hall, inside, same, rib, shaft, windows } from '../web/src/live/monuments.ts';
import { enrich, near, vanished } from '../web/src/engine/listings.ts';
import { toLat, toLon } from '../shared/geo.ts';

const at = (x: number, z: number): [number, number] => [toLon(x), toLat(z)];
it('a shaft is as tall as surveyed, ribbed in the middle and round at its foot', () => {
  const m = shaft({ at: at(100, 200), height: 60, foot: 6, top: 5, lobes: 4 }, 280), y = m.p.filter((_, k) => k % 3 === 1); expect(Math.max(...y)).toBeCloseTo(340); expect(Math.min(...y)).toBeLessThan(275);
  const wide = (v: number) => { const all = Array.from({ length: 96 }, (_, k) => rib((k / 96) * Math.PI * 2, 4, v)); return Math.max(...all) - Math.min(...all); }; expect(wide(0.5)).toBeGreaterThan(0.25); expect(wide(0.03)).toBe(0); expect(wide(0.98)).toBe(0);
  expect(rib(0, 4, 0.5)).toBe(1); expect(rib(Math.PI / 4, 4, 0.5)).toBeLessThan(0.7); // a rib faces each way, the flutes are at the corners
});
it('a hall stands on the survey’s foot, and its ring takes in the corners of the map’s own building', () => {
  const ring = [at(0, 0), at(20, 0), at(20, 10), at(0, 10)], m = hall({ ring, top: 13 }, 280); expect(Math.max(...m.p.filter((_, k) => k % 3 === 1))).toBeCloseTo(293); expect(Math.max(...m.i)).toBeLessThan(m.h.length);
  for (const r of [ring, [...ring].reverse()]) { const q = hall({ ring: r, top: 13 }, 280), at = (k: number) => [0, 1, 2].map((c) => q.p[q.i[k] * 3 + c]), up = (k: number) => { const [a, b, c] = [at(k), at(k + 1), at(k + 2)]; return (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); }; expect(up(q.i.length - 3)).toBeGreaterThan(0); expect(up(q.i.length - 6)).toBeGreaterThan(0); expect(up(24)).toBeGreaterThan(0); } // roofs face the sky whichever way the outline runs
  const step = [0, 0, 20, 0, 20, 10, 12, 10, 12, 6, 0, 6], w = grow(step, 0.6); for (let k = 0; k < step.length; k += 2) expect(inside(w, step[k], step[k + 1])).toBe(true);
  const lid = hall({ ring, top: 13, low: 11 }, 280), y = lid.p.filter((_, k) => k % 3 === 1); expect(Math.min(...y)).toBeCloseTo(291); const c = column(5, 6, 280, 12, 2).p.filter((_, k) => k % 3 === 1); expect(Math.max(...c)).toBeCloseTo(292); // a band over columns does not reach the ground, and rests on them
  expect(inside([0, 0, 20, 0, 20, 10, 0, 10], 5, 5)).toBe(true); expect(inside([0, 0, 20, 0, 20, 10, 0, 10], 25, 5)).toBe(false); // the card of a building finds its shape by this
  const g = grow([0, 0, 20, 0, 20, 10, 0, 10], 0.6); expect(g[0]).toBeLessThan(0); expect(g[1]).toBeLessThan(0); expect(g[4]).toBeGreaterThan(20); expect(g[5]).toBeGreaterThan(10);
});
it('a building that is drawn anew is gone from the coarse tiles too, which cast its shadow, and its neighbour stays', () => {
  const box = (x: number, z: number) => [[x, z], [x + 20, z], [x + 20, z + 10]].flatMap(([a, b]) => [a * 16, 160, b * 16, 80]), s = { p: new Int16Array([...box(103, 98), ...box(140, 100)]), i: new Uint16Array([0, 1, 2, 3, 4, 5]), a: new Uint8Array(24) }; // its corners are 3 m off, as a simpler outline's may be
  const known = near(vanished([{ looks: [{ ring: [100, 100, 122, 100, 122, 112, 100, 112], gone: 1 }, { ring: [140, 100, 160, 100, 160, 110], shade: 3 }] }]), 0, 0, 2000)!; expect(known.looks).toHaveLength(1); enrich(s, known); expect([...s.i]).toEqual([3, 4, 5]);
});

it('knows a curved building by its middle, which lies outside it, and not the one next to it', () => {
  const bow = [0, 0, 10, 0, 40, 50, 10, 100, 0, 100, 28, 50]; expect(inside(bow, 15, 50)).toBe(false); expect(same(bow, 20, 50)).toBe(true); expect(same(bow, 3, 60)).toBe(false); expect(same(bow, 35, 50)).toBe(true);
});

it('puts a roof of two slopes on a hall, with the ridge along its first side, however the outline runs', () => {
  const box = [at(0, 0), at(40, 0), at(40, 20), at(0, 20)]; for (const ring of [box, [box[1], box[0], box[3], box[2]]]) {
    const h = hall({ ring, top: 10, ridge: 16 }, 100), top = [...Array(h.h.length).keys()].filter((k) => h.p[k * 3 + 1] > 115.9); expect(new Set(top.map((k) => Math.round(h.p[k * 3 + 2])))).toEqual(new Set([10])); expect(Math.max(...h.p.filter((_, k) => k % 3 === 1))).toBe(116);
    for (let k = 0; k < h.i.length; k += 3) { const [a, b, c] = [0, 1, 2].map((j) => h.i[k + j] * 3), up = (h.p[b + 2] - h.p[a + 2]) * (h.p[c] - h.p[a]) - (h.p[b] - h.p[a]) * (h.p[c + 2] - h.p[a + 2]); if (h.i[k] >= h.roof![0] && h.i[k] < h.roof![1]) expect(up).toBeGreaterThan(0); }
  }
});
it('sets windows just before the wall, on the right of who walks along it, facing out', () => {
  const w = windows({ line: [at(0, 0), at(30, 0)], count: 3, wide: 4, high: 9, sill: 2, round: 1 }, 100), y = w.p.filter((_, k) => k % 3 === 1), z = w.p.filter((_, k) => k % 3 === 2); expect(Math.min(...y)).toBeCloseTo(102); expect(Math.max(...y)).toBeCloseTo(111); for (const v of z) expect(v).toBeCloseTo(0.12, 1); // walking east, south is on the right
  const [a, b, c] = [0, 1, 2].map((j) => w.i[j] * 3); expect((w.p[b] - w.p[a]) * (w.p[c + 1] - w.p[a + 1]) - (w.p[b + 1] - w.p[a + 1]) * (w.p[c] - w.p[a])).toBeGreaterThan(0); expect(w.p.filter((_, k) => k % 3 === 0).reduce((s, v) => s + v, 0) / z.length).toBeCloseTo(15, 0);
});
