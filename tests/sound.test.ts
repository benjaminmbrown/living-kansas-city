import { describe, expect, it } from 'vitest';
import { BIRDS, clip, NAMES, RATE } from '../web/src/sound/clips.ts';
import { type Air, carries, type Ear, hear, type Thing } from '../web/src/sound/scene.ts';

const rms = (s: Float32Array, a = 0, b = s.length) => { let m = 0; for (let i = a; i < b; i++) m += s[i] * s[i]; return Math.sqrt(m / (b - a)); };
/** how strong one pitch is */ const tone = (s: Float32Array, hz: number, a: number, n: number) => { let x = 0, y = 0; for (let i = 0; i < n; i++) { const p = (2 * Math.PI * hz * i) / RATE; x += s[a + i] * Math.cos(p); y += s[a + i] * Math.sin(p); } return Math.hypot(x, y) / n; };
const LOOPS = ['kids', 'murmur', 'crew', 'crowd', 'race', 'diesel', 'roll', 'chain', 'wind', 'rain', 'hum', 'cricket', 'band'];
describe('the sounds themselves', () => {
  const all = new Map(NAMES.map((n) => [n, clip(n)]));
  it('are all there: neither silent nor clipped nor broken', () => { for (const [n, s] of all) { expect(s.every(Number.isFinite), n).toBe(true); const peak = s.reduce((m, v) => Math.max(m, Math.abs(v)), 0); expect(peak, n).toBeCloseTo(0.9, 2); expect(rms(s), n).toBeGreaterThan(0.008); expect(Math.abs(s.reduce((a, v) => a + v, 0) / s.length), n + ' leans to one side').toBeLessThan(0.05); } }, 60000);
  it('loop without a click: the step from the end to the start is like any other', () => { for (const n of LOOPS) { const s = all.get(n)!; let big = 0; for (let i = 1; i < s.length; i++) big = Math.max(big, Math.abs(s[i] - s[i - 1])); expect(Math.abs(s[0] - s[s.length - 1]), n).toBeLessThanOrEqual(big); } });
  it('end in silence when they are not loops, or each would end in a click', () => { for (const n of ['scream', 'laugh', 'bang', 'hammer', 'saw', 'bird', 'cheer', 'clap', 'beep']) { const s = all.get(n)!; expect(Math.abs(s[s.length - 1]), n).toBeLessThan(0.03); } });
  it('differ from one of a kind to the next, so that a crowd is not one person', () => { const a = clip('scream1'), b = clip('scream2'); expect(rms(a.map((v, i) => v - b[i]))).toBeGreaterThan(0.05); });
  it('beep at the pitch of a truck backing up', () => { const s = all.get('beep')!; expect(tone(s, 1180, 2400, 4800)).toBeGreaterThan(20 * tone(s, 900, 2400, 4800)); });
  it('have ten birds, and no sound for a name that is none', () => { for (let k = 0; k < BIRDS; k++) expect(rms(clip('bird' + k))).toBeGreaterThan(0.01); expect(() => clip('moon')).toThrow(); });
});
describe('what one hears from where one is', () => {
  const ear = (d: number): Ear => ({ x: 0, y: d, z: 0, h: d, az: 0 }), air: Air = { day: 1, wind: 3, rain: 0, snow: 0, temp: 20, green: 0 }, at = (kind: Thing['kind'], more: Partial<Thing> = {}): Thing => ({ id: 'a', kind, x: 0, y: 0, z: 0, own: 0.5, ...more });
  const names = (d: number, t: Thing, a = air) => { const h = hear(ear(d), [t], a); return new Set([...h.loops, ...h.shots].map((l) => l.clip.replace(/\d/g, ''))); };
  it('brings out more the closer one comes: bangs from afar, voices only from close by', () => { expect(names(2500, at('site')).has('bang')).toBe(true); expect(names(1200, at('site')).has('crew')).toBe(false); expect(names(60, at('site')).has('crew')).toBe(true); });
  it('has people scream on the way down and not on the way up', () => { expect(names(200, at('coaster', { v: 25, up: -15 })).has('scream')).toBe(true); expect(names(200, at('coaster', { v: 3, up: 1.5 })).has('scream')).toBe(false); expect(names(200, at('coaster', { v: 3, up: 1.5 })).has('chain')).toBe(true); });
  it('is silent about a train that stands', () => { expect(names(50, at('coaster', { v: 0, up: 0 })).has('roll')).toBe(false); });
  it('raises the pitch of a car that comes and lowers it as it leaves', () => { const r = (near: number) => hear(ear(50), [at('racecar', { v: 70, near })], air).loops.find((l) => l.clip.startsWith('race'))!.rate; expect(r(70)).toBeGreaterThan(r(0) * 1.15); expect(r(-70)).toBeLessThan(r(0) * 0.9); });
  it('plays music at a concert and none at a game, and dulls it behind walls', () => { expect(names(100, at('concert')).has('band')).toBe(true); expect(names(100, at('game')).has('band')).toBe(false); const cut = (indoors: boolean) => hear(ear(100), [at('concert', { indoors })], air).loops.find((l) => l.clip.startsWith('band'))!.cut; expect(cut(true)).toBeLessThan(cut(false) / 4); });
  it('has birds by day, more in a park, crickets on warm nights and neither in the cold dark', () => { const birds = (a: Partial<Air>) => hear(ear(20), [], { ...air, ...a }).shots.find((s) => s.clip === 'bird')?.per ?? 0; expect(birds({ green: 1 })).toBeGreaterThan(birds({}) * 3); expect(birds({ day: 0 })).toBe(0); const n = (temp: number) => hear(ear(20), [], { ...air, day: 0, temp, green: 1 }).loops.some((l) => l.clip === 'cricket'); expect(n(22)).toBe(true); expect(n(0)).toBe(false); });
  it('gets louder with the wind', () => { const w = (wind: number) => hear(ear(20), [], { ...air, wind }).loops.find((l) => l.clip === 'wind')!.gain; expect(w(15)).toBeGreaterThan(w(3) * 2); });
  it('puts what is on the right in the right ear, also when one has turned round', () => { const p = (az: number) => hear({ ...ear(10), az }, [at('play', { x: 80 })], air).loops[0].pan; expect(p(0)).toBeGreaterThan(0.3); expect(p(Math.PI)).toBeLessThan(-0.3); });
  it('keeps a big building site from drowning the park beside it', () => { const l = Array.from({ length: 60 }, (_, i) => at('machine', { id: 'm' + i, x: 200 + i })); expect(hear(ear(40), l, { ...air, green: 1 }).loops.filter((q) => q.clip.startsWith('diesel')).length).toBeLessThanOrEqual(5); });
  it('never plays more than a phone can carry', () => { const l = Array.from({ length: 80 }, (_, i) => at('racecar', { id: 'r' + i, v: 70, x: i })); expect(hear(ear(30), l, air).loops.length).toBeLessThanOrEqual(26); });
  it('fades with distance and never grows', () => { let last = 1; for (let d = 0; d < 5000; d += 50) { const c = carries(d, 300); expect(c).toBeLessThanOrEqual(last); last = c; } });
});
