/**
 * Every sound of the city, worked out from numbers: no recording is in here, so there is nothing to download and nobody's work to license. Pure functions from a name to samples between -1 and 1,
 * which the tests can look at and a worker can run. Loops join their own beginning. A name may end in a number, which makes another one of its kind.
 */
export const RATE = 24000;
type Rnd = () => number; type F = (t: number) => number;
export const rng = (s: number): Rnd => { let a = (s * 2654435761) >>> 0 || 1; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const TAU = Math.PI * 2, clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v)), buf = (s: number) => new Float32Array(Math.round(s * RATE));

/** a filter that rings at one pitch */
class Ring { private a = 0; private b = 0; private c = 0; private r = 0; private g = 0; private f = -1;
  constructor(private bw: number) {}
  to(f: number) { if (Math.abs(f - this.f) < 0.5) return; this.f = f; const w = (TAU * clamp(f, 20, RATE * 0.47)) / RATE; this.r = Math.exp((-Math.PI * this.bw) / RATE); this.c = 2 * this.r * Math.cos(w); this.g = (1 - this.r) * Math.sqrt(1 - 2 * this.r * Math.cos(2 * w) + this.r * this.r); }
  go(x: number) { const y = this.g * x + this.c * this.a - this.r * this.r * this.b; this.b = this.a; this.a = y; return y; } }
/** lets the low through */ const low = (hz: number) => { const k = 1 - Math.exp((-TAU * hz) / RATE); let y = 0; return (x: number) => (y += (x - y) * k); };
const high = (hz: number) => { const l = low(hz); return (x: number) => x - l(x); };
const loud = (o: Float32Array, peak = 0.9) => { let m = 0; for (const v of o) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < o.length; i++) o[i] *= peak / m; return o; };
/** adds `c` to `o` from second `at`; past the end it goes on at the beginning, as a loop does */
const lay = (o: Float32Array, c: Float32Array, at: number, g = 1) => { let i = Math.round(at * RATE) % o.length; for (let k = 0; k < c.length; k++) { o[i] += c[k] * g; if (++i === o.length) i = 0; } };
/** noise through a filter, joined to itself by fading its tail over its head */
function noise(s: number, seed: number, filter: (x: number, t: number) => number) { const n = Math.round(s * RATE), m = Math.round(0.5 * RATE), r = rng(seed), o = new Float32Array(n + m); for (let i = 0; i < m; i++) filter(r() * 2 - 1, 0); for (let i = 0; i < n + m; i++) o[i] = filter(r() * 2 - 1, i / RATE); for (let i = 0; i < m; i++) { const u = i / m; o[i] = o[i] * Math.sqrt(u) + o[n + i] * Math.sqrt(1 - u); } return o.slice(0, n); }

// ---- voices: a throat (pulses and breath) and a mouth (four filters)
const VOWEL: Record<string, number[]> = { a: [800, 1250, 2650, 3600], e: [530, 1850, 2550, 3600], i: [300, 2250, 3000, 3700], o: [460, 850, 2500, 3400], u: [330, 900, 2300, 3300], x: [680, 1650, 2500, 3500] }, WIDE = [90, 110, 170, 260], STRONG = [1, 0.7, 0.35, 0.2];
interface Say { s: number; f0: F; /** the mouth at the start and at the end */ v: [string, string]; env: F; breath?: number; /** a cracked voice, 0..1 */ rough?: number; /** 1 for a man, about 1.17 for a woman and 1.35 for a child */ size?: number; seed: number }
export function voice({ s, f0, v, env, breath = 0.08, rough = 0, size = 1, seed }: Say) {
  const o = buf(s), r = rng(seed), R = WIDE.map((w) => new Ring(w * size)), A = VOWEL[v[0]], B = VOWEL[v[1]]; let p = r(), last = 0, jit = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i / RATE, u = t / s; jit += (r() - 0.5 - jit) * 0.004; p += (f0(t) * (1 + jit * 0.5 + Math.sin(t * 34 + seed) * 0.006)) / RATE; if (p >= 1) p -= 1;
    const g = p < 0.62 ? Math.sin((Math.PI * p) / 0.62) ** 2 : 0, x = (g - last) * 5 * (1 - rough * 0.6 * (Math.sin(t * TAU * 63 + jit * 40) > 0 ? 1 : 0)) + (r() * 2 - 1) * breath * (0.4 + g); last = g; let y = 0;
    if (i % 32 === 0) for (let k = 0; k < 4; k++) R[k].to((A[k] + (B[k] - A[k]) * u) * size); for (let k = 0; k < 4; k++) y += R[k].go(x) * STRONG[k]; o[i] = y * env(t);
  }
  return o;
}
const rise = (t: number, s: number, a: number, b: number) => clamp(Math.min(t / a, (s - t) / b), 0, 1);
/** talk without words: a syllable about every fifth of a second, in groups with pauses */
function talk(o: Float32Array, from: number, r: Rnd, size: number, pitch: number, g: number) {
  const K = Object.keys(VOWEL); let t = from; const n = 3 + Math.floor(r() * 7); for (let k = 0; k < n; k++) { const s = 0.09 + r() * 0.16, f = pitch * (1.12 - (0.25 * k) / n + (r() - 0.5) * 0.16), a = K[Math.floor(r() * K.length)], b = K[Math.floor(r() * K.length)]; lay(o, voice({ s, f0: (q) => f * (1 + 0.08 * Math.sin((q / s) * 3)), v: [a, b], env: (q) => rise(q, s, 0.025, 0.05), breath: 0.12, size, seed: Math.floor(r() * 1e6) }), t, g * (0.7 + r() * 0.3)); t += s + 0.02 + (r() < 0.2 ? 0.12 : 0); }
}
/** ha ha ha */
function laugh(seed: number) { const r = rng(seed), kid = r() < 0.6, size = kid ? 1.32 + r() * 0.1 : 1.05 + r() * 0.15, f = kid ? 330 + r() * 160 : 170 + r() * 110, n = 4 + Math.floor(r() * 5), step = 0.17 + r() * 0.05, o = buf(n * step + 0.35); for (let k = 0; k < n; k++) { const s = 0.13, top = f * (1.25 - (0.45 * k) / n); lay(o, voice({ s, f0: (t) => top * (1.08 - t * 1.2), v: ['a', 'x'], env: (t) => rise(t, s, 0.03, 0.06), breath: 0.5, size, seed: seed * 31 + k }), k * step, 1 - (0.5 * k) / n); } return o; }
/** one long scream, up and then down */
function scream(seed: number, kid = false) { const r = rng(seed), s = 1 + r() * 1.3, top = (kid ? 1050 : 820) * (0.8 + r() * 0.45), size = kid ? 1.35 : 1.12 + r() * 0.12, a = r() < 0.6 ? 'a' : 'x'; return voice({ s, f0: (t) => top * (0.72 + 0.28 * Math.min(1, t / 0.18) - 0.2 * Math.max(0, t / s - 0.55) + 0.02 * Math.sin(t * 38)), v: [a, 'a'], env: (t) => rise(t, s, 0.06, 0.35), breath: 0.35, rough: 0.35 + r() * 0.5, size, seed }); }
/** a car full of people going over the top */
function screams(seed: number) { const r = rng(seed + 900), o = buf(3), n = 6 + Math.floor(r() * 4); for (let k = 0; k < n; k++) lay(o, scream(seed * 50 + k, r() < 0.3), r() * r() * 0.8, 0.45 + r() * 0.55); for (let i = 0; i < o.length; i++) o[i] *= rise(i / RATE, 3, 0.01, 0.4); return o; }
const kids = (seed: number) => { const o = buf(11), r = rng(seed); for (let k = 0; k < 26; k++) talk(o, r() * 11, r, 1.3 + r() * 0.14, 290 + r() * 190, 0.25 + r() * 0.5); for (let k = 0; k < 5; k++) lay(o, laugh(seed * 7 + k), r() * 11, 0.7); for (let k = 0; k < 6; k++) { const s = 0.35 + r() * 0.5, f = 430 + r() * 330; lay(o, voice({ s, f0: (t) => f * (1 + 0.25 * Math.sin((t / s) * 2.6)), v: ['x', 'i'], env: (t) => rise(t, s, 0.05, 0.2), breath: 0.2, rough: 0.2, size: 1.38, seed: seed + k }), r() * 11, 0.6); } return o; };
const murmur = (seed: number, n: number, s = 12) => { const o = buf(s), r = rng(seed); for (let k = 0; k < n; k++) { const w = r(); talk(o, r() * s, r, w < 0.5 ? 1 : 1.17, w < 0.5 ? 95 + r() * 50 : 180 + r() * 60, 0.3 + r() * 0.7); } return o; };
/** thousands at once: no voice stands out, so it is breath through open mouths that swells and sinks, with some voices on top */
function crowd(seed: number, up: F, s: number, loop: boolean) { const R = [430, 800, 1250, 2500].map((f, i) => { const q = new Ring([260, 320, 420, 900][i]); q.to(f); return q; }), l = low(3200), o = noise(s, seed, (x, t) => l(R.reduce((y, q, i) => y + q.go(x) * [1, 0.9, 0.6, 0.35][i], 0)) * up(t) * 9), r = rng(seed + 5); for (let k = 0; k < s * 5; k++) { const d = 0.5 + r() * 0.9, f = (r() < 0.5 ? 210 : 380) * (0.8 + r() * 0.5), at = r() * (loop ? s : s - d); lay(o, voice({ s: d, f0: (t) => f * (1 + 0.12 * Math.sin((t / d) * 3)), v: ['a', r() < 0.5 ? 'o' : 'x'], env: (t) => rise(t, d, 0.1, 0.3), breath: 0.4, rough: 0.3, size: 1 + r() * 0.2, seed: seed + k }), at, 0.13 * up(at)); } return o; }
function clap(seed: number) { const s = 5, o = buf(s), r = rng(seed); for (let k = 0; k < 900; k++) { const at = r() * (s - 0.1), g = rise(at, s, 0.5, 2.4) * (0.2 + r() * r()), q = new Ring(700), c = buf(0.03); q.to(900 + r() * 1500); for (let i = 0; i < c.length; i++) c[i] = q.go(r() * 2 - 1) * Math.exp(-i / 110); lay(o, c, at, g); } return o; }

// ---- machines
/** pulses of a motor: every cylinder a little different, so that it growls; `n` rounds fill the loop exactly */
function motor(s: number, firing: number, cyl: number, seed: number, body: [number, number, number][], grit: number) { const n = Math.round((s * firing) / cyl) * cyl, o = buf(s), r = rng(seed), own = Array.from({ length: cyl }, () => 0.75 + r() * 0.5), R = body.map(([f, w]) => { const q = new Ring(w); q.to(f); return q; }); const go = (k: number, keep: boolean) => { for (let i = 0; i < o.length; i++) { const u = (i / o.length) * n, c = Math.floor(u) % cyl, p = u - Math.floor(u), x = Math.exp(-p * 7) * own[c] * (1 + (r() - 0.5) * grit) - 0.14; let y = x * 0.25; R.forEach((q, j) => (y += q.go(x) * body[j][2])); if (keep) o[i] = Math.tanh(y * k); } }; go(1.7, false); go(1.7, true); return o; }
const race = (seed: number) => motor(2, 380, 8, seed, [[420, 220, 1.6], [980, 320, 1.1], [2100, 700, 0.7], [160, 120, 1]], 0.55);
/** a heavy motor that takes up a load and lets go of it again, so that it never drones on one note; low, with little hiss */
const diesel = (seed: number) => { const S = 11, r = rng(seed + 3), a = r() * TAU, n = 38 * S, o = buf(S), R = [[75, 45, 2.2], [150, 80, 1.5], [420, 260, 0.5]].map(([f, w, g]) => { const q = new Ring(w); q.to(f); return { q, g }; }), own = Array.from({ length: 6 }, () => 0.7 + r() * 0.6), l = low(1100), load: F = (t) => 0.5 + 0.3 * Math.sin((TAU * 2 * t) / S + a) + 0.2 * Math.sin((TAU * 5 * t) / S + 2 * a); const go = (keep: boolean) => { const r = rng(seed + 4); /* the same both times, so that the end meets the start */ let m = 0; for (let i = 0; i < o.length; i++) { const t = i / RATE, u = (i / o.length) * n + 5 * Math.sin((TAU * 2 * t) / S + a) - 5 * Math.sin(a) + n, p = u - Math.floor(u), x = Math.exp(-p * 6) * own[Math.floor(u) % 6] * (0.85 + r() * 0.3) - 0.16; let y = 0; for (const { q, g } of R) y += q.go(x) * g; const v = l(Math.tanh(y * 1.4)) * (0.45 + 0.55 * load(t)); if (keep) m += (o[i] = v) / o.length; } for (let i = 0; keep && i < o.length; i++) o[i] -= m; }; go(false); go(true); return o; };
/** one blow on something: a knock, a body that answers it, and nothing that rings on, or it is a bell */
const blow = (r: Rnd, s: number, body: [number, number, number][], hard: number, dark: number) => { const o = buf(s), l = low(dark); for (let i = 0; i < o.length; i++) { const t = i / RATE; let y = (r() * 2 - 1) * Math.exp(-t * hard); for (const [f, d, g] of body) y += Math.sin(TAU * f * t) * g * Math.exp(-t / d); o[i] = l(y) * rise(t, s, 0.0006, 0.04); } return o; };
/** something heavy set down or let fall: a thump, and planks or plates that settle after it */
function bang(seed: number) { const r = rng(seed), o = buf(1.3), f = 55 + r() * 45; lay(o, blow(r, 0.4, [[f, 0.09, 1.6], [f * 2.7, 0.04, 0.8], [f * 6.1, 0.02, 0.5]], 45, 1500), 0); let at = 0.06; for (let k = 0; k < 2 + r() * 5; k++) { at += 0.05 + r() * 0.13; lay(o, blow(r, 0.16, [[240 + r() * 500, 0.018, 0.6], [900 + r() * 900, 0.008, 0.4]], 90, 2600), at, 0.45 * (1 - k / 9) * (0.5 + r())); } return o; }
/** a hammer on wood: a steady hand, five to eleven blows, the last ones quicker as the nail goes home */
function hammer(seed: number) { const r = rng(seed), n = 5 + Math.floor(r() * 7), step = 0.36 + r() * 0.2, o = buf(n * step + 0.4), f = 170 + r() * 160; let at = 0.01; for (let k = 0; k < n; k++) { const g = f * (1 + (0.22 * k) / n); lay(o, blow(r, 0.16, [[g, 0.026, 1], [g * 2.4, 0.014, 0.6], [g * 5.3, 0.006, 0.4]], 130, 3800), at, 0.75 + r() * 0.25); at += step * (k > n * 0.6 ? 0.82 : 1) * (0.96 + r() * 0.08); } return o; }
/** iron on iron in a rhythm, choked at once by the hand or the load it lies under */
function clank(seed: number) { const r = rng(seed), n = 4 + Math.floor(r() * 9), step = 0.3 + r() * 0.45, two = r() < 0.4, o = buf(n * step + 0.4), f = 420 + r() * 500; for (let k = 0; k < n; k++) { const hit = () => blow(r, 0.13, [[f, 0.016, 0.8], [f * 1.83, 0.012, 0.7], [f * 2.91, 0.009, 0.6], [f * 4.6, 0.006, 0.5]], 110, 4200); lay(o, hit(), k * step + r() * 0.02, 0.7 + r() * 0.3); if (two) lay(o, hit(), k * step + step * 0.32, 0.4); } return o; }
/** a breaker on concrete, in bursts */
function drill(seed: number) { const r = rng(seed), o = buf(4.2), rate = 15 + r() * 6, f = 110 + r() * 60; let at = 0; for (let b = 0; b < 3; b++) { const s = 0.5 + r() * 0.8; for (let t = 0; t < s && at + t < 3.9; t += 1 / rate) lay(o, blow(r, 0.09, [[f, 0.02, 1], [f * 3.4, 0.01, 0.6]], 120, 2200), at + t, 0.7 + r() * 0.3); at += s + 0.25 + r() * 0.4; } return o; }
/** three or four quick shots of a nail gun, and its breath */
function nails(seed: number) { const r = rng(seed), n = 2 + Math.floor(r() * 5), o = buf(n * 0.55 + 0.5); let at = 0; for (let k = 0; k < n; k++) { lay(o, blow(r, 0.12, [[210, 0.015, 1.2], [1300, 0.005, 0.6]], 70, 5000), at, 0.8 + r() * 0.2); at += 0.28 + r() * 0.3; } return o; }
/** a few words between men at work, too far off to make out: another man and other words for every number, now and then a call */
function words(seed: number) { const r = rng(seed * 13), o = buf(2.6), size = 0.94 + r() * 0.16, f = 88 + r() * 75; if (seed % 4 === 0) { const s = 0.3 + r() * 0.3; lay(o, voice({ s, f0: (t) => f * 1.9 * (1.1 - 0.35 * (t / s)), v: [['e', 'o', 'a'][Math.floor(r() * 3)], ['o', 'a', 'i'][Math.floor(r() * 3)]], env: (t) => rise(t, s, 0.04, 0.12), breath: 0.15, size, seed }), 0.05, 1); } else talk(o, 0.05, r, size, f, 0.8); const a = low(850), b = low(1100); for (let i = 0; i < o.length; i++) o[i] = b(a(o[i])) * rise(i / RATE, 2.6, 0.01, 0.2); return o; }
function saw(seed: number) { const r = rng(seed), s = 2.4, o = buf(s), q = new Ring(900); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / RATE, cut = t > 0.7 && t < 1.7 ? 1 : 0, f = 900 * Math.min(1, t / 0.4) * (t > 1.9 ? 1 - (t - 1.9) * 1.6 : 1) * (1 - 0.14 * cut); p += f / RATE; if (i % 32 === 0) q.to(2600 + cut * 700); o[i] = (Math.sin(TAU * p) * 0.35 + Math.sin(TAU * p * 2.01) * 0.2 + q.go(r() * 2 - 1) * (0.5 + cut * 3)) * rise(t, s, 0.1, 0.4); } return o; }
/** wheels on a coaster's rail */
const roll = (seed: number) => { const a = new Ring(90), b = new Ring(260), c = new Ring(1300); a.to(70); b.to(310); c.to(1500); const o = noise(4, seed, (x) => a.go(x) * 5 + b.go(x) * 3.2 + c.go(x) * 0.9); for (let i = 0; i < o.length; i++) { const u = ((i / o.length) * 36) % 1; o[i] *= 0.65 + 0.7 * Math.exp(-u * 7); } return o; };
/** the ratchet of the lift */
const chain = (seed: number) => { const o = buf(2), r = rng(seed); for (let k = 0; k < 14; k++) { const c = buf(0.09), f = 1500 + r() * 200; for (let i = 0; i < c.length; i++) { const t = i / RATE; c[i] = (r() * 2 - 1) * Math.exp(-t * 200) + Math.sin(TAU * f * t) * 0.4 * Math.exp(-t * 80) + Math.sin(TAU * 240 * t) * 0.8 * Math.exp(-t * 60); } lay(o, c, (k * 2) / 14, 0.8 + r() * 0.2); } return o; };

// ---- out of doors
const wind = (seed: number) => { const a = new Ring(260), b = new Ring(500), l = low(240), S = 16; return noise(S, seed, (x, t) => { const g = 0.55 + 0.25 * Math.sin((TAU * t) / S) + 0.2 * Math.sin((TAU * 3 * t) / S + 1); a.to(330 + 170 * g); b.to(900 + 500 * g); return (l(x) * 2.4 + a.go(x) * 3.4 * g + b.go(x) * 1.1 * g * g) * (0.4 + g); }); };
const rain = (seed: number) => { const h = high(900), r = rng(seed), o = noise(6, seed, (x) => h(x) * 0.22); for (let k = 0; k < 1500; k++) { const c = buf(0.012), f = 1500 + r() * 5000; for (let i = 0; i < c.length; i++) c[i] = Math.sin((TAU * f * i) / RATE) * Math.exp(-i / 60); lay(o, c, r() * 6, r() * r() * 0.6); } return o; };
/** falling water: a soft rush with drops in it */
const splash = (seed: number) => { const a = new Ring(900), b = new Ring(2600), h = high(380), S = 7, r = rng(seed + 3); a.to(950); b.to(3000); const o = noise(S, seed, (x, t) => h(a.go(x) * 1.5 + b.go(x) * 0.8 + x * 0.05) * (0.85 + 0.15 * Math.sin((TAU * 3 * t) / S))); for (let k = 0; k < 420; k++) { const c = buf(0.03), f = 700 + r() * 1700, up = 1 + r() * 0.7; for (let i = 0; i < c.length; i++) { const u = i / RATE; c[i] = Math.sin(TAU * f * u * (1 + up * u * 9)) * Math.exp(-u * 170) * Math.min(1, i / 20); } lay(o, c, r() * (S - 0.05), r() * r() * 0.5); } return o; };
const hum = (seed: number) => { const a = low(130), b = low(420), h = high(35); return noise(10, seed, (x) => h(a(x) * 4 + b(x) * 0.9)); };
/** a whistle that follows a pitch */
const whistle = (s: number, f: F, env: F) => { const o = buf(s); let p = 0; for (let i = 0; i < o.length; i++) { const t = i / RATE; p += f(t) / RATE; o[i] = (Math.sin(TAU * p) + 0.12 * Math.sin(TAU * 2 * p)) * env(t); } return o; };
/** birds of these parts: a cardinal's falling whistles, a chickadee's two notes, a robin's carol, a sparrow's trill, a crow */
export const BIRDS = 10;
function bird(k: number) {
  const r = rng(k + 40), kind = k % 5, o = buf(3.2);
  if (kind === 0) { const n = 4 + Math.floor(r() * 4), top = 3900 + r() * 700; for (let i = 0; i < n; i++) lay(o, whistle(0.28, (t) => top - 6800 * t + 4200 * t * t, (t) => rise(t, 0.28, 0.03, 0.08)), i * 0.36, 0.9); }
  else if (kind === 1) { const f = 3900 + r() * 300; lay(o, whistle(0.42, () => f, (t) => rise(t, 0.42, 0.04, 0.09)), 0); lay(o, whistle(0.46, () => f * 0.85, (t) => rise(t, 0.46, 0.03, 0.12) * (1 - 0.75 * Math.exp(-(((t - 0.2) / 0.018) ** 2)))), 0.5, 0.85); }
  else if (kind === 2) { let at = 0; for (let i = 0; i < 6; i++) { const s = 0.2 + r() * 0.16, f = 2100 + r() * 900, b = 9 + r() * 12, d = 200 + r() * 350; lay(o, whistle(s, (t) => f + d * Math.sin(t * b * 1.7), (t) => rise(t, s, 0.03, 0.06)), at, 0.8); at += s + 0.09 + r() * 0.12; } }
  else if (kind === 3) { const f = 4300 + r() * 1300; for (let i = 0; i < 3; i++) lay(o, whistle(0.16, () => f * 0.8, (t) => rise(t, 0.16, 0.02, 0.04)), i * 0.24, 0.7); for (let i = 0; i < 16; i++) lay(o, whistle(0.05, (t) => f + 9000 * t, (t) => rise(t, 0.05, 0.008, 0.02)), 0.8 + i * 0.068, 0.7 * (1 - i / 24)); }
  else for (let i = 0; i < 3; i++) { const s = 0.32; lay(o, voice({ s, f0: () => 520, v: ['x', 'a'], env: (t) => rise(t, s, 0.03, 0.1), breath: 0.9, rough: 0.9, size: 1.5, seed: k + i }), i * 0.55, 3); }
  return o;
}
const crickets = (seed: number) => { const S = 8, o = buf(S), r = rng(seed); for (let k = 0; k < 7; k++) { const f = 4100 + r() * 900, n = 12 + Math.floor(r() * 9), g = 0.25 + r() * 0.6, off = r(); for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) lay(o, whistle(0.018, () => f, (t) => Math.sin((Math.PI * t) / 0.018)), ((i + off) * S) / n + j * 0.031, g); } return o; };

// ---- a band: eight bars of our own, another key, pace and tune for every number
function band(seed: number) {
  const r = rng(seed + 70), beat = 60 / (96 + Math.floor(r() * 34)), S = beat * 32, o = buf(S), hz = (n: number) => 440 * 2 ** ((n - 69) / 12), key = 40 + Math.floor(r() * 8), WAY = [[0, 7, 9, 5], [0, 5, 7, 5], [9, 5, 0, 7], [0, 9, 5, 7]][Math.floor(r() * 4)], SCALE = [0, 2, 4, 7, 9, 12, 14, 16];
  const tone = (n: number, s: number, bright: number, drive: number, a = 0.008) => { const c = buf(s), f = hz(n), l = low(bright), k = low(bright); let p = 0, q = 0.3; for (let i = 0; i < c.length; i++) { const t = i / RATE; p = (p + f / RATE) % 1; q = (q + (f * 1.004) / RATE) % 1; c[i] = Math.tanh(k(l(p + q - 1)) * drive) * rise(t, s, a, 0.06) * Math.exp(-t * 1.2); } return c; };
  const kick = buf(0.28), snare = buf(0.2), hat = buf(0.05), h = high(5000), h2 = high(1100); { let p = 0; for (let i = 0; i < kick.length; i++) { const t = i / RATE; p += (48 + 110 * Math.exp(-t * 34)) / RATE; kick[i] = Math.sin(TAU * p) * Math.exp(-t * 11); } for (let i = 0; i < snare.length; i++) { const t = i / RATE; snare[i] = h2(r() * 2 - 1) * Math.exp(-t * 20) * 0.8 + Math.sin(TAU * 190 * t) * Math.exp(-t * 26) * 0.6; } for (let i = 0; i < hat.length; i++) hat[i] = h(r() * 2 - 1) * Math.exp(-i / 260); }
  const tune = Array.from({ length: 16 }, () => (r() < 0.24 ? -1 : Math.floor(r() * SCALE.length)));
  for (let b = 0; b < 32; b++) {
    const at = b * beat, root = key + WAY[Math.floor(b / 8) % 4], minor = WAY[Math.floor(b / 8) % 4] === 9; lay(o, b % 2 ? snare : kick, at, b % 2 ? 0.5 : 0.95); if (b % 4 === 2 && r() < 0.7) lay(o, kick, at + beat / 2, 0.7); for (const e of [0, 0.5]) { lay(o, hat, at + e * beat, 0.22); lay(o, tone(root - 12 + 12 * (e && b % 4 === 3 ? 1 : 0), beat * 0.46, 420, 2.2), at + e * beat, 0.55); }
    if (b % 2 === 0) for (const n of [0, 7, 12, minor ? 15 : 16]) lay(o, tone(root + 12 + n, beat * 1.8, 1700, 3), at, 0.13); for (const e of [0, 1]) { const n = tune[(b * 2 + e) % 16]; if (n >= 0 && (b < 24 || r() < 0.8)) lay(o, tone(key + 36 + SCALE[n], beat * (r() < 0.3 ? 0.95 : 0.48), 2600, 2.4, 0.015), at + (e * beat) / 2, 0.24); }
  }
  return o;
}

/** A golf club through the air, and the crack of the ball after a third of a second. */
function drive(seed: number) { const r = rng(seed), o = buf(0.75), q = new Ring(900), l = low(3200); for (let i = 0; i < 0.5 * RATE; i++) { const t = i / RATE, u = t / 0.3; q.to(350 + 1500 * Math.min(1, u) ** 2); o[i] = l(q.go(r() * 2 - 1)) * (u < 1 ? u ** 3 : Math.exp(-(u - 1) * 7)) * 1.1; } const f = 1900 + r() * 1300; lay(o, blow(r, 0.09, [[f, 0.006, 1.6], [f * 1.7, 0.004, 1], [f * 0.42, 0.007, 0.9]], 420, 9000), 0.3, 1.5); return o; }
/** A putter meets a ball. */
function putt(seed: number) { const r = rng(seed), f = 1050 + r() * 350; return blow(r, 0.12, [[f, 0.007, 1], [f * 2.3, 0.004, 0.5]], 300, 4200); }
/** A ball falls into the cup and rattles. */
function cup(seed: number) { const r = rng(seed), o = buf(0.55), f = 520 + r() * 120; [0, 0.09, 0.15, 0.19, 0.215].forEach((t, k) => lay(o, blow(r, 0.09, [[f * (1 + k * 0.03), 0.014, 1], [f * 2.6, 0.007, 0.5]], 160, 3000), t + 0.005, 0.72 ** k)); return o; }
/** Three or four friends who are pleased with a shot: a shout each, not quite together, and a little applause. */
function yell(seed: number) {
  const r = rng(seed), o = buf(2.6), n = 3 + Math.floor(r() * 1.6); for (let k = 0; k < n; k++) { const s = 0.5 + r() * 0.5, f = 165 + r() * 110, woo = r() < 0.5, size = 0.98 + r() * 0.14; lay(o, voice({ s, f0: (t) => (woo ? f * (1.25 + 0.55 * Math.sin((Math.PI * t) / s)) : f * (1.7 - (0.6 * t) / s)), v: woo ? ['u', 'u'] : ['e', 'a'], env: (t) => rise(t, s, 0.06, 0.22), breath: 0.2, rough: 0.35, size, seed: seed * 17 + k }), 0.05 + r() * 0.35, 0.7 + r() * 0.4); }
  for (let k = 0; k < n - 1; k++) { const step = 0.2 + r() * 0.05, f = 1000 + r() * 700; for (let j = 0; j < 7; j++) lay(o, blow(r, 0.06, [[f, 0.004, 0.8], [f * 0.5, 0.006, 0.6]], 260, 5200), 0.55 + r() * 0.03 + j * step, 0.45 * (1 - j / 9)); } return o;
}
/** The bell of a railroad crossing: four strokes a second and a half, each ringing on into the next, also from the end of the loop into its start. */
function bell(seed: number) { const r = rng(seed), n = 4, o = buf(1.5), step = o.length / n, f = 760 + r() * 160, part = [[1, 0.5, 0.42], [1.52, 0.34, 0.3], [2.41, 0.3, 0.2], [3.3, 0.18, 0.11], [4.9, 0.1, 0.05]].map(([q, g, t]) => [2 * Math.PI * f * q / RATE, g, t * RATE]); for (let k = 0; k < n; k++) { const loud = 0.9 + r() * 0.1; for (let i = 0; i < 1.2 * RATE; i++) { let y = 0; for (const [w, g, t] of part) y += Math.sin(w * i) * g * Math.exp(-i / t); o[Math.round(k * step + i) % o.length] += y * loud * Math.min(1, i / 24); } } return o; }
/** An air horn: five trumpets, each a little rough, in one of four tunings of our own. Every pitch goes into the loop a whole number of times. */
function horn(seed: number) {
  const S = 4, o = buf(S), r = rng(seed), way = 0.86 * [1, 0.965, 1.03, 0.93][seed % 4], NOTES = [[311, 370, 415, 494, 622], [277, 330, 392, 440, 554], [311, 392, 440, 523, 622], [262, 330, 370, 440, 523]][seed % 4];
  for (const n of NOTES) for (const detune of [0, 0.75]) { const f = Math.round(n * way * S) / S + detune; for (let h = 1; h * f < RATE * 0.45 && h < 15; h++) { const g = (h < 4 ? 0.7 + 0.15 * h : 1.15 * (3.4 / h) ** 1.35) * (0.75 + 0.5 * r()) * (detune ? 0.35 : 1), p = r() * TAU, w = (TAU * h * f) / RATE; for (let i = 0; i < o.length; i++) o[i] += Math.sin(w * i + p) * g; } }
  const air = noise(S, seed + 7, ((a, b) => (x: number) => b(a(x)))(high(900), low(4200))); for (let i = 0; i < o.length; i++) o[i] = Math.tanh(o[i] * 0.09) + air[i] * 0.05; return o;
}

const MAKE: Record<string, (n: number) => Float32Array> = {
  scream: screams, laugh, kids: (n) => kids(n + 11), murmur: (n) => murmur(n + 21, 42),
  crowd: (n) => crowd(n + 51, (t) => 0.7 + 0.3 * Math.sin((TAU * t) / 14), 14, true), cheer: (n) => crowd(n + 61, (t) => rise(t, 5, 0.7, 3) ** 1.4, 5, false), clap: (n) => clap(n + 71),
  race: (n) => race(n + 81), horn, bell: (n) => bell(n + 221), drive: (n) => drive(n + 231), putt: (n) => putt(n + 241), cup: (n) => cup(n + 251), yell: (n) => yell(n + 261), diesel: (n) => diesel(n + 91), bang: (n) => bang(n + 101), hammer: (n) => hammer(n + 111), clank: (n) => clank(n + 191), drill: (n) => drill(n + 201), nails: (n) => nails(n + 211), words: (n) => words(n + 1), saw: (n) => saw(n + 121), roll: (n) => roll(n + 131), chain: (n) => chain(n + 141),
  wind: (n) => wind(n + 151), rain: (n) => rain(n + 161), hum: (n) => hum(n + 171), splash: (n) => splash(n + 191), bird, cricket: (n) => crickets(n + 181), band,
};
export const NAMES = Object.keys(MAKE);
/** The samples for a name such as "scream3". */
export function clip(name: string): Float32Array { const m = /^([a-z]+)(\d*)$/.exec(name), f = m && MAKE[m[1]]; if (!f) throw new Error('no such sound: ' + name); return loud(f(+(m![2] || 0))); }
