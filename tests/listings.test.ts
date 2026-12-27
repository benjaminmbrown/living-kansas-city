import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { enrich, near, type Listing } from '../web/src/engine/listings.ts';

/** a flat block 8 m high over ground at 300 m, from (x, 0) to (x + 20, 20): foot and top at each corner */
const block = (x: number) => [[x, 0], [x + 20, 0], [x + 20, 20], [x, 20]].flatMap(([a, b]) => [a * 16, 296 * 16, b * 16, -32, a * 16, 308 * 16, b * 16, 64]);
const ring = [-1, -1, 21, -1, 21, 21, -1, 21];
describe('what is known of one place', () => {
  it('changes the look of its own building and not of the next', () => {
    const s = { p: new Int16Array([...block(0), ...block(40)]), a: new Uint8Array(16 * 4).fill(9) }; enrich(s, { looks: [{ ring, style: 1, shade: 219 }] });
    expect([...s.a.slice(0, 2), ...s.a.slice(32, 34)]).toEqual([1, 219, 9, 9]); expect(s.p[5]).toBe(308 * 16);
  });
  it('makes a carport a roof you can see under, at its height over the same ground', () => {
    const s = { p: new Int16Array([...block(0), ...block(40)]), a: new Uint8Array(16 * 4), info: new Int16Array([0, -80, 80, 0, 1200, 1232, 0]) }; enrich(s, { looks: [{ ring, open: 3 }] });
    expect(s.p[5] / 16).toBeCloseTo(303 - 0, 1); expect(s.p[1] / 16).toBeGreaterThan(302.5); expect(s.info[5] / 4).toBe(303); expect(s.p[37] / 16).toBe(308);
  });
  it('makes a building as high as it is said to be, over the same ground, and leaves the next one', () => {
    const s = { p: new Int16Array([...block(0), ...block(40)]), a: new Uint8Array(16 * 4), info: new Int16Array([0, -80, 80, 0, 1200, 1232, 0]) }; enrich(s, { looks: [{ ring, high: 5 }] });
    expect(s.p[5] / 16).toBe(305); expect(s.p[1]).toBe(296 * 16); expect(s.p[7]).toBe(40); expect(s.info[5] / 4).toBe(305); expect(s.p[37] / 16).toBe(308);
  });
  it('gives each plant of a garden bed to one square only, in its own metres', () => {
    const l: Listing[] = [{ plants: [510, 20, 0.5, 4, 0.2, 499, 20, 0.7, 2, 0.6] }]; expect(near(l, 1000, 0)!.plants).toEqual([-490, 20, 0.5, 4, 0.2]); expect(near(l, 0, 0)!.plants).toEqual([499, 20, 0.7, 2, 0.6]); expect(near(l, 5000, 0)).toBeUndefined();
  });
  it('puts its trees before the surveyed ones, as a slower machine draws only the first part of the list', () => {
    const s = { t: new Int16Array([16, 16, 16, 100]), c: new Uint8Array([30]) }; enrich(s, { trees: [5, 300, -6, 4.5, 1.6] }); expect([...s.t]).toEqual([80, 4800, -96, 45, 16, 16, 16, 100]); expect([...s.c]).toEqual([16, 30]);
  });
  it('lays paving over the land and under the pool and the walks', () => {
    const tri = (m: number) => [m, 128, 0, 64, m, 128, 0, 64, m, 128, 0, 64], s = { op: new Int16Array(36), oa: new Uint8Array([...tri(10), ...tri(26), ...tri(28)]), oi: new Uint16Array([0, 1, 2, 3, 4, 5, 6, 7, 8]) };
    enrich(s, { paving: [{ mat: 17, p: [0, 300, 0, 9, 300, 0, 0, 300, 9], i: [0, 1, 2] }] }); expect([...s.oi].filter((_, k) => k % 3 === 0).map((v) => s.oa[v * 4])).toEqual([10, 17, 26, 28]); expect(s.op[37]).toBe(4800);
  });
  it('makes sod of the farm field in its outline, and leaves the next field and the lawn alone', () => {
    const tri = (x: number) => [x, 0, 9, 0, x + 4, 0, 9, 0, x, 0, 13, 0].map((v) => v * 16), of = (kind: number) => Array(3).fill([3, 7, kind, 5]).flat(), s = { op: new Int16Array([...tri(1), ...tri(50), ...tri(8)]), oa: new Uint8Array([...of(1), ...of(1), ...of(0)]), oi: new Uint16Array([0, 1, 2, 3, 4, 5, 6, 7, 8]) };
    enrich(s, near([{ fields: [{ ring: [500, 500, 520, 500, 520, 520, 500, 520], turn: 128, kind: 202, num: 4 }] }], 500, 500)!); expect([0, 3, 6].map((v) => [...s.oa.slice(v * 4, v * 4 + 4)])).toEqual([[3, 128, 202, 4], [3, 7, 1, 5], [3, 7, 0, 5]]);
  });
  it('goes to the one tile it is in, in that tile\'s metres', () => { const l: Listing[] = [{ trees: [510, 300, 20, 5, 2], looks: [{ ring: [490, 0, 510, 0, 510, 20], style: 1 }] }]; expect(near(l, 0, 0)?.trees).toEqual([]); expect(near(l, 1000, 0)?.trees).toEqual([-490, 300, 20, 5, 2]); expect(near(l, 1000, 0)?.looks?.[0].ring[0]).toBe(-510); expect(near(l, 5000, 0)).toBeUndefined(); });
});
const file = new URL(`../cities/${CITY.id}/static${CITY.listings ?? '/none'}`, import.meta.url);
describe.skipIf(!CITY.listings || !existsSync(file))('the places of this city', () => {
  it('say where their data is from and when it was last looked at', () => { for (const l of JSON.parse(readFileSync(file, 'utf8')).places) { expect(l.updated).toMatch(/^20\d\d-\d\d-\d\d$/); expect(l.from.length).toBeGreaterThan(10); expect(l.town).toBeTruthy(); } });
});
