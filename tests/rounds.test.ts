import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { atWork, drive, DWELL, gone, hop, read, spot, tip, type Round, type RoundRow } from '../web/src/live/rounds.ts';

/** The garbage trucks: each keeps to its streets, stops at every house on them and never jumps, whatever the time. */
const dir = CITY.waste?.rounds ? new URL(`../cities/${CITY.id}/static${CITY.waste.rounds}/`, import.meta.url) : null, has = !!dir && existsSync(dir);
const all: Round[] = has ? readdirSync(dir!).filter((f) => f !== 'index.json').flatMap((f) => (JSON.parse(readFileSync(new URL(f, dir!), 'utf8')) as RoundRow[]).map(read)) : [];
const square = read([0, 0, [1000, 0, 0, 1000, -1000, 0, 0, -1000], [200, 300, 1500]]);
import { inside, net } from '../web/src/live/bare.ts';
describe('bare ground', () => { it('ends at its outline', () => { const r = [0, 0, 100, 0, 100, 60, 0, 60]; expect(inside(r, 50, 30)).toBeCloseTo(30); expect(inside(r, 50, -4)).toBeCloseTo(-4); const { at, idx } = net(r); for (const i of idx) expect(at[i][2]).toBeGreaterThan(-8); expect(idx.length / 6).toBeGreaterThanOrEqual(240); }); });
describe('rounds', () => {
  it('starts and ends a hop at rest, and covers just its length', () => { for (const d of [0.5, 12, 69, 71, 400]) { const T = hop(d); expect(gone(d, 0)).toBe(0); expect(gone(d, T)).toBe(d); let was = 0; for (let t = 0; t <= T; t += T / 50) { const g = gone(d, t); expect(g).toBeGreaterThanOrEqual(was - 1e-6); expect(g).toBeLessThanOrEqual(d + 1e-6); was = g; } } });
  it('stands at each stop, then goes on to the next, and round to the first again', () => {
    expect(square.long).toBeCloseTo(400); for (let i = 0; i < 3; i++) for (const w of [0, DWELL - 0.1]) { const [m, j] = drive(square, square.when[i] + w + 0.01); expect(j).toBe(i); expect(m).toBeCloseTo(square.stop[i], 1); }
    expect(drive(square, square.all - 0.001)[0]).toBeCloseTo(square.stop[0], 0); expect(drive(square, -5)[0]).toBeCloseTo(drive(square, square.all - 5)[0], 3);
  });
  it('puts the cart back before it drives off', () => { expect(tip(0)).toEqual([0, 0]); expect(tip(4.2)).toEqual([1, 1]); expect(tip(DWELL)).toEqual([0, 0]); });
  it('works by day only', () => { expect(atWork(Date.parse('2026-07-01T17:00:00Z'))).toBe(true); expect(atWork(Date.parse('2026-07-01T07:00:00Z'))).toBe(false); });
  it.runIf(has)('has real rounds that close and that a truck can drive without a jump', () => {
    expect(all.length).toBeGreaterThan(200);
    for (const r of all) { const n = r.x.length - 1; expect(Math.hypot(r.x[n] - r.x[0], r.z[n] - r.z[0])).toBeLessThan(1); expect(r.stop.length).toBeGreaterThan(5); for (let i = 1; i < r.stop.length; i++) expect(r.stop[i]).toBeGreaterThanOrEqual(r.stop[i - 1]); }
    for (const r of all.slice(0, 40)) { let was: [number, number] | null = null; for (let t = 0; t < r.all; t += 1) { const p = spot(r, drive(r, t)[0]); if (was) expect(Math.hypot(p[0] - was[0], p[1] - was[1])).toBeLessThan(10); was = p; } }
  });
});
