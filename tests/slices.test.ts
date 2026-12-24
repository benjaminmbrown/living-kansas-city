import { describe, expect, it } from 'vitest';
import { Walk } from '../web/src/live/slices.ts';

describe('a long walk in short steps', () => {
  it('stops when its time is up, then carries on where it was, visiting each thing once', () => {
    let t = 0; const seen: number[] = [], w = new Walk(Array.from({ length: 1000 }, (_, i) => i), (n) => { seen.push(n); t += 0.1; }, () => t);
    let steps = 1; while (!w.step(10)) { expect(seen.length).toBeLessThanOrEqual(steps * 128); steps++; }
    expect(steps).toBeGreaterThan(5); expect(seen).toEqual(Array.from({ length: 1000 }, (_, i) => i));
  });
  it('always gets somewhere, even with no time to spare, and ends at once with nothing to do', () => {
    let n = 0; const w = new Walk(Array(100).fill(0), () => n++, () => 0); expect(w.step(0)).toBe(false); expect(n).toBeGreaterThan(0);
    expect(new Walk([], () => { throw new Error('nothing to visit'); }).step(5)).toBe(true);
  });
  it('takes in things that arrive during the walk', () => {
    const m = new Map([[1, 'a'], [2, 'b']]), seen: string[] = [], w = new Walk(m.values(), (v) => { seen.push(v); if (v === 'a') { m.set(3, 'c'); m.delete(2); } }, () => 0); w.step(1); expect(seen).toEqual(['a', 'c']);
  });
});
