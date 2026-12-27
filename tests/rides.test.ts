import { describe, expect, it } from 'vitest';
import { Kit } from '../web/src/live/pitches.ts';
import { type Coaster, course, drop, frame, spot, table, trough, turns } from '../web/src/live/rides.ts';

/** A round track of 100 m across: a station, a lift to 30 m, a fall and a low way home. */
const loop = (look = 0): Coaster => { const p: number[] = [], n = 314; for (let i = 0; i <= n; i++) { const k = i % n, a = (k / n) * Math.PI * 2, h = k < 20 ? 2 : k < 80 ? 2 + ((k - 20) / 60) * 28 : k < 110 ? 30 - ((k - 80) / 30) * 27 : k < 290 ? 3 + 5 * Math.sin((k - 110) / 14) ** 2 : 2; p.push(Math.round(Math.cos(a) * 500), Math.round(Math.sin(a) * 500), Math.round(h * 10)); } return { n: 'A', ring: 1, look, paint: [], made: 0, st: [0, 16], p }; };
const there: Coaster = { n: 'B', ring: 0, look: 0, paint: [], made: 0, st: [55, 75], p: Array.from({ length: 200 }, (_, i) => [i * 10, 0, Math.round(20 + 300 * (Math.abs(i - 100) / 100) ** 3)]).flat() };
const flat = () => 0;
describe('a roller coaster', () => {
  it('is hauled up slowly, falls fast and comes home slowly, as a real one does', () => { const k = course(loop(), flat); expect(k.v[60]).toBeLessThan(4); expect(k.v[112]).toBeGreaterThan(18); expect(k.v[112]).toBeLessThan(Math.sqrt(2 * 9.81 * 29)); expect(k.v[310]).toBeLessThan(6); });
  it('leans into its curves, and stands upright where it is slow', () => { const k = course(loop(), flat), lean = (i: number) => -(k.up[i][0] * k.q[i][0] + k.up[i][2] * k.q[i][2]) / 50; expect(lean(115)).toBeGreaterThan(0.3); expect(Math.abs(lean(50))).toBeLessThan(0.2); for (const u of k.up) expect(Math.hypot(...u)).toBeCloseTo(1); });
  it('follows the ground it stands on', () => { const a = course(loop(), flat), b = course(loop(), () => 40); expect(b.q[90][1] - a.q[90][1]).toBeCloseTo(40); });
  it('goes once round and rests where it began, never back', () => { const c = loop(), k = course(c, flat), w = table(c, k), len = k.s[k.s.length - 1], end = w.t[w.t.length - 1]; let was = -1; for (let t = 0; t <= end; t += 1) { const s = spot(w, t); expect(s).toBeGreaterThanOrEqual(was); was = s; } expect(spot(w, 0)).toBeCloseTo(k.s[k.rest]); expect(spot(w, end)).toBeCloseTo(k.s[k.rest] + len, 1); });
  it('that does not close runs to both ends and back to its station', () => { const k = course(there, flat), w = table(there, k), all = Array.from({ length: 300 }, (_, i) => spot(w, (i / 299) * w.t[w.t.length - 1])); expect(Math.min(...all)).toBeLessThan(25); expect(Math.max(...all)).toBeGreaterThan(k.s[k.s.length - 1] - 25); expect(all[299]).toBeCloseTo(k.s[k.rest], 0); });
  it('stands on the ground, whatever its frame', () => { for (const look of [0, 1, 2, 3]) { const kit = new Kit(), c = loop(look); frame(kit, c, course(c, () => 12), () => 12); const y = kit.pos.filter((_, i) => i % 3 === 1); expect(Math.min(...y)).toBeGreaterThan(10.8); expect(Math.min(...y)).toBeLessThan(12); expect(y.every(Number.isFinite)).toBe(true); expect(kit.nor.every(Number.isFinite)).toBe(true); } });
});
describe('the other rides', () => {
  it('begin and end at rest where they began, so none jumps', () => { expect(turns(0, 5)).toBe(0); expect(turns(99.9, 5) % 1).toBeCloseTo(1, 1); expect(turns(120, 5)).toBe(5); for (let t = 0; t < 100; t++) { const d = turns(t + 1, 5) - turns(t, 5); expect(d).toBeGreaterThanOrEqual(0); expect(d).toBeLessThan(0.075); } for (let t = 0; t < 90; t += 0.1) { expect(drop(t)).toBeGreaterThanOrEqual(0); expect(drop(t)).toBeLessThanOrEqual(1); expect(Math.abs(drop(t + 0.1) - drop(t))).toBeLessThan(0.06); } });
  it('run water down a trough that stands over the ground', () => { const k = new Kit(); trough(k, [0, 90, ...[0, 1, 2, 3, 4, 5, 6, 7, 8].flatMap((i) => [i * 15, 0, 90 - i * 10])], 1, () => 5); const y = k.pos.filter((_, i) => i % 3 === 1); expect(Math.max(...y)).toBeCloseTo(14.5); expect(k.nor.every(Number.isFinite)).toBe(true); });
});
