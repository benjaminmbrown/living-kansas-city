import { describe, expect, it } from 'vitest';
import { Ribbons } from '../web/src/live/ribbons.ts';

/** Every half minute 5,103 trails and fields were laid over the land again, unchanged: 90 ms on a fast computer, half a second on a slow one. */
const cols = new Map<number, { hex: number }>(), col = (n: number) => cols.get(n) ?? cols.set(n, { hex: n }).get(n)!, path = (n: number): [number, number][] => [[n, 0], [n, 1], [n + 1, 1], [n, 0]];
const make = () => { let laid = 0; const r = new Ribbons<ReturnType<typeof col>>((p) => { laid++; return p.map(([a, b]) => [b, 0, a]); }); return { r, laid: () => laid }; };
describe('trails kept from one redraw to the next', () => {
  it('nothing new: no line is laid again and nothing is drawn again', () => { const { r, laid } = make(), a = path(1), b = path(2), land = {};
    r.begin(land); r.add(a, col(1)); r.add(b, col(2)); expect(r.changed()).toHaveLength(2); r.begin(land); r.add(a, col(1)); r.add(b, col(2)); expect(r.changed()).toBeNull(); expect(laid()).toBe(2); });
  it('a line that comes, goes or changes colour is drawn', () => { const { r, laid } = make(), a = path(1), b = path(2), land = {}; const go = (...l: [any, number][]) => { r.begin(land); for (const [p, c] of l) r.add(p, col(c)); return r.changed()?.length ?? null; };
    expect(go([a, 1])).toBe(1); expect(go([a, 1], [b, 1])).toBe(2); expect(go([b, 1])).toBe(1); expect(go([b, 9])).toBe(1); expect(go([b, 9])).toBeNull(); expect(laid()).toBe(2); });
  it('a layer switched off leaves nothing behind', () => { const { r } = make(), land = {}; r.begin(land); r.add(path(1), col(1)); r.changed(); r.begin(land); expect(r.changed()).toEqual([]); });
  it('when the finer land arrives, the lines are laid on it', () => { const { r, laid } = make(), a = path(1); r.begin({}); r.add(a, col(1)); r.changed(); r.begin({}); r.add(a, col(1)); expect(r.changed()).toHaveLength(1); expect(laid()).toBe(2); });
  it('a quiet line can be found and lit, but is not drawn', () => { const { r } = make(); r.begin(1); expect(r.add(path(1), col(1), true).closed).toBe(true); expect(r.changed()).toEqual([]); });
});
