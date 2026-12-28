import { describe, expect, it } from 'vitest';
import { COME, done, swap, type Swap } from '../web/src/engine/part.ts';
describe('a square of the map', () => {
  it('gives way to its better version little by little, and stands at once when the map opens', () => {
    const all = new Map<string, Swap<string>>(); expect(done(swap(all, 'a', 'plain', 5000, true), 5000)).toBe(1);
    const s = swap(all, 'a', 'full', 6000); expect(s.was).toBe('plain'); expect(done(s, 6000)).toBe(0); expect(done(swap(all, 'a', 'full', 6000 + COME / 2), 6000 + COME / 2)).toBeCloseTo(0.5); expect(done(s, 6000 + COME)).toBe(1);
  });
  it('that comes later starts from nothing, as there is something plainer under it', () => { expect(done(swap(new Map(), 'b', 'full', 9000), 9000)).toBe(0); });
});
