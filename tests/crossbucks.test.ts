import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import type { Lanes } from '../web/src/engine/roads.ts';
import { type CrossingFile, flash, swing, taken } from '../web/src/live/crossbucks.ts';
import { linesOn } from '../web/src/live/queues.ts';
import { RAIL } from '../web/src/live/signs.ts';
import { Timetable, type TrainFile } from '../web/src/live/trains.ts';
import { road } from './helpers/streets.ts';

const read = <T>(path?: string): T | null => { const u = new URL(`../cities/${CITY.id}/static${path ?? '/none'}`, import.meta.url); return path && existsSync(u) ? (JSON.parse(readFileSync(u, 'utf8')) as T) : null; };
describe('a railroad crossing', () => {
  const f: TrainFile = { asOf: '2026-12-20', period: 5000, lines: [[39000000, -94500000, 30, 0, 100000, 0, 30, 800]], runs: [[0, 100, 900]] }, T = new Timetable(f), at: [number, number][] = [[0, 400]], shut = (sec: number) => taken(T, T.out(5000 + 100 + sec), at);
  it('closes well before the train comes and opens behind its last car', () => {
    const s = T.tracks[0].along(400); let first = 0, last = 0; for (let t = 200; t < 790; t++) if (shut(t)) { first ||= t; last = t; }
    expect(400 - first).toBeGreaterThan(20); expect(400 - first).toBeLessThan(30); for (let t = 200; t < 790; t++) { const r = T.out(5100 + t)[0]; if (r.head >= s && r.head - r.train.length <= s) expect(shut(t), `${t}`).toBe(true); } const r = T.out(5100 + last + 1)[0]; expect(r.head - r.train.length - s).toBeLessThan(30);
  });
  it('has its gate down before the train is there, and no sooner than the lights have warned', () => { let a = 1.48; for (let t = 0; t < 3; t += 0.1) a = swing(a, t, 0.1); expect(a).toBe(1.48); for (let t = 3; t < 16; t += 0.1) a = swing(a, t, 0.1); expect(a).toBe(0); for (let t = 0; t < 12; t += 0.1) a = swing(a, null, 0.1); expect(a).toBe(1.48); });
  it('flashes its two lamps in turn', () => { const l = Array.from({ length: 12 }, (_, k) => flash(k * 0.6 + 0.1, 0)); expect(l).toEqual([0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1]); });
});
describe('the traffic at a railroad crossing', () => {
  const passes = (shut: (t: number) => boolean) => { const at: number[] = []; let now = 0; road([{ s: 600, kind: RAIL, value: 0, shut: () => shut(now) }], 240, (t, _, over) => { now = t; for (const s of over) if (s === 600) at.push(t); }); return at; };
  it('waits while it is closed, and goes on when it opens', () => { const at = passes((t) => t > 90 && t < 170); expect(at.filter((t) => t < 90).length).toBeGreaterThan(4); expect(at.filter((t) => t > 96 && t < 170)).toEqual([]); expect(at.filter((t) => t > 171 && t < 200).length).toBeGreaterThan(5); });
  it('does not slow down for one that is open', () => { let slow = 99; road([{ s: 600, kind: RAIL, value: 0, shut: () => false }], 120, (_, cars) => { for (const c of cars) if (c.x > 0 && c.x < 200) slow = Math.min(slow, c.v); }); expect(slow).toBeGreaterThan(7); });
  it('stops before the signs on its own side only', () => { // a road to the east, z south: those who go east have the signs to the south
    const l = { at: new Float32Array([0, 0, 0, 0, 200, 0, 0, 200]) } as unknown as Lanes, w = { from: 0, to: 2, mat: 31, wide: 32, info: 2, a: 0, b: 200 }, s = [{ x: 95, z: 5, head: Math.PI / 2, kind: RAIL, guess: true, value: 0, shut: () => true }]; const [q] = linesOn(l, w, 1, s, [], 0, 0); expect(q.s).toBeGreaterThan(90); expect(q.s).toBeLessThan(95); expect(q.shut!()).toBe(true); expect(linesOn(l, w, -1, s, [], 0, 0)).toEqual([]);
  });
});
describe('the crossings of the city', () => {
  const f = read<CrossingFile>(CITY.railCrossings), t = read<TrainFile>(CITY.trains);
  it.skipIf(!f || !t)('go by the lines of the trains as they are now', () => {
    expect(f!.places.length).toBeGreaterThan(100); const T = new Timetable(t!); let n = 0; for (const [what, , sides, at] of f!.places) { expect(what).toBeLessThan(3); expect(sides.length).toBeGreaterThan(0); expect(sides.length).toBeLessThan(3); for (const [line, sec] of at) { const tr = T.tracks[line], [x, z] = tr.at(tr.along(sec)); expect(Math.min(...sides.map((s) => Math.hypot(s[0] / 10 - x, s[1] / 10 - z)))).toBeLessThan(45); n++; } } expect(n).toBeGreaterThan(200);
  });
});
