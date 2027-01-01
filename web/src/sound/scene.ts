/**
 * What there is to hear from where one is: for every thing that makes a noise, which of its sounds carry that far and how loud. Each kind has sounds of its own reach, so that coming closer brings
 * out more: from far a speedway is a drone, then single cars go by; of a building site first the bangs carry, then the motors, and from close by there are people talking. No browser parts in here.
 */
import { KINDS } from './rec.ts';

export type Kind = 'racecar' | 'speedway' | 'coaster' | 'fair' | 'play' | 'machine' | 'site' | 'concert' | 'game' | 'festival' | 'fountain' | 'horn' | 'bell' | 'engine' | 'wheels' | 'buggy';
export interface Thing { id: string; kind: Kind; x: number; y: number; z: number; /** a number of its own, 0..1 */ own: number; /** m/s, and how fast it goes up */ v?: number; up?: number; /** m/s towards the ear */ near?: number; /** walls around it */ indoors?: boolean; /** metres from the eye itself, for what is as loud as it would be there */ eye?: number }
export interface Ear { x: number; y: number; z: number; /** metres over the ground */ h: number; /** where to, in radians */ az: number; /** where the camera is, for what is heard from there */ eye?: { x: number; z: number } }
export interface Air { /** 0 by night to 1 by day */ day: number; /** m/s */ wind: number; rain: number; snow: number; /** °C */ temp: number; /** 0..1, in a park or by a trail */ green: number }
export interface Loop { id: string; clip: string; gain: number; rate: number; pan: number; /** Hz over which nothing is heard */ cut: number }
/** `per` is how many come in a second */ export interface Shot { clip: string; many: number; per: number; gain: number; pan: number; cut: number }
/** [sound, how loud, how far it carries: at that many metres a fifth is left] */ type Part = [string, number, number];
const LOOPS: Record<Kind, Part[]> = { horn: [], bell: [['bell', 0.3, 130]], engine: [['diesel', 0.55, 420]], wheels: [['roll', 0.5, 260]], buggy: [['buggy', 0.13, 50]], racecar: [['race', 0.5, 420]], speedway: [['race9', 0.34, 1900], ['crowd', 0.12, 500]], coaster: [['roll', 0.75, 420]], fair: [['murmur', 0.3, 330], ['kids', 0.26, 260]], play: [['kids', 0.42, 190]], machine: [['diesel', 0.2, 200]], fountain: [['splash', 0.3, 110]], site: [], concert: [['band', 0.6, 1100], ['crowd', 0.28, 700], ['murmur', 0.3, 200]], game: [['crowd', 0.45, 900], ['murmur', 0.3, 200]], festival: [['band', 0.4, 600], ['murmur', 0.45, 320], ['kids', 0.2, 200]] };
/** and how many a second, and of how many kinds */
const SHOTS: Partial<Record<Kind, [...Part, number, number][]>> = { fair: [['laugh', 0.5, 280, 0.35, KINDS.laugh.n]], play: [['laugh', 0.45, 170, 0.12, KINDS.laugh.n]], site: [['bang', 0.6, 800, 0.1, 12], ['hammer', 0.55, 480, 0.14, 14], ['clank', 0.45, 520, 0.09, 14], ['nails', 0.4, 420, 0.05, 6], ['drill', 0.35, 520, 0.02, 4], ['saw', 0.25, 380, 0.02, 4], ['words', 0.6, 110, 0.16, KINDS.words.n]], concert: [['cheer', 0.5, 900, 0.05, KINDS.cheer.n], ['clap', 0.35, 500, 0.04, KINDS.clap.n]], game: [['cheer', 0.7, 1000, 0.07, KINDS.cheer.n], ['clap', 0.35, 500, 0.05, KINDS.clap.n]], festival: [['laugh', 0.35, 220, 0.2, KINDS.laugh.n]] };
export const carries = (d: number, reach: number) => 1 / (1 + 4 * (d / reach) ** 2);
/** no more of these at once, the nearest: ten cars sound like a field of forty, and a building site must not drown the birds of the park next to it */ const MOST: Partial<Record<Kind, number>> = { racecar: 10, machine: 5, fair: 4, play: 4, site: 4, fountain: 3, horn: 3, bell: 2, engine: 3, wheels: 3, buggy: 3 };
/** A horn is made to be heard a mile off: how loud, and up to how many Hz, at a distance. Far off only the low of it is left, and it carries farther by night. */
export const horn = (d: number, day: number) => ({ gain: 0.85 * Math.min(1, (100 / Math.max(1, d)) ** 0.9) * Math.exp(-d / (9000 - 3000 * day)), cut: 700 + 9000 * Math.exp(-d / 900) });
/** Birds: most sing some trees away, soft and dull, and now and then one sings close by; how many a second in a lively park (one in ten seconds in all), how loud, up to how many Hz. A call is to stand out from the wind, not over everything. */
export const SONG = [[0.07, 0.03, 3800], [0.03, 0.07, 9000]];
/** what is too quiet to matter */ const FAINT = 0.012;
/** Which way it is, -1 left to 1 right, and less so for what is all around one. */
export const side = (e: Ear, x: number, z: number, d: number) => Math.max(-1, Math.min(1, ((x - e.x) * Math.cos(e.az) + (z - e.z) * Math.sin(e.az)) / Math.max(40, d))) * 0.8;

export function hear(e: Ear, things: Thing[], air: Air, most = 26): { loops: Loop[]; shots: Shot[] } {
  const loops: Loop[] = [], shots: Shot[] = [];
  const count: Partial<Record<Kind, number>> = {}, far = (t: Thing) => t.eye ?? Math.hypot(t.x - e.x, t.y - e.y, t.z - e.z);
  for (const [t, d] of things.map((t) => [t, far(t)] as const).sort((a, b) => a[1] - b[1])) {
    const n = (count[t.kind] = (count[t.kind] ?? 0) + 1); if (n > (MOST[t.kind] ?? 99)) continue; const pan = side(t.eye !== undefined && e.eye ? { ...e, ...e.eye } : e, t.x, t.z, d), wall = t.indoors ? 0.45 : 1, cut = Math.min(t.indoors ? 420 : 11000, 300 + 11000 * Math.exp(-d / 650)), v = t.v ?? 0;
    if (t.kind === 'horn') { const h = horn(d, air.day); if (h.gain > FAINT) loops.push({ id: t.id, clip: `horn${Math.floor(t.own * 4)}`, gain: h.gain, rate: 343 / (343 - Math.max(-40, Math.min(40, t.near ?? 0))), pan, cut: h.cut }); continue; }
    LOOPS[t.kind].forEach(([clip, g, reach], i) => {
      let gain = g * carries(d, reach) * wall, rate = 1, c = clip; if (t.kind === 'racecar') { c = `race${Math.floor(t.own * 4)}`; rate = (0.35 + v / 110) * (0.94 + t.own * 0.12) * Math.max(0.7, Math.min(1.4, 340 / (340 - Math.max(-120, Math.min(100, t.near ?? 0))))); if (v < 3) gain *= 0.25; }
      if (t.kind === 'coaster') { if (v < 0.5) return; if ((t.up ?? 0) > 0.4 && v < 5) { c = 'chain'; gain *= 0.6; } else { gain *= Math.min(1.2, v / 18); rate = 0.7 + Math.min(1, v / 40); } }
      if (t.kind === 'engine') { c = `diesel${Math.floor(t.own * 3)}`; rate = 0.72 + t.own * 0.12 + Math.min(0.2, v / 100); } if (t.kind === 'wheels') { if (v < 0.5) return; gain *= Math.min(1.2, 0.3 + v / 16); rate = 0.4 + Math.min(0.5, v / 45); }
      if (t.kind === 'buggy') { if (v < 0.3) return; gain *= Math.min(1, 0.3 + v / 6); rate = 0.65 + Math.min(0.5, v / 14); }
      if (t.kind === 'machine') { c = `diesel${Math.floor(t.own * 3)}`; rate = 0.8 + t.own * 0.45 + Math.min(0.25, v / 12); } if (c === 'bell') { c = `bell${Math.floor(t.own * 3)}`; rate = 0.95 + t.own * 0.1; } if (c === 'band') c = `band${Math.floor(t.own * 4)}`; if (KINDS[c]) { rate = 0.96 + t.own * 0.08; if (KINDS[c].n > 1) c += Math.floor(t.own * 0.999 * KINDS[c].n); /* two places near each other do not play the same */ }
      if (gain > FAINT) loops.push({ id: `${t.id}/${i}/${c}`, clip: c, gain, rate, pan, cut: c === 'race9' ? Math.min(cut, 2400) : cut });
    });
    for (const [clip, g, reach, per, many] of SHOTS[t.kind] ?? []) { const gain = g * carries(d, reach) * wall; if (gain > FAINT) shots.push({ clip, many, per, gain, pan, cut }); }
    if (t.kind === 'coaster' && (t.up ?? 0) < -5) { const gain = 0.85 * carries(d, 900); if (gain > FAINT) shots.push({ clip: 'scream', many: KINDS.scream.n, per: 1.1, gain, pan, cut }); }
  }
  // what is all around: it thins out as one goes up, and from high there is only wind
  const low = 1 / (1 + (e.h / 260) ** 2), always = (clip: string, gain: number, rate = 1) => { if (gain > FAINT) loops.push({ id: clip, clip, gain, rate, pan: 0, cut: 11000 }); };
  always('wind', Math.min(0.5, 0.03 + air.wind * 0.016 + 0.14 * air.green * low + 0.07 * Math.min(1, e.h / 1200))); always('hum', 0.13 * (1 - 0.75 * air.green * low) * (0.45 + 0.55 * air.day) * (1 / (1 + (e.h / 2600) ** 2)) * Math.min(1, 0.4 + e.h / 200)); always('rain', Math.min(0.4, air.rain * 0.4) * (0.3 + 0.7 * low));
  const song = air.day > 0.3 && air.rain < 0.3 ? (0.15 + 0.85 * air.green) * low * (air.temp > 5 ? 1 : 0.45) : 0; if (song > 0.04) for (const [per, gain, cut] of SONG) shots.push({ clip: 'bird', many: KINDS.bird.n, per: song * per, gain: gain * Math.sqrt(song), pan: 9 /* anywhere */, cut });
  if (air.day < 0.3 && air.temp > 13 && air.rain < 0.3) always('cricket', 0.12 * (0.35 + 0.65 * air.green) * low);
  loops.sort((a, b) => b.gain - a.gain); return { loops: loops.slice(0, most), shots };
}
