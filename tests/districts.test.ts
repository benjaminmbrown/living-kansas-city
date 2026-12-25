import { describe, expect, it } from 'vitest';
import { Districts, borders, drape, within } from '../web/src/live/districts.ts';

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
