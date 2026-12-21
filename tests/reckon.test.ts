import { describe, expect, it } from 'vitest';
import { follow, holdFor, predict, turnRate, type Fix, type Flight, type Pose } from '../web/src/live/reckon.ts';
import { score, TRACKS } from './helpers/replay.ts';

const RAD = Math.PI / 180, at = (f: Fix, age: number): Pose => predict(f, age, { x: 0, z: 0, h: 0, v: 0, w: 0 });
const fix = (o: Partial<Fix> = {}): Fix => ({ x: 0, z: 0, v: 90, h: 0, w: 3 * RAD, hold: 10, ...o });
const still = (o: Partial<Flight> = {}): Flight => ({ x: 0, z: 0, h: 0, ux: 0, uz: 0, uh: 0, w: 0, live: false, ...o });

describe('a fix flown on', () => {
  it('goes round the circle its turn rate describes: a standard-rate turn to the right is a quarter done in 30 s', () => {
    const r = 90 / (3 * RAD), p = at(fix({ hold: 30 }), 30); // before the coast matters: hold covers it all
    expect(p.x).toBeCloseTo(r, 3); expect(p.z).toBeCloseTo(-r, 3); expect(p.h / RAD).toBeCloseTo(90, 6);
    expect(at(fix({ hold: 30, w: -3 * RAD }), 30).x).toBeCloseTo(-r, 3);
  });
  it('goes straight north at the reported speed with no turn', () => { const p = at(fix({ w: 0 }), 8); expect(p.x).toBeCloseTo(0, 9); expect(p.z).toBeCloseTo(-720, 6); });
  it('lets a turn die when no report comes, so nothing is spun in circles, and halts the flight', () => {
    const p = at(fix({ w: 6 * RAD, hold: 12 }), 600), q = at(fix({ w: 6 * RAD, hold: 12 }), 30);
    expect(p.h / RAD).toBeLessThan(6 * (12 + 3) + 0.01); expect(p.h / RAD).toBeGreaterThan(80); expect([p.x, p.z, p.v]).toEqual([q.x, q.z, 0]);
    expect(-at(fix({ w: 0 }), 600).z).toBeCloseTo(90 * 25, 6); // 25 s of flight, the engine's old limit
  });
  it('never steps where one part of the rule hands over to the next', () => {
    for (let a = 0.5; a < 32; a += 0.01) { const f = fix({ hold: 7.3 }), p = at(f, a), q = at(f, a + 0.01); expect(Math.hypot(q.x - p.x, q.z - p.z)).toBeLessThan(0.91); expect(Math.abs(q.h - p.h)).toBeLessThan(0.0006); expect(Math.abs(q.v - p.v)).toBeLessThan(0.1); }
  });
});

describe('the turn rate', () => {
  it("is the feed's own when it has one, and otherwise what the last two headings say, across north too", () => {
    expect(turnRate(120, 0, 2 * RAD, { h: 1, dt: 9 }) / RAD).toBeCloseTo(2, 9); expect(turnRate(120, 0, 0, { h: 1, dt: 9 })).toBe(0);
    expect(turnRate(120, 10 * RAD, undefined, { h: 352 * RAD, dt: 9 }) / RAD).toBeCloseTo(2, 9); expect(turnRate(120, 352 * RAD, undefined, { h: 10 * RAD, dt: 9 }) / RAD).toBeCloseTo(-2, 9);
  });
  it('stays within what an airliner banks to: tighter when slow, gentle at cruise', () => {
    expect(turnRate(60, 0, 20 * RAD) / RAD).toBeCloseTo(6, 9); expect(turnRate(230, 0, -20 * RAD) / RAD).toBeCloseTo((-9.81 * Math.tan(35 * RAD)) / 230 / RAD, 9);
  });
  it('is nothing for a taxiing aircraft, a single fix, two far apart, a reversal, or noise', () => {
    expect(turnRate(8, 1, 5 * RAD)).toBe(0); expect(turnRate(120, 1)).toBe(0); expect(turnRate(120, 1, undefined, { h: 0.5, dt: 90 })).toBe(0); expect(turnRate(120, 1, undefined, { h: 0.5, dt: 0.8 })).toBe(0);
    expect(turnRate(120, Math.PI, undefined, { h: 0, dt: 9 })).toBe(0); expect(turnRate(120, 0.3 * RAD, undefined, { h: 0, dt: 9 })).toBe(0); expect(turnRate(120, 1, NaN)).toBe(0);
  });
  it('is trusted for about one wait', () => { expect(holdFor(5)).toBeCloseTo(5.5); expect(holdFor(9)).toBeCloseTo(9.9); expect(holdFor(170)).toBe(12); });
});

describe('meeting a new fix', () => {
  const run = (s: Flight, f: Fix, secs: number, fps = 60, each?: (s: Flight, from: Flight) => void) => { for (let i = 1; i <= secs * fps; i++) { const was = { ...s }; follow(s, f, i / fps, 1 / fps); each?.(s, was); } return s; };
  it('takes up neither position nor speed at a stroke, and closes the gap', () => {
    const s = still({ x: 60, z: -80, uz: -90, live: true }), f = fix({ w: 0 });
    const start = { ...s }; follow(s, f, 1 / 60, 1 / 60); expect(Math.hypot(s.x - start.x, s.z - start.z + 1.5)).toBeLessThan(0.05); expect(Math.hypot(s.ux, s.uz + 90)).toBeLessThan(3);
    run(s, f, 8); expect(Math.hypot(s.x - at(f, 8).x, s.z - at(f, 8).z)).toBeLessThan(1);
  });
  it('slows for a fix far behind instead of backing up', () => {
    const f = fix({ w: 0 }), s = still({ z: -400, uz: -90, live: true }); let least = 99;
    run(s, f, 14, 60, (a, b) => { least = Math.min(least, (b.z - a.z) * 60); }); expect(least).toBeGreaterThan(90 * 0.34); expect(least).toBeLessThan(90 * 0.6); expect(s.z - at(f, 14).z).toBeCloseTo(0, 0);
  });
  it('looks the same at 20 frames a second as at 120', () => {
    const go = (fps: number) => run(still({ x: 60, z: 90, uz: -90, live: true }), fix(), 5, fps), a = go(20), b = go(120); expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(4); expect(Math.abs(a.h - b.h) / RAD).toBeLessThan(2);
  });
  it('absorbs a correction of the clock', () => {
    const f = fix({ w: 0, v: 230 }), s = still(); follow(s, f, 5, 0.016); const z = s.z; follow(s, f, 5.216, 0.016); expect(z - s.z).toBeLessThan(230 * 0.016 * 1.5); expect(z - s.z).toBeGreaterThan(230 * 0.016 * 0.9);
  });
  it('does not pretend to fly across half the city', () => { const s = still({ x: 9000, live: true }); follow(s, fix({ w: 0 }), 1, 0.016); expect([s.x, s.z]).toEqual([expect.closeTo(0, 6), expect.closeTo(-90, 6)]); });
});

/** The point of the work: polled every 9 s, aircraft should look at least as smooth as they did polled every 5 s. */
describe('9 s polling against the old rule at 5 s', () => {
  for (const [name, { truth, miss }] of Object.entries(TRACKS)) {
    const was = score(truth, { mode: 'before', every: 5, miss }), old9 = score(truth, { mode: 'before', every: 9, miss });
    for (const feed of [true, false]) it(`${name}, turn rate ${feed ? 'from the feed' : 'worked out'}`, () => {
      const now = score(truth, { mode: 'after', every: 9, miss, feed });
      expect(now.back).toBe(0);
      if (name.startsWith('straight')) { expect(now.err).toBeLessThan(0.01); expect(now.turn95).toBeLessThan(0.01); return; }
      // the swing in the frame a fix lands, and sliding sideways: better than 5 s was
      expect(now.turn).toBeLessThan(was.turn / 10); expect(now.turn95).toBeLessThan(was.turn95 / 2); expect(now.slip).toBeLessThan(was.slip);
      // the fastest the nose swings: better than the old rule at 9 s. An S-turn, whose reversal no fix foretells, still swings it faster than 5 s did
      expect(now.yaw).toBeLessThan(old9.yaw);
      // where it is: never worse than the old rule at 9 s, and with the feed's turn rate as good as the old rule at 5 s unless fixes go missing
      expect(now.err).toBeLessThan(old9.err); if (feed && !miss) { expect(now.err).toBeLessThan(was.err); expect(now.p95).toBeLessThan(was.p95 * 1.5); }
    });
  }
});
