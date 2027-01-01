import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clip, NAMES, RATE } from '../web/src/sound/clips.ts';
import { fold, FOLD, KINDS, PAD, recorded, SOURCES } from '../web/src/sound/rec.ts';
import { type Air, carries, type Ear, hear, SONG, type Thing } from '../web/src/sound/scene.ts';

const rms = (s: Float32Array, a = 0, b = s.length) => { let m = 0; for (let i = a; i < b; i++) m += s[i] * s[i]; return Math.sqrt(m / (b - a)); };
/** how strong one pitch is */ const tone = (s: Float32Array, hz: number, a: number, n: number) => { let x = 0, y = 0; for (let i = 0; i < n; i++) { const p = (2 * Math.PI * hz * i) / RATE; x += s[a + i] * Math.cos(p); y += s[a + i] * Math.sin(p); } return Math.hypot(x, y) / n; };
const LOOPS = ['race', 'diesel', 'roll', 'chain', 'band', 'bell', 'buggy'];
describe('the sounds themselves', () => {
  const all = new Map(NAMES.map((n) => [n, clip(n)]));
  it('are all there: neither silent nor clipped nor broken', () => { for (const [n, s] of all) { expect(s.every(Number.isFinite), n).toBe(true); const peak = s.reduce((m, v) => Math.max(m, Math.abs(v)), 0); expect(peak, n).toBeCloseTo(0.9, 2); expect(rms(s), n).toBeGreaterThan(0.008); expect(Math.abs(s.reduce((a, v) => a + v, 0) / s.length), n + ' leans to one side').toBeLessThan(0.05); } }, 60000);
  it('loop without a click: the step from the end to the start is like any other', () => { for (const n of LOOPS) { const s = all.get(n)!; let big = 0; for (let i = 1; i < s.length; i++) big = Math.max(big, Math.abs(s[i] - s[i - 1])); expect(Math.abs(s[0] - s[s.length - 1]), n).toBeLessThanOrEqual(big); } });
  it('end in silence when they are not loops, or each would end in a click', () => { for (const n of ['bang', 'hammer', 'saw', 'clank', 'drill', 'nails']) { const s = all.get(n)!; expect(Math.abs(s[s.length - 1]), n).toBeLessThan(0.03); } });
  it('differ from one of a kind to the next, so that a site has more than one hammer', () => { const a = clip('hammer1'), b = clip('hammer2'); /* one may last longer */ expect(rms(Float32Array.from({ length: Math.max(a.length, b.length) }, (_, i) => (a[i] ?? 0) - (b[i] ?? 0)))).toBeGreaterThan(0.05); });
  it('never ring like a bell on a building site: every pitch dies within a sixth of a second of a blow', () => { for (const n of ['hammer', 'clank']) for (let k = 0; k < 14; k++) { const s = clip(n + k), top = Math.max(rms(s, 0, 1200), 1e-6); let quiet = 0; for (let i = 0; i + 480 < s.length; i += 480) if (rms(s, i, i + 480) < top * 0.06) quiet++; expect(quiet, n + k).toBeGreaterThan(3); } for (let k = 0; k < 12; k++) { const s = clip('bang' + k); for (let f = 150; f < 4000; f *= 1.03) expect(tone(s, f, 26000, 4000)).toBeLessThan(0.02); } });
  it('have no sound for a name that is none', () => { expect(() => clip('moon')).toThrow(); });
});
describe('what one hears from where one is', () => {
  const ear = (d: number): Ear => ({ x: 0, y: d, z: 0, h: d, az: 0 }), air: Air = { day: 1, wind: 3, rain: 0, snow: 0, temp: 20, green: 0 }, at = (kind: Thing['kind'], more: Partial<Thing> = {}): Thing => ({ id: 'a', kind, x: 0, y: 0, z: 0, own: 0.5, ...more });
  const names = (d: number, t: Thing, a = air) => { const h = hear(ear(d), [t], a); return new Set([...h.loops, ...h.shots].map((l) => l.clip.replace(/\d/g, ''))); };
  it('brings out more the closer one comes: bangs from afar, voices only from close by', () => { expect(names(2500, at('site')).has('bang')).toBe(true); expect(names(1200, at('site')).has('words')).toBe(false); expect(names(60, at('site')).has('words')).toBe(true); });
  it('has people scream on the way down and not on the way up', () => { expect(names(200, at('coaster', { v: 25, up: -15 })).has('scream')).toBe(true); expect(names(200, at('coaster', { v: 3, up: 1.5 })).has('scream')).toBe(false); expect(names(200, at('coaster', { v: 3, up: 1.5 })).has('chain')).toBe(true); });
  it('leaves no loop of voices on a building site, as the ear soon knows it by heart', () => { expect(hear(ear(30), [at('site')], air).loops.filter((l) => !['wind', 'hum'].includes(l.clip))).toEqual([]); });
  it('is silent about a train that stands', () => { expect(names(50, at('coaster', { v: 0, up: 0 })).has('roll')).toBe(false); });
  it('raises the pitch of a car that comes and lowers it as it leaves', () => { const r = (near: number) => hear(ear(50), [at('racecar', { v: 70, near })], air).loops.find((l) => l.clip.startsWith('race'))!.rate; expect(r(70)).toBeGreaterThan(r(0) * 1.15); expect(r(-70)).toBeLessThan(r(0) * 0.9); });
  it('plays music at a concert and none at a game, and dulls it behind walls', () => { expect(names(100, at('concert')).has('band')).toBe(true); expect(names(100, at('game')).has('band')).toBe(false); const cut = (indoors: boolean) => hear(ear(100), [at('concert', { indoors })], air).loops.find((l) => l.clip.startsWith('band'))!.cut; expect(cut(true)).toBeLessThan(cut(false) / 4); });
  it('has birds by day, more in a park, crickets on warm nights and neither in the cold dark', () => { const birds = (a: Partial<Air>) => hear(ear(20), [], { ...air, ...a }).shots.find((s) => s.clip === 'bird')?.per ?? 0; expect(birds({ green: 1 })).toBeGreaterThan(birds({}) * 3); expect(birds({ green: 1 })).toBeLessThanOrEqual(1 / 9); expect(birds({ green: 1, temp: -2 })).toBeLessThan(birds({ green: 1 }) / 2); expect(birds({ day: 0 })).toBe(0); const n = (temp: number) => hear(ear(20), [], { ...air, day: 0, temp, green: 1 }).loops.some((l) => l.clip === 'cricket'); expect(n(22)).toBe(true); expect(n(0)).toBe(false); });
  /** Ben, December 2026: "bird sounds seem way too loud". Each one rang out as if at one's ear, at 0.26; how loud the clips are themselves is set by `rms` in recordings.json. */
  it('keeps birds in the background: most of them far off, soft and dull', () => { const b = hear(ear(20), [], { ...air, green: 1 }).shots.filter((s) => s.clip === 'bird'), near = Math.max(...b.map((s) => s.gain)), far = b.reduce((a, s) => (s.gain < a.gain ? s : a)); expect(near).toBeLessThan(0.08); expect(far.gain).toBeLessThan(near / 2); expect(far.cut).toBeLessThan(5000); expect(far.per).toBeGreaterThan(b.reduce((n, s) => n + s.per, 0) / 2); expect(SONG.reduce((n, s) => n + s[0], 0)).toBeCloseTo(0.1); });
  it('gets louder with the wind', () => { const w = (wind: number) => hear(ear(20), [], { ...air, wind }).loops.find((l) => l.clip === 'wind')!.gain; expect(w(15)).toBeGreaterThan(w(3) * 2); });
  it('puts what is on the right in the right ear, also when one has turned round', () => { const p = (az: number) => hear({ ...ear(10), az }, [at('play', { x: 80 })], air).loops[0].pan; expect(p(0)).toBeGreaterThan(0.3); expect(p(Math.PI)).toBeLessThan(-0.3); });
  it('keeps a big building site from drowning the park beside it', () => { const l = Array.from({ length: 60 }, (_, i) => at('machine', { id: 'm' + i, x: 200 + i })); expect(hear(ear(40), l, { ...air, green: 1 }).loops.filter((q) => q.clip.startsWith('diesel')).length).toBeLessThanOrEqual(5); });
  it('never plays more than a phone can carry', () => { const l = Array.from({ length: 80 }, (_, i) => at('racecar', { id: 'r' + i, v: 70, x: i })); expect(hear(ear(30), l, air).loops.length).toBeLessThanOrEqual(26); });
  it('fades with distance and never grows', () => { let last = 1; for (let d = 0; d < 5000; d += 50) { const c = carries(d, 300); expect(c).toBeLessThanOrEqual(last); last = c; } });
});

describe('A fountain', () => {
  const e = (d: number): Ear => ({ x: d, y: 0, z: 0, h: 2, az: 0 }), air: Air = { day: 1, wind: 3, rain: 0, snow: 0, temp: 20, green: 0 }, water = (id: number): Thing => ({ id: 'water' + id, kind: 'fountain', x: 0, y: 0, z: 0, own: id * 0.13 });
  const loud = (d: number) => hear(e(d), [water(1)], air).loops.find((l) => l.clip === 'splash')?.gain ?? 0;
  it('is heard beside it, faintly at the end of the block and no longer half a kilometre off', () => { expect(loud(5)).toBeGreaterThan(0.25); expect(loud(120)).toBeLessThan(0.08); expect(loud(120)).toBeGreaterThan(0.02); expect(loud(600)).toBe(0); });
  it('stays one of a few where a plaza has many', () => { expect(hear(e(5), [1, 2, 3, 4, 5, 6].map(water), air).loops.filter((l) => l.clip === 'splash')).toHaveLength(3); });
});

/** Other people's work is played here, so a clip without a maker, a page and a licence that allows it must not get in; and computed voices sounded false, so none may come back. */
describe('the recordings', () => {
  const dir = new URL('../web/src/sound/rec/', import.meta.url), files = readdirSync(dir).filter((f) => f.endsWith('.mp3')), used = new Set(Object.values(KINDS).flatMap((k) => (k as unknown as { takes: [string, ...unknown[]][][] }).takes.flat().map((l) => l[0])));
  it('have a file for every name that can be asked for, and no file besides', () => { const want = Object.entries(KINDS).flatMap(([k, q]) => Array.from({ length: q.n }, (_, i) => `${k}${i}.mp3`)); expect(files.sort()).toEqual(want.sort()); for (const f of files) { const b = readFileSync(new URL(f, dir)); expect(b.length, f).toBeGreaterThan(8000); expect(b.length, f).toBeLessThan(300000); } });
  it('are free to change and to use on a site with sponsors, and name their maker and page', () => { for (const [k, s] of Object.entries(SOURCES)) { expect(s.licence, k).toMatch(/^(Public domain|CC0( 1\.0)?|CC BY(-SA)? [234]\.0)$/); expect(s.by.trim().length, k).toBeGreaterThan(1); expect(s.page, k).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/); if (/^CC BY/.test(s.licence)) expect(s.terms, k).toMatch(/^https:\/\/creativecommons\.org\/licenses\//); } });
  it('are all credited, and nobody is credited whose work is not in use', () => { expect([...used].sort()).toEqual(Object.keys(SOURCES).sort()); });
  it('stand in for every voice: none is worked out any more', () => { for (const k of ['murmur', 'kids', 'crowd', 'cheer', 'clap', 'laugh', 'scream', 'words', 'bravo', 'drive', 'putt', 'wind', 'rain', 'hum', 'cricket', 'splash', 'bird']) { expect(recorded(k), k).not.toBeNull(); expect(NAMES, k).not.toContain(k); } expect(recorded('hammer3')).toBeNull(); });
  it('answer to any number with one that is there', () => { expect(recorded('laugh' + (KINDS.laugh.n + 1))).toEqual({ file: 'laugh1', loop: false }); expect(recorded('hum')).toEqual({ file: 'hum0', loop: true }); });
  it('are laid over each other in a crowd, so that no sentence can be followed', () => { for (const k of ['murmur']) for (const t of (KINDS[k] as unknown as { takes: unknown[][] }).takes) expect(t.length, k).toBeGreaterThanOrEqual(3); });
  it('go round without a seam, and as loud at the seam as elsewhere', () => {
    const rate = 32000, n = Math.round((10 + FOLD + 2 * PAD) * rate), r = (() => { let a = 7; return () => ((a = (a * 16807) % 2147483647) / 2147483647) * 2 - 1; })(), hiss = Float32Array.from({ length: n }, () => r() * 0.5), slow = Float32Array.from({ length: n }, (_, i) => Math.sin(i / 700) * 0.5);
    const o = fold(slow, rate); expect(o.length).toBe(10 * rate); let step = 0; for (let i = 1; i < o.length; i++) step = Math.max(step, Math.abs(o[i] - o[i - 1])); expect(Math.abs(o[0] - o[o.length - 1])).toBeLessThanOrEqual(step * 1.01);
    const h = fold(hiss, rate), all = rms(h); for (let t = 0; t < FOLD; t += 0.25) expect(rms(h, t * rate, (t + 0.25) * rate) / all).toBeCloseTo(1, 1);
  });
  it('differ between two places near each other', () => { const air: Air = { day: 1, wind: 3, rain: 0, snow: 0, temp: 20, green: 0 }, e: Ear = { x: 0, y: 2, z: 0, h: 2, az: 0 }, k = (own: number) => hear(e, [{ id: 'a', kind: 'play', x: 0, y: 0, z: 0, own }], air).loops.find((l) => l.clip.startsWith('kids'))!.clip; expect(k(0.1)).not.toBe(k(0.9)); expect(recorded(k(1))!.file).toBe(k(1)); });
});
