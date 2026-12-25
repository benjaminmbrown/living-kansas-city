import { describe, expect, it } from 'vitest';
import { Districts, within } from '../web/src/live/districts.ts';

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
});
