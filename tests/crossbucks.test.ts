import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import type { Lanes } from '../web/src/engine/roads.ts';
import { type Hold, spots, type Spot } from '../web/src/live/cars.ts';
import { type CrossingFile, flash, swing, taken } from '../web/src/live/crossbucks.ts';
import { type Line, linesOn } from '../web/src/live/queues.ts';
import { RAIL } from '../web/src/live/signs.ts';
import { Timetable, type TrainFile } from '../web/src/live/trains.ts';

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
  const drive = (shut: (t: number) => boolean, see: (t: number, noses: Map<number, number>) => void) => { let now = 0; const on: Hold['lanes'] = new Map(), lines: Line[] = [{ s: 600, kind: RAIL, value: 0, shut: () => shut(now) }]; for (let k = 0; k < 2400; k++) { now = k * 0.1; const t = 1000 + now, out: Spot[] = []; spots(31, 60, 4, 9, 0, 1000, [0, t * 10, 0], () => 0.8, out, { lines: (d) => (d > 0 ? lines : []), now: t, pace: 10, long: () => 5, lanes: on }); see(now, new Map(out.filter((c) => c.dir > 0).map((c) => [c.seed, c.at + 2.5]))); } };
  const passes = (shut: (t: number) => boolean) => { const at: number[] = []; let was = new Map<number, number>(); drive(shut, (t, is) => { for (const [k, s] of is) { const p = was.get(k); if (p !== undefined && p < 599.9 && s >= 599.9 && s - p < 5) at.push(t); } was = is; }); return at; };
  it('waits while it is closed, and goes on when it opens', () => { const at = passes((t) => t > 60 && t < 140); expect(at.filter((t) => t < 60).length).toBeGreaterThan(5); expect(at.filter((t) => t > 66 && t < 140)).toEqual([]); expect(at.filter((t) => t > 141 && t < 170).length).toBeGreaterThan(5); });
  it('does not slow down for one that is open', () => { const open = passes(() => false).length; let n = 0, was = new Map<number, number>(); const on: Hold['lanes'] = new Map(); for (let k = 0; k < 2400; k++) { const out: Spot[] = []; spots(31, 60, 4, 9, 0, 1000, [0, (1000 + k * 0.1) * 10, 0], () => 0.8, out, { lines: () => [], now: 0, pace: 10, long: () => 5, lanes: on }); const is = new Map(out.filter((c) => c.dir > 0).map((c) => [c.seed, c.at + 2.5])); for (const [i, s] of is) { const p = was.get(i); if (p !== undefined && p < 599.9 && s >= 599.9 && s - p < 5) n++; } was = is; } expect(Math.abs(open - n)).toBeLessThan(4); });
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
