import { describe, expect, it } from 'vitest';
import { signal, Timetable, type TrainFile } from '../web/src/live/trains.ts';
import { type Air, hear, horn } from '../web/src/sound/scene.ts';
import { clip } from '../web/src/sound/clips.ts';

// a line that runs north at 10 m/s or so and meets one road after 400 seconds
const f: TrainFile = { asOf: '2026-12-28', period: 1000, lines: [[39000000, -94500000, 30, 0, 72000, 0, 30, 800]], runs: [[0, 0, 300]], horns: [[400]] }, T = new Timetable(f), [x, z] = T.tracks[0].at(T.tracks[0].along(400));
describe('a train horn', () => {
  it('blows two long, a short and a long one, and stops when the engine is on the road', () => {
    let s = ''; for (let t = 380; t < 405; t += 0.1) s += signal(t, [400]) ? '#' : '.'; const blows = s.split(/\.+/).filter(Boolean).map((b) => b.length / 10); expect(blows).toHaveLength(4);
    expect(blows[2]).toBeLessThan(1.5); for (const k of [0, 1, 3]) expect(blows[k]).toBeGreaterThan(4); expect(signal(400.2, [400])).toBe(false); expect(signal(385, [])).toBe(false);
  });
  it('is heard later the farther off one is, as sound takes its time', () => {
    const end = (dx: number) => { let last = 0; for (let t = 380; t < 440; t += 0.1) if (T.blowing(t, x + dx, z, 12000).length) last = t; return last; };
    expect(end(0)).toBeCloseTo(400, 0); expect(end(3430)).toBeCloseTo(410, 0);
  });
  it('is not heard out of reach, nor in a city whose crossings are not known', () => { expect(T.blowing(398, x + 9000, z, 5000)).toHaveLength(0); expect(new Timetable({ ...f, horns: undefined }).blowing(398, x, z, 12000)).toHaveLength(0); });
  it('comes nearer with a higher note', () => { expect(T.blowing(396, x, z, 5000)[0].near).toBeGreaterThan(5); });
  it('is loud at the crossing, soft and dull a mile off, faint at five miles and gone at ten, and carries farther by night', () => {
    expect(horn(50, 1).gain).toBeGreaterThan(0.7); const mile = horn(1609, 1); expect(mile.gain).toBeGreaterThan(0.05); expect(mile.gain).toBeLessThan(0.15); expect(mile.cut).toBeLessThan(2500); expect(horn(8000, 1).gain).toBeLessThan(0.012 * 1.5); expect(horn(16000, 0).gain).toBeLessThan(0.012); expect(horn(5000, 0).gain).toBeGreaterThan(horn(5000, 1).gain);
  });
  it('is as loud as at the eye, not as at the spot looked at', () => {
    const air: Air = { day: 1, wind: 2, rain: 0, snow: 0, temp: 15, green: 0 }, at = (eye: number) => hear({ x: 0, y: 2, z: 0, h: 2, az: 0 }, [{ id: 'horn1', kind: 'horn', x: 10, y: 2, z: 0, own: 0.3, near: 0, eye }], air).loops.find((l) => l.clip.startsWith('horn'))?.gain ?? 0;
    expect(at(3000)).toBeLessThan(at(200) / 4); expect(at(20000)).toBe(0);
  });
  it('is a chord that joins its own beginning', () => { const s = clip('horn2'); let step = 0; for (let i = 1; i < s.length; i++) step = Math.max(step, Math.abs(s[i] - s[i - 1])); expect(Math.abs(s[0] - s[s.length - 1])).toBeLessThanOrEqual(step); expect(s.length).toBe(96000); });
});
