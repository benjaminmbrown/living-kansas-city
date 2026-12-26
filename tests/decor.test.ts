import { describe, expect, it } from 'vitest';
import { dayIn, decorOn, seasonOn, SHOWS, showOf, type Season } from '../web/src/engine/decor.ts';
import { houses, strings, wound } from '../web/src/engine/strings.ts';
import { leaves, phenology } from '../web/src/engine/sky.ts';

const lights: Season[] = [
  { name: 'Winter', from: 'thanksgiving', to: '01-31', share: 0.4, sets: [['#fff']], all: [{ lat: 0, lon: 0, r: 100, to: '01-10', colors: ['#f00'] }] },
  { name: 'Summer', from: '05-01', to: '08-31', share: 0.1, sets: [['#fff']] },
];
describe('holiday seasons', () => {
  it('know Thanksgiving, which moves: the fourth Thursday of November', () => { for (const [y, d] of [[2024, 28], [2025, 27], [2026, 26], [2027, 25], [2029, 22]]) expect(dayIn(y, 'thanksgiving')).toBe(Date.UTC(y, 10, d)); });
  it('run over the new year and stop on the last day', () => {
    const on = (y: number, m: number, d: number) => seasonOn(lights, y, m, d)?.name ?? null;
    expect([on(2026, 11, 25), on(2026, 11, 26), on(2026, 12, 25), on(2027, 1, 31), on(2027, 2, 1)]).toEqual([null, 'Winter', 'Winter', 'Winter', null]); expect([on(2027, 4, 30), on(2027, 5, 1), on(2027, 8, 31), on(2027, 9, 1)]).toEqual([null, 'Summer', 'Summer', null]);
  });
  it('take a fully lit place down on its own day, while the houses keep theirs', () => { expect(decorOn(lights, 2027, 1, 10)?.all).toHaveLength(1); expect(decorOn(lights, 2027, 1, 11)?.all).toHaveLength(0); expect(decorOn(lights, 2027, 1, 11)?.name).toBe('Winter'); });
});

/** A box house 10 m square and 5 m to the eaves with a flat roof, its middle at (x, 0). */
function house(x: number, style = 0, lot = 0) {
  const p: number[] = [], a: number[] = [], c = [[-5, -5], [5, -5], [5, 5], [-5, 5]]; for (const y of [0, 5]) for (const [e, s] of c) { p.push((x + e) * 16, y * 16, s * 16, y * 8); a.push(style, lot, 5, 0); }
  const i: number[] = [4, 5, 6, 4, 6, 7]; for (let k = 0; k < 4; k++) { const n = (k + 1) % 4; i.push(k, n, n + 4, k, n + 4, k + 4); } return { p: new Int16Array(p), a: new Uint8Array(a), i };
}
describe('strings of lights', () => {
  it('follow the roof edge all the way round, and nothing else: not the foot of a wall, a corner or the seam in the roof', () => {
    const h = house(0), s = strings(h.p, h.a, h.i, 1, () => false), n = s.upto[3]; expect(n).toBeGreaterThan(50); expect(n).toBeLessThan(70); // 40 m of edge
    for (let k = 0; k < n; k++) { const [x, y, z] = [s.at[k * 4] / 16, s.at[k * 4 + 1] / 16, s.at[k * 4 + 2] / 16]; expect(y).toBeCloseTo(5.125, 1); expect(Math.max(Math.abs(x), Math.abs(z))).toBeCloseTo(5, 0); }
    expect(s.upto[0]).toBeLessThan(s.upto[1]); expect(s.upto[0]).toBeGreaterThan(3);
  });
  it('throw every colour of a set on the ground, though only each fourth bulb does (SPILL in lightmap.ts)', () => {
    const h = house(0, 0, 100), few = strings(h.p, h.a, h.i, 1, () => false), k = Array.from({ length: few.upto[1] }, (_, n) => few.at[n * 4 + 3] % 128); expect(k.every((n) => n % 4 === 0)).toBe(true); expect(new Set(k.map((n) => (n / 4) % 4)).size).toBe(4);
  });
  it('hang on the share of the houses asked for, never on works and bridges, and on every building of a fully lit place', () => {
    const h = house(0, 0, 100), none = strings(h.p, h.a, h.i, 0, () => false), all = strings(h.p, h.a, h.i, 0, () => true); expect(none.upto[3]).toBe(0); expect(all.upto[3]).toBeGreaterThan(50); expect(Math.max(...[...all.at].filter((_, k) => k % 4 === 3))).toBeLessThan(0);
    const w = house(0, 8); expect(strings(w.p, w.a, w.i, 1, () => true).upto[3]).toBe(0);
    let lit = 0; for (let r = 0; r < 256; r++) { const q = house(0, 0, r); if (strings(q.p, q.a, q.i, 0.4, () => false).upto[3]) lit++; } expect(lit / 256).toBeCloseTo(0.4, 1);
  });
});
describe('a season chosen with some weather', () => {
  const december = phenology(Date.UTC(2026, 11, 25));
  it('keeps its leaves in the rain: a wet summer day in December used to show bare trees', () => { expect(december.leaf).toBeLessThan(0.1); expect(leaves('summer', 'rain', december).leaf).toBe(1); expect(leaves('autumn', 'fog', december).autumn).toBe(1); });
  it('is today\'s when none is chosen, and bare for snow alone', () => { expect(leaves(null, 'rain', december)).toBe(december); expect(leaves(null, 'snow', phenology(Date.UTC(2026, 6, 1))).leaf).toBe(0); });
});
describe('a fully lit place', () => {
  it('has mixed strings on its shops and one colour to a tower, as the photographs of the Plaza show', () => {
    const odd = (tall: number) => { const h = house(0, 1, 100); for (let k = 2; k < h.a.length; k += 4) h.a[k] = tall; const s = strings(h.p, h.a, h.i, 0, () => true); return new Set([...s.at].filter((_, k) => k % 4 === 3).map((w) => Math.floor((w + 32768) / 128) % 2)); };
    expect([...odd(8)]).toEqual([0]); expect([...odd(30)]).toEqual([1]);
  });
});
describe('lights on trees', () => {
  const lit = { at: new Int16Array([0, 80, 0, 5 * 128, 160, 80, 0, 5 * 128 + 1]), upto: [2, 2, 2, 2] as [number, number, number, number] }, tree = (x: number, h: number) => [x * 16, 0, 0, h * 10];
  it('go on trees beside a lit house, in its colours, and on no others', () => {
    const s = wound(new Int16Array([...tree(14, 5), ...tree(40, 5)]), undefined, lit, 1); expect(s.upto[3]).toBeGreaterThan(20);
    for (let k = 0; k < s.upto[3]; k++) { expect(Math.abs(s.at[k * 4] / 16 - 14)).toBeLessThan(2.5); expect(s.at[k * 4 + 3] >> 7).toBe(5); }
    expect(wound(new Int16Array(tree(14, 5)), undefined, lit, 0).upto[3]).toBe(0);
  });
  it('wrap the crown of a small tree and only the trunk of a tall one, which nobody climbs', () => {
    const top = (h: number) => { const s = wound(new Int16Array(tree(14, h)), undefined, lit, 1); return Math.max(...[...s.at].filter((_, k) => k % 4 === 1)) / 16; }; expect(top(5)).toBeGreaterThan(4); expect(top(16)).toBeLessThan(8);
  });
  it('reach the top of a wide tree without running out of bulbs', () => { const s = wound(new Int16Array(tree(14, 7)), new Uint8Array([60]), lit, 1); expect(s.upto[3]).toBeLessThan(200); expect(Math.max(...[...s.at].filter((_, k) => k % 4 === 1)) / 16).toBeGreaterThan(6.4); });
  it('leave a place alone where every building is lit, as its trees are not known to be', () => { const all = { at: new Int16Array([0, 80, 0, 5 * 128 - 32768]), upto: [1, 1, 1, 1] as [number, number, number, number] }; expect(wound(new Int16Array(tree(3, 5)), undefined, all, 1).upto[3]).toBe(0); });
});

describe('what holiday lights do', () => {
  it('leaves no show out, and keeps a good part steady', () => {
    const n = new Map<string, number>(); for (let h = 0; h < 256; h++) { const s = SHOWS.find((x) => showOf(h) < x[1])![0]; n.set(s, (n.get(s) ?? 0) + 1); }
    for (const [name] of SHOWS) expect(n.get(name) ?? 0, name).toBeGreaterThan(6); expect(n.get('steady')! / 256).toBeCloseTo(SHOWS[0][1], 1); expect(SHOWS.at(-1)![1]).toBe(1);
  });
  it('gives houses that share a lot numbers of their own, so that they do not play in step, and one house a single number', () => {
    const side = (x: number, z: number) => [{ x, z: z - 5, long: 12, lot: 7 }, { x: x + 6, z, long: 10, lot: 7 }, { x, z: z + 5, long: 12, lot: 7 }, { x: x - 6, z, long: 10, lot: 7 }], n = houses(Array.from({ length: 40 }, (_, k) => side(k * 60, 0)).flat());
    for (let k = 0; k < 40; k++) expect(new Set(n.slice(k * 4, k * 4 + 4)).size).toBe(1); expect(new Set(n).size).toBeGreaterThan(30);
  });
});
