import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { cable, column, grow, hall, inside, same, rib, shaft, sheet, slab, windows } from '../web/src/live/monuments.ts';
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

const across = (o: { p: number[]; i: number[] }, k: number) => { const [a, b, c] = [0, 1, 2].map((j) => new Vector3(...(o.p.slice(o.i[k + j] * 3, o.i[k + j] * 3 + 3) as [number, number, number]))); return { n: b.clone().sub(a).cross(c.clone().sub(a)), mid: a.add(b).add(c).divideScalar(3) }; };
it('closes a slab with a curved top on every side, facing out', () => {
  const o = slab({ sides: [[at(0, 0), at(0, 30)], [at(5, 0), at(5, 30)]], top: [[0, 2], [0.2, 12], [0.6, 20], [1, 22]] }, 100, 22), seen = new Set<string>(); expect(o.top).toBe(8);
  for (let k = 0; k < o.i.length; k += 3) { const { n, mid } = across(o, k); if (n.length() < 1e-6) continue; const roof = o.i[k] < o.top; if (roof) expect(n.y).toBeGreaterThan(0); else { expect(n.x * (mid.x - 2.5) + n.z * (mid.z - 15)).toBeGreaterThan(0); seen.add(Math.abs(n.x) > Math.abs(n.z) ? (n.x > 0 ? 'e' : 'w') : n.z > 0 ? 's' : 'n'); } } expect([...seen].sort().join('')).toBe('ensw');
});
it('lines the panes of a sheet up over each other, and faces it to who sees its rows run left to right', () => {
  const row = (z: number, y: number, by: number) => [0, 1, 2].map((k): [number, number, number] => [...at(k * 10 + by, z), y]), o = sheet({ rows: [row(20, 0, 0), row(20, 10, 0), row(0, 14, 2)], of: 'glass' }, 100, 14); for (let k = 0; k < o.i.length; k += 3) { const { n } = across(o, k); expect(n.z + n.y).toBeGreaterThan(0); }
  expect([0, 3, 6].map((k) => Math.round(o.g![(k + 1) * 2]))).toEqual([10, 10, 10]); expect(Math.round(o.g![3 * 2 + 1])).toBe(10);
});

it('shows a cable from every side, end to end', () => {
  const o = cable([[...at(0, 0), 20], [...at(30, 0), 0]], 100), n = [0, 6].map((k) => across(o, k).n.normalize()); expect(Math.abs(n[0].dot(n[1]))).toBeLessThan(1e-6); const x = o.p.filter((_, k) => k % 3 === 0), y = o.p.filter((_, k) => k % 3 === 1);
  expect([Math.min(...x), Math.max(...x)].map((v) => Math.round(v) + 0)).toEqual([0, 30]); expect([Math.min(...y), Math.max(...y)].map(Math.round)).toEqual([100, 120]);
});

it('puts a slope on every side of a hipped hall, which meet in a ridge or leave the middle flat, with eaves beyond the walls', () => {
  const box = [at(0, 0), at(40, 0), at(40, 20), at(0, 20)]; for (const ring of [box, [...box].reverse(), [box[1], box[2], box[3], box[0]]]) for (const hip of [10, 4]) {
    const h = hall({ ring, top: 10, ridge: 15, hip, tiles: 1 }, 100), x = h.p.filter((_, k) => k % 3 === 0), y = h.p.filter((_, k) => k % 3 === 1), high = x.filter((_, k) => y[k] > 114.9); expect(h.of).toHaveLength(h.h.length); expect(Math.max(...y)).toBeCloseTo(115); expect(Math.min(...high)).toBeCloseTo(hip, 1); expect(Math.max(...high)).toBeCloseTo(40 - hip, 1); expect(Math.min(...x)).toBeCloseTo(-0.7, 1);
    const seen = new Set<string>(); for (let k = 0; k < h.i.length; k += 3) { if (h.of![h.i[k]] !== 7) continue; const [a, b, c] = [0, 1, 2].map((j) => new Vector3(...(h.p.slice(h.i[k + j] * 3, h.i[k + j] * 3 + 3) as [number, number, number]))), n = b.clone().sub(a).cross(c.clone().sub(a)); if (n.length() < 0.01) continue; expect(n.y).toBeGreaterThan(0); seen.add(Math.abs(n.x) > Math.abs(n.z) ? (n.x > 0 ? 'e' : 'w') : n.z > 0 ? 's' : 'n'); } expect([...seen].sort().join('')).toBe('ensw'); // rain runs off to every side
    expect(h.of!.includes(8)).toBe(hip === 4);
  }
});

it('takes away the water of the map where a painted pool lies, and leaves the pond beside it', () => {
  const box = (x: number, z: number) => [[x, z], [x + 20, z], [x + 20, z + 8]].flatMap(([a, b]) => [a * 16, 160, b * 16, 0]), s = { wp: new Int16Array([...box(100, 100), ...box(140, 100)]), wi: new Uint16Array([0, 1, 2, 3, 4, 5]) };
  enrich(s, near([{ dry: [[100.5, 100.5, 119.5, 100.5, 119.5, 107.5, 100.5, 107.5]] }], 0, 0)!); expect([...s.wi]).toEqual([3, 4, 5]);
});
