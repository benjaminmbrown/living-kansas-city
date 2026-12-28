import { describe, expect, it } from 'vitest';
import { BEASTS, beast, beastOf } from '../web/src/live/beasts.ts';
import { herdRows, KINDS, type HerdFile } from '../web/src/live/herds.ts';
import { Kit } from '../web/src/live/pitches.ts';
import { fence, inSeason, round, Run, shuttle, steps } from '../web/src/live/zoo.ts';

describe('a zoo', () => {
  it('names every beast, and has each of its shapes stand on the ground', () => {
    BEASTS.forEach((b, i) => {
      const kind = i + 4; expect(KINDS[kind]).toEqual(b.names); expect(beastOf(kind)).toBe(b); expect(b.coats[b.coats.length - 1][1]).toBe(1);
      for (const [coat] of b.coats) { const leg = beast(kind, coat, 'leg').boundingBox!; expect(Math.abs(b.legs[0] + leg.min.y), `${coat} feet`).toBeLessThan(0.12); const body = beast(kind, coat, '').boundingBox!; expect(body.min.y, `${coat} belly`).toBeGreaterThan(-0.05); expect(b.legs[0], `${coat} legs reach the body`).toBeGreaterThan(body.min.y - 0.05); expect(beast(kind, coat, 'head').boundingBox!.min.z).toBeLessThan(0); }
    });
  });
  it('tells on a card that its animals are made up', () => { const f: HerdFile = { asOf: '2026-12-20', towns: ['A Zoo, Somewhere'], herds: [[0, 0, 1, 5, 1, 900, 0, 20250606, [0, 0, 10, 40, 0, 10], 'Giraffes']] }, r = Object.fromEntries(herdRows(f, 0)); expect(r.Animals).toMatch(/^Simulated: 2 giraffes/); expect(r['Last updated']).toBe('June 6, 2025'); expect(r.At).toBe('A Zoo, Somewhere'); });
  it('stands a fence along its line and follows the ground', () => { const k = new Kit(); fence(k, 0, [[0, 0], [9, 0]], (x) => x); expect(k.nidx.length / 6).toBe(3); expect(Math.max(...k.pos.filter((_, i) => i % 3 === 1))).toBeGreaterThan(11); const w = new Kit(); fence(w, 4, [[0, 0], [9, 0]], () => 0); expect(w.nidx).toHaveLength(0); expect(Math.max(...w.pos.filter((_, i) => i % 3 === 1))).toBeCloseTo(1.5); });
  it('knows its season, also one over New Year', () => { expect([331, 401, 1031, 1101].map((d) => inSeason(d, [401, 1031]))).toEqual([false, true, true, false]); expect([1115, 101, 701].map((d) => inSeason(d, [1101, 301]))).toEqual([true, true, false]); expect(inSeason(101)).toBe(true); });
  it('goes round, waits, and comes back', () => { expect(steps([[0, 0], [10, 0]], 5).map((p) => p[2])).toEqual([0, 5, 10]); const r = new Run([[0, 0, 0], [10, 0, 0], [10, 0, 10], [0, 0, 10]], true); expect(r.len).toBe(40); expect(r.at(15)[0]).toEqual([10, 0, 5]); expect(round(5, 40, 2, 10)).toBe(0); expect(round(15, 40, 2, 10)).toBe(10); expect(shuttle(15, 40, 2, 10)).toEqual([10, 1]); expect(shuttle(45, 40, 2, 10)).toEqual([30, -1]); });
});
