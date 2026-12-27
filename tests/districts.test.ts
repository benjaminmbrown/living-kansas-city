import { describe, expect, it } from 'vitest';
import { Districts, borders, drape, within, cover, tinted } from '../web/src/live/districts.ts';

const sq = (a: number, b: number): [number, number][] => [[a, a], [b, a], [b, b], [a, b], [a, a]];
const file = { asOf: '2025-01-02', districts: [{ id: '1', name: 'One', sub: 'x', rows: [], rings: [] }] };
describe('districts', () => {
  it('leaves the hole of a district out of it, so that a click there finds the district that fills the hole', () => {
    const d = { rings: [sq(0, 100), sq(40, 60)], box: [0, 0, 100, 100] as [number, number, number, number] };
    expect([within(d, 10, 10), within(d, 50, 50), within(d, 61, 50), within(d, 101, 50)]).toEqual([true, false, true, false]);
  });
  it('fetches nothing until the layer is switched on, and finds nothing on the ground while it is off', async () => {
    let on = false, asked = 0; const d = new Districts('/x.json', { height: () => 0 }, () => on, async () => { asked++; return file; });
    d.update(5); expect(asked).toBe(0); on = true; d.update(5); d.update(5); await d.load(); expect(asked).toBe(1); expect(d.find('1')!.asOf).toBe('2025-01-02');
    d.list[0].rings = [sq(0, 10)]; d.list[0].box = [0, 0, 10, 10]; expect(d.at(5, 5)?.id).toBe('1'); on = false; expect(d.at(5, 5)).toBeNull();
  });
  it('shows several files as one layer, each district keeping the date of its own file', async () => {
    const d = new Districts(['/a.json', '/b.json'], { height: () => 0 }, () => true, async (u) => (u === '/a.json' ? file : { asOf: '2026-03-04', districts: [{ ...file.districts[0], id: '2' }] }));
    await d.load(); expect(d.list.map((x) => [x.id, x.asOf])).toEqual([['1', '2025-01-02'], ['2', '2026-03-04']]);
  });
  it('draws a border two districts share once, and leaves no part of either undrawn', () => {
    const a = { rings: [sq(0, 10)] }, b = { rings: [[[10, 0], [20, 0], [20, 10], [10, 10], [10, 0]] as [number, number][]] }, l = borders([a, b]);
    const seg = l.flatMap((r) => r.slice(1).map((p, i) => [r[i], p].map(String).sort().join(' '))); expect(seg).toHaveLength(7); expect(new Set(seg).size).toBe(7);
  });
  it('keeps the points where the ground bends, so that a line neither floats over a valley nor cuts through a hill', () => {
    const on = (h: number[]) => drape([0, h[0], 0], h.slice(1).map((y, i): [number, number, number] => [i + 1, y, 0])).map((p) => p[0]);
    expect(on([5, 5, 5, 5, 5])).toEqual([4]); expect(on([0, 10, 20, 30])).toEqual([3]); expect(on([0, 0, 12, 0, 0])).toEqual([1, 2, 3, 4]);
  });
});
describe('the tint over a district', () => {
  const sq = (x: number, z: number, s: number): [number, number, number][] => [[x, 0, z], [x + s, 0, z], [x + s, 0, z + s], [x, 0, z + s], [x, 0, z]];
  const size = (t: [number, number, number][]) => { let a = 0; for (let i = 0; i < t.length; i += 3) a += Math.abs((t[i + 1][0] - t[i][0]) * (t[i + 2][2] - t[i][2]) - (t[i + 2][0] - t[i][0]) * (t[i + 1][2] - t[i][2])) / 2; return a; };
  const covers = (t: [number, number, number][], x: number, z: number) => { for (let i = 0; i < t.length; i += 3) { const s = [0, 1, 2].map((k) => { const a = t[i + k], b = t[i + ((k + 1) % 3)]; return (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]); }); if (s.every((v) => v >= 0) || s.every((v) => v <= 0)) return true; } return false; };
  it('leaves holes bare, tints an island in a hole, and takes separate pieces, in any order and direction', () => {
    const rings = [sq(40, 40, 10), sq(0, 0, 100), [...sq(20, 20, 60)].reverse(), sq(200, 0, 10)], t = cover(rings); expect(size(t)).toBeCloseTo(10000 - 3600 + 100 + 100, 3);
    expect([covers(t, 10, 10), covers(t, 30, 30), covers(t, 45, 45), covers(t, 205, 5), covers(t, 150, 5)]).toEqual([true, false, true, true, false]);
  });
  it('is not upset by a hole that touches the edge at a corner', () => { expect(size(cover([sq(0, 0, 100), [[0, 0, 0], [20, 0, 10], [10, 0, 20], [0, 0, 0]]]))).toBeCloseTo(10000 - 150, 3); });
});

describe('something picked inside larger grounds', () => {
  const sq = (id: string, a: number, b: number) => ({ id, rings: [[[a, a], [b, a], [b, b], [a, b], [a, a]] as [number, number][]], box: [a, a, b, b] as [number, number, number, number] }), park = sq('park', 0, 100), other = sq('other', 200, 300);
  it('leaves the grounds around it without a color, picked or pointed at, so the ride on the card is seen', () => { expect(tinted([park, other], 'park', [50, 50])).toEqual([other]); expect(tinted([park, other], null, [50, 50])).toEqual([other]); expect(tinted([park], 'park', [140, 50])).toEqual([]); });
  it('keeps the color when the grounds themselves are picked', () => { expect(tinted([park, other], 'park', null)).toEqual([park, other]); });
});
