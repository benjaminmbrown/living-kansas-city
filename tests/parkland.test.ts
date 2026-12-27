import { describe, expect, it } from 'vitest';
import { enrich } from '../web/src/engine/listings.ts';
import { Kit } from '../web/src/live/pitches.ts';
import { piece, playName, playRows, type PlayRow } from '../web/src/live/parkland.ts';
import { fence } from '../web/src/live/zoo.ts';

const heights = (k: Kit) => { const y = k.pos.filter((_, i) => i % 3 === 1); return [Math.min(...y), Math.max(...y)]; };
describe('what stands in parks', () => {
  it('sets every piece of a playground on the ground it is on, whatever its height', () => {
    for (let k = 0; k < 8; k++) { const kit = new Kit(); piece(kit, k, 100, -50, 35, k, () => 240); const [lo, hi] = heights(kit); expect(lo, `piece ${k}`).toBeGreaterThan(239); expect(lo).toBeLessThan(240.3); expect(hi).toBeGreaterThan(240.2); expect(hi).toBeLessThan(246); expect(kit.pos.every(Number.isFinite)).toBe(true); }
  });
  it('says on the card when the equipment is only a usual set', () => {
    const guess: PlayRow = [5, 0, 20260302, '', 400, 0, 0, 0, 0, 1, 50, 0, 0, 1, 90, 0, 0], sure: PlayRow = [5, 1, 20260302, 'Oak Playground', 400, 1, 50, 0, 0, 1, 90, 0, 0];
    expect(playRows(guess, false).some(([k]) => k === 'Equipment')).toBe(false); expect(playRows(guess, false).find(([k]) => k === 'Drawing')![1]).toContain('usual set');
    expect(playRows(sure, false)).toContainEqual(['Equipment', 'Swings (2)']); expect(playName(sure)).toBe('Oak Playground'); expect(playName(guess)).toBe('Playground'); for (const r of [guess, sure]) expect(playRows(r, true).at(-1)).toEqual(['Last updated', 'March 2, 2026, on OpenStreetMap']);
  });
  it('gives a fence the height the map has, and the usual one without', () => { const top = (t?: number) => { const k = new Kit(); fence(k, 0, [[0, 0], [9, 0]], () => 10, t); return heights(k)[1]; }; expect(top(1.2)).toBeCloseTo(11.2, 1); expect(top()).toBeCloseTo(12.2, 1); });
  it('opens a shelter under a roof that keeps its slopes', () => {
    // a building 4 m to the eaves and 5.5 m to the ridge, on ground at 100 m: the walls go, the ridge stays 1.5 m over the eaves
    const row = (x: number, h: number) => [x * 16, (100 + h) * 16, 0, h * 8], make = () => ({ p: new Int16Array([...row(1, -4), ...row(2, 4), ...row(3, 5.5)]), a: new Uint8Array(12) }), ring = [0, -5, 9, -5, 9, 5, 0, 5], up = (s: { p: Int16Array }) => [1, 5, 9].map((i) => s.p[i] / 16 - 100);
    const s = make(); enrich(s, { looks: [{ ring, open: 3, pitch: 1 }] }); expect(up(s)[0]).toBeCloseTo(2.7, 1); expect(up(s)[1]).toBeCloseTo(3, 1); expect(up(s)[2]).toBeCloseTo(4.5, 1);
    const f = make(); enrich(f, { looks: [{ ring, open: 3 }] }); expect(up(f)[2]).toBeCloseTo(3, 1);
  });
});
