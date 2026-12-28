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
  it('comes from where the front of the train is, however far off one listens', () => {
    for (const dx of [0, 500, 3430]) { const q = T.blowing(396, x + dx, z, 6000)[0], [a, b] = T.tracks[0].at(T.tracks[0].along(396)); expect(q.x).toBeCloseTo(a, 3); expect(q.z).toBeCloseTo(b, 3); expect(T.blowing(401, x + dx, z, 6000)).toHaveLength(0); }
  });
  it('is not alone: the engine is heard at the front and the wheels at the car that is nearest', () => {
    const head = T.tracks[0].along(396), [, back] = T.tracks[0].at(head - 150), list = T.passing(396, x + 20, back, 1500), engine = list.find((q) => q.what === 'engine')!, wheels = list.find((q) => q.what === 'wheels')!;
    expect(engine.z).toBeCloseTo(T.tracks[0].at(head)[1], 3); expect(Math.abs(wheels.z - back)).toBeLessThan(13); expect(wheels.d).toBeLessThan(25); expect(engine.d).toBeGreaterThan(100); expect(T.passing(396, x + 5000, z, 1500)).toHaveLength(0);
  });
  it('and a train is louder the nearer the camera is, on the side where it is', () => {
    const air: Air = { day: 1, wind: 2, rain: 0, snow: 0, temp: 15, green: 0 }, at = (eye: number, x: number) => hear({ x: 0, y: 2, z: 0, h: 2, az: 0, eye: { x: 0, z: 0 } }, [{ id: 'wheels1', kind: 'wheels', x, y: 2, z: 0, own: 0.3, v: 14, eye }], air).loops.find((l) => l.clip === 'roll');
    let last = 9; for (const d of [30, 100, 300, 800]) { const g = at(d, d)!.gain; expect(g).toBeLessThan(last); last = g; } expect(at(5000, 5000)).toBeUndefined(); expect(at(100, 100)!.pan).toBeGreaterThan(0.5); expect(at(100, -100)!.pan).toBeLessThan(-0.5);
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
