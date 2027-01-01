/**
 * Made-up people where people would be: on park paths and trails, at playgrounds, on sports fields, between parking lots and doors, and here and there on a lawn (city.json "people", made by
 * tools/bake/people.py; playgrounds and fields come with "parkland" and "pitches"). The places are from the map. Who is there and when is assumed from the hour, the day, the month and the weather:
 * no calendar, no opening hours and no service times of any place are used, and nothing tells of anybody. So nobody has a card that says more than that they are made up, those at a home have none, and the lawns that are mowed change all the time.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { h21 } from './cars.ts';
import { B, Batch, MODELS } from './models.ts';
import { layout, place, type PitchFile, type PitchRow } from './pitches.ts';
import { hang, HEAD, type ParklandFile, type PlayRow, SWING } from './parkland.ts';
import { ANKLE, bend } from './gait.ts';
import { type End, Seen } from './movers.ts';
import { Figures, MOST, PAINT, type Pose, SHIRTS } from './figures.ts';

export interface PeopleFile { asOf: string; /** tenths of a metre: a point, then steps from each to the next */ walks: number[][]; /** how many of the first of them are for bicycles too */ rides?: number; /** the same for busy places, after which (BUSY) and how many people on a kilometre when it is full */ busy?: number[][]; /** what is behind it (DOORS), the door, then places in its parking lot as seen from the door, in tenths */ doors: number[][]; /** lots with hours of their own: which, and a point in them, in tenths */ lots: number[][]; /** strips to mow: both ends, in tenths */ lawns: number[][]; /** grass that crews mow, beside large buildings: the ends of a strip nine metres wide */ crews?: number[][] }
/** in the order of tools/bake/people.py */
export const WORSHIP = 0, SCHOOL = 1, SHOP = 2, CIVIC = 3, FOOD = 4, /** and of lots only: beside apartments, at parks one pays to enter, at stadiums */ HOMES = 5, SEASON = 6, EVENTS = 7;
/** What the time and the weather are, as far as people care. */
export interface Now { /** hours, 0 to 24 */ hour: number; /** 0 is Sunday */ day: number; /** 1 to 12 */ month: number; /** 1 to 31 */ date: number; light: boolean; /** degrees Celsius */ temp: number; /** 0 to 1 */ rain: number; snow: number }
const between = (h: number, a: number, b: number, soft = 0.75) => Math.min(1, Math.max(0, Math.min((h - a) / soft, (b - h) / soft)));
/** How many of those who might be outside for fun are: few in the cold, the heat and the rain, nobody in the dark. */
export function outside(n: Now): number { if (!n.light) return 0; const t = n.temp, mild = t < -8 ? 0.04 : t < 10 ? 0.04 + ((t + 8) / 18) * 0.96 : t < 31 ? 1 : Math.max(0.25, 1 - (t - 31) / 8); return mild * (n.rain > 0.08 ? 0.06 : 1) * (n.snow > 0.1 ? 0.5 : 1); }
/** Whether schools have lessons at that time of the year: not in summer or around the new year. Assumed, not a school calendar. */
export const inTerm = (month: number, date: number) => month !== 6 && month !== 7 && !(month === 12 && date > 20) && !(month === 1 && date < 3);
const weekend = (n: Now) => n.day === 0 || n.day === 6, term = (n: Now) => inTerm(n.month, n.date), lessons = (n: Now) => !weekend(n) && term(n) && n.hour >= 8.25 && n.hour < 15.25;
/** The share of those who might walk a path. */
/** The share of cyclists that are out: as walkers, but by day and on dry ground, and fewer when it is cold. */
export const cycling = (n: Now) => (n.light && n.rain < 0.05 && n.snow < 0.05 ? strolling(n) * Math.min(1, Math.max(0, (n.temp + 2) / 16)) : 0);
/** The share of benches that have somebody on them, and of picnic tables: those fill around noon and on weekends. */
export const resting = (n: Now, table: boolean) => strolling(n) * (table ? 0.1 + 0.35 * between(n.hour, 11, 14) + (weekend(n) ? 0.15 : 0) : 0.32);
/** seconds that somebody stays on a bench */ const REST = 900;
export const strolling = (n: Now) => outside(n) * between(n.hour, 5.5, 21.5, 2) * (weekend(n) ? 1 : n.hour > 16 && n.hour < 20 ? 0.8 : 0.45);
/** The share of the children who might be at a playground: in the hours of lessons only the smallest, and those at recess. */
export const playing = (n: Now) => outside(n) * between(n.hour, 8.5, 20.5, 1) * (lessons(n) ? (n.hour > 10 && n.hour < 13.5 ? 0.6 : 0.2) : 1);
/** The months of a sport and how likely a field of it is in use, by its number in pitches.ts. */
const PLAY: Record<number, [number, number, number]> = { 0: [3, 10, 0.4], 1: [3, 10, 0.4], 2: [8, 11, 0.4], 3: [3, 11, 0.45], 4: [1, 12, 0.5], 5: [3, 11, 0.45], 6: [1, 12, 0.6], 7: [4, 10, 0.3], 8: [4, 10, 0.5], 12: [1, 12, 0.4] };
export function sporting(how: number, n: Now): number { const p = PLAY[how]; return !p || n.month < p[0] || n.month > p[1] || n.snow > 0.1 ? 0 : outside(n) * p[2] * between(n.hour, 7.5, 21, 1) * (lessons(n) ? 0.12 : weekend(n) || n.hour > 16 ? 1 : 0.4); }
/** The share of the places of a parking lot from which someone comes, by what is behind the door. All of it is a guess about such places in general. */
export function calling(kind: number, n: Now): number {
  const h = n.hour, wet = n.rain > 0.3 ? 0.7 : 1;
  if (kind === WORSHIP) return wet * (n.day === 0 ? between(h, 8, 13) : n.day === 3 ? between(h, 17.5, 20.5) * 0.5 : between(h, 9, 17) * 0.06);
  if (kind === SCHOOL) return wet * (weekend(n) || !term(n) ? between(h, 9, 17) * 0.04 : Math.max(between(h, 7, 8.8, 0.3), between(h, 14.6, 16.2, 0.3), between(h, 7, 20) * 0.1));
  if (kind === FOOD) return wet * Math.max(between(h, 11, 14), between(h, 17, 21.5), between(h, 7, 22.5) * 0.35);
  if (kind === CIVIC) return wet * between(h, 9, n.day === 0 ? 17 : 20) * 0.45;
  return wet * between(h, 8, 21.5, 2) * (weekend(n) ? 0.8 : 0.55);
}
/** in the order of tools/bake/people.py: sidewalks among shops and restaurants, paths of zoos and theme parks */
export const TOWN = 0, PARK = 1;
/** How full a busy place is, 0 to 1. In town at noon and in the evening most of all, and after dark too; in the parks one pays to enter in the warm months, as their lots are (parked.ts). Nobody counts them, and no opening hours are used. */
export function crowded(kind: number, n: Now): number { const wet = n.rain > 0.3 ? 0.35 : n.rain > 0.08 ? 0.6 : 1, h = n.hour; if (kind === PARK) return wet * between(h, 10, 20, 1.5) * (n.month > 4 && n.month < 10 ? (weekend(n) ? 1 : 0.7) : 0.05); const chill = n.temp < -8 ? 0.3 : n.temp < 8 ? 0.3 + ((n.temp + 8) / 16) * 0.7 : 1; return wet * chill * Math.max(between(h, 6.5, 23.5, 1.5) * 0.35, between(h, 11, 14) * (weekend(n) ? 0.8 : 1), between(h, 16.5, 22, 1.5) * (n.day === 5 || n.day === 6 ? 1 : 0.7)); }
/** The share of the grounds of large buildings with a crew at work: on dry working days, while grass grows and leaves fall. Assumed. */
export const crewing = (n: Now) => (n.month < 4 || n.month > 11 || n.rain > 0.05 || n.snow > 0.05 ? 0 : outside(n) * between(n.hour, 7.5, 17) * (weekend(n) ? 0.05 : 0.45));
/** The share of a market's tables that are set up: on weekend mornings until the afternoon, fewer in the cold months and in rain. Assumed for markets in general: no market's own days or hours are used. */
export const trading = (n: Now) => (weekend(n) ? between(n.hour, 6.5, 15.5) * (n.month > 3 && n.month < 12 ? 0.92 : 0.5) * (n.temp < -8 ? 0.2 : 1) * (n.rain > 0.3 ? 0.6 : 1) : 0);
/** The share of the lawns with someone at work on them. */
export const mowing = (n: Now) => (n.month < 4 || n.month > 10 || n.rain > 0.05 ? 0 : outside(n) * between(n.hour, 8.5, 19.5) * (weekend(n) ? 0.6 : 0.3));

/** Somebody who goes from one end of a stretch to the other and back: how far along, and whether on the way back. */
export function along(t: number, L: number, v: number): [number, boolean] { const u = (((t * v) % (2 * L)) + 2 * L) % (2 * L); return u < L ? [u, false] : [2 * L - u, true]; }
/** Somebody who runs from one of n places to another and stays a while at each: from which, to which, and how far between them, 0 to 1. */
export function hop(t: number, own: number, id: number, n: number, stay: number, go: number): [number, number, number] { const u = (t + own * 977) / (stay + go), k = Math.floor(u), at = (i: number) => Math.min(n - 1, Math.floor(h21(id, (i % 9973) + 11) * n)); return [at(k), at(k + 1), Math.min(1, Math.max(0, ((u - k) * (stay + go) - stay) / go))]; }
/** Whether a child sits on a swing, and how far it is swung out then, in radians: a while with, a while without, and some pushing off and slowing down. `own` 0 to 1 is the seat's own number. */
export function swinging(t: number, own: number, share: number): number | null { const u = t / SEAT + own * 7, n = Math.floor(u) % 9973, k = (u - Math.floor(u)) * SEAT; if (h21(own * 8191, n + 1) >= share) return null; return Math.sin((t * 2 * Math.PI) / 2.75 + own * 40) * (0.35 + h21(own * 977, n) * 0.35) * Math.min(1, k / 9, (SEAT - k) / 7); }
/** Where a ball is that goes from one of n to another: from whom, to whom, how far between them, and how many seconds the first has had it. With `sides` it always goes over to the other half, the odd to the even. */
export function pass(t: number, id: number, n: number, keep: number, fly: number, sides: boolean): [number, number, number, number] { const u = t / (keep + fly) + h21(id, 3) * 99, k = Math.floor(u), s = (u - k) * (keep + fly), who = (i: number) => { const w = h21(id, (i % 9973) + 17); return sides ? Math.floor(w * Math.floor(n / 2)) * 2 + (i % 2) : Math.floor(w * n); }; return [who(k), who(k + 1), Math.max(0, (s - keep) / fly), Math.min(s, keep)]; }
/** Where a visitor is, by seconds since their car stopped: 0 at the car, 1 at the door, or null when they are inside or have left. The second says whether they are on the way back. */
export function visit(s: number, walk: number, stay: number): [number, boolean] | null { return s < 0 ? null : s < walk ? [s / walk, false] : s < walk + stay ? null : s < 2 * walk + stay ? [1 - (s - walk - stay) / walk, true] : null; }

/** Balls by sport: baseball, football, soccer and most, basketball, tennis. */
const BALLS: Record<number, THREE.Color> = { 0: new THREE.Color('#d8d5cc'), 2: new THREE.Color('#5b3524'), 3: new THREE.Color('#d8d8d4'), 4: new THREE.Color('#9a5426'), 12: new THREE.Color('#9a5426'), 5: new THREE.Color('#b9c23c') };
/** Seconds a ball is kept and flies, its radius, how high it is held, and how high it goes, by the number of the sport. */
const PASSES: Record<number, number[]> = { 2: [3.5, 1.3, 0.13, 1.1, 3], 3: [2.2, 1.1, 0.12, 0.12, 0.25], 4: [2.4, 0.7, 0.13, 1, 0.7], 12: [2.4, 0.7, 0.13, 1, 0.7], 7: [0, 1.5, 0.12, 1.9, 1.6], 8: [0, 1.6, 0.12, 1.9, 1.9], 9: [1.6, 0.8, 0.11, 0.11, 0.1] };
/** How a figure stands: `step` the swing of the legs in radians, `beat` where in it they are, `arms` how far both arms are lifted, `wave` how much they swing against the legs. */

/** metres in a square of the table of places */ const SQUARE = 400;
/** metres per pixel beyond which a person is too small to draw */ const SMALL = 0.3;
/** seconds for one round of a visitor: arriving, being inside, leaving, and a while without anybody */ const ROUND = 300, STAY = 110, /** and of a child on a swing */ SEAT = 80;
interface Path { ends?: [[End, End], [End, End]]; p: number[]; at: number[]; L: number; id: number; seen: number; /** may one ride there */ ride?: boolean; /** which busy place, and how many on a kilometre */ busy?: [number, number] }
type Spot = { k: 'door' | 'play' | 'pitch' | 'lawn' | 'crew' | 'stand' | 'seat'; x: number; z: number; id: number; r: number[]; play?: PlayRow; pitch?: PitchRow };

const PERSON = 'Person';
export class People extends Figures {
  movers = new Seen('people'); /** what is said of whoever is drawn next: nothing at a home, so that nothing reads as a household's day */ private word = PERSON;
  person(...a: Parameters<Figures['person']>) { const had = this.count; super.person(...a); if (this.count > had) this.note(a[3], a[0], this.base.elements[13] + 0.9, a[1], 1.8, this.word, this.way); }
  /** the two ends of the way of the one being drawn, in the order they go; null for who is not going anywhere */ private way: [End, End] | null = null; private ways: ([End, End] | null)[] = [];
  private note(key: number, x: number, y: number, z: number, size: number, what: string, way: [End, End] | null) { this.ways[this.movers.n] = way; this.movers.add(key, x, y, z, size, what); }
  sitter(...a: Parameters<Figures['sitter']>) { const had = this.count; super.sitter(...a); if (this.count > had) this.note(a[3], a[0], this.base.elements[13] + 1.1, a[1], 1.4, this.word, null); }
  private paths = new Map<string, Path[]>(); private spots = new Map<string, Spot[]>(); private frame = 0; private S = new THREE.Matrix4(); private n!: Now;
  constructor(en: Engine, private on: () => boolean, clock: () => number, private now: () => Now, /** are the playgrounds and the fields drawn? */ private drawn: { play: () => boolean; pitch: () => boolean }, /** the parked car nearest to a place */ private car: (x: number, z: number) => [number, number] | null = () => null) { super(en, clock); this.movers.trip = (key) => { const m = this.movers; for (let i = 0; i < m.n; i++) if (m.key[i] === key) { const w = this.ways[i]; return w && { from: w[0], to: w[1], walk: w[0].door === undefined && w[1].door === undefined }; } return null; }; this.group.visible = false; en.scene.add(this.group); }
  /** What a lot is for: its own mark within 50 metres, or else what is behind the nearest door within `r`, if any. */
  kind(x: number, z: number, r = 110): number | null { let best: number | null = null, d0 = 50; for (let i = Math.floor((x - 50) / 100); i <= Math.floor((x + 50) / 100); i++) for (let j = Math.floor((z - 50) / 100); j <= Math.floor((z + 50) / 100); j++) for (const m of this.lots.get(`${i},${j}`) ?? []) { const d = Math.hypot(m[1] / 10 - x, m[2] / 10 - z); if (d < d0) { d0 = d; best = m[0]; } } if (best !== null) return best; for (let i = Math.floor((x - r) / SQUARE); i <= Math.floor((x + r) / SQUARE); i++) for (let j = Math.floor((z - r) / SQUARE); j <= Math.floor((z + r) / SQUARE); j++) for (const s of this.spots.get(`${i},${j}`) ?? []) if (s.k === 'door') { const d = Math.hypot(s.x - x, s.z - z); if (d < r) { r = d; best = s.r[0]; } } return best; }
  private lots = new Map<string, number[][]>();
  private keep<T>(m: Map<string, T[]>, x: number, z: number, v: T) { const k = `${Math.floor(x / SQUARE)},${Math.floor(z / SQUARE)}`, l = m.get(k); if (!l) m.set(k, [v]); else if (l[l.length - 1] !== v) l.push(v); }
  /** Takes in the file a few rows at a time: all of a city's at once held up the picture. */
  async load(f: PeopleFile) {
    let since = performance.now(); const each = async <T>(l: T[], take: (t: T, i: number) => void) => { for (let i = 0; i < l.length; i++) { if (!(i & 31) && performance.now() - since > 3) { await new Promise((r) => setTimeout(r, 8)); since = performance.now(); } take(l[i], i); } };
    await each(f.lots, (m) => { const k = `${Math.floor(m[1] / 1000)},${Math.floor(m[2] / 1000)}`, l = this.lots.get(k); if (l) l.push(m); else this.lots.set(k, [m]); });
    const walk = (w: number[], id: number, busy?: [number, number], ride = false) => { const p: number[] = [], at: number[] = [0]; let x = 0, z = 0; for (let i = 0; i < w.length; i += 2) { x += w[i]; z += w[i + 1]; p.push(x / 10, z / 10); if (i) at.push(at[at.length - 1] + Math.hypot(w[i], w[i + 1]) / 10); } const q: Path = { p, at, L: at[at.length - 1], id, seen: 0, busy, ride }; if (q.L < 1) return; for (let i = 0, I = NaN, J = NaN; i < p.length; i += 2) { const a = Math.floor(p[i] / SQUARE), b = Math.floor(p[i + 1] / SQUARE); if (a === I && b === J) continue; I = a; J = b; this.keep(this.paths, p[i], p[i + 1], q); } }; await each(f.walks, (w, id) => walk(w, id, undefined, id < (f.rides ?? 0))); await each(f.busy ?? [], (w, id) => walk(w.slice(2), id + 20011, [w[0], w[1]]));
    await each(f.doors, (r, i) => this.keep(this.spots, r[1] / 10, r[2] / 10, { k: 'door', x: r[1] / 10, z: r[2] / 10, id: i + 1, r })); await each(f.lawns, (r, i) => this.keep(this.spots, r[0] / 10, r[1] / 10, { k: 'lawn', x: (r[0] + r[2]) / 20, z: (r[1] + r[3]) / 20, id: i + 50021, r })); await each(f.crews ?? [], (r, i) => this.keep(this.spots, r[0] / 10, r[1] / 10, { k: 'crew', x: (r[0] + r[2]) / 20, z: (r[1] + r[3]) / 20, id: i + 60017, r }));
  }
  /** The playgrounds, whose rows end in what stands there: piece, x, z, turn. */
  playgrounds(f: ParklandFile) { for (const play of f.play) { const r: number[] = []; for (let i = HEAD; i + 3 < play.length; i += 4) r.push((play[i + 1] as number) / 10, (play[i + 2] as number) / 10); if (r.length > 1) this.keep(this.spots, r[0], r[1], { k: 'play', x: r[0], z: r[1], id: play[0], r, play }); } }
  /** Benches and picnic tables: rows of furniture.ts. */
  seats(rows: number[][]) { rows.forEach((r, i) => { if (r[0] < 2) this.keep(this.spots, r[1] / 10, r[2] / 10, { k: 'seat', x: r[1] / 10, z: r[2] / 10, id: i + 120011, r: [r[0], (r[3] * Math.PI) / 180] }); }); }
  private rest(s: Spot, t: number, share: number) {
    const turn = Math.floor(t / REST + h21(s.id, 2)) % 9973, a = s.r[1], c = Math.cos(a), e = Math.sin(a), table = s.r[0] === 1; if (h21(s.id, turn + 1) >= share) return; const id = s.id * 7 + turn * 11, own = h21(id, 1), n = table ? 2 + Math.floor(own * 3) : own < 0.55 ? 1 : 2;
    for (let i = 0; i < n; i++) { const side = table && i % 2 ? 1 : -1, u = table ? (i < 2 ? -0.38 : 0.4) : n === 1 ? (own - 0.27) * 1.6 : (i - 0.5) * 0.85, v = table ? side * 0.72 : -0.06; this.sitter(s.x + u * c + v * e, s.z - u * e + v * c, side > 0 ? -a : Math.PI - a, id + i, table && i > 1 && own > 0.6, 0.46, h21(id, i + 5) < (table ? 0.7 : 0.4) ? 0.8 : 0); }
  }
  /** Tables of a market, rows of x and z in tenths of a metre and the way the seller looks, in degrees from north. */
  market(rows: number[][]) { rows.forEach(([x, z, a], i) => { this.keep(this.spots, x / 10, z / 10, { k: 'stand', x: x / 10, z: z / 10, id: i + 80021, r: [(a * Math.PI) / 180] }); for (let u = -4; u <= 4; u += 2) for (let v = -4; v <= 4; v += 2) this.tables.add(Math.round((x / 10 + u) / 2) * 1e6 + Math.round((z / 10 + v) / 2)); }); } private tables = new Set<number>();
  /** Is a market held at a place then, so that no car parks there? */
  trades(x: number, z: number, n: Now) { return this.tables.has(Math.round(x / 2) * 1e6 + Math.round(z / 2)) && trading(n) > 0; }
  private stall(s: Spot, t: number, share: number) {
    if (h21(s.id, this.n.date + 1) >= share || Math.abs(s.x - this.en.rig.pose.x) > this.reach || Math.abs(s.z - this.en.rig.pose.z) > this.reach) return; const a = s.r[0], sx = Math.sin(a), sz = -Math.cos(a), own = h21(s.id, 2);
    this.stand(s.x, s.z, a, 1); this.put('stall', this.base, PAINT.coats[Math.floor(own * PAINT.coats.length)]); this.person(s.x - sx * 0.8, s.z - sz * 0.8, a + Math.sin(t / 6 + own * 30) * 0.35, s.id * 3, false, { arms: 0.35 + Math.max(0, Math.sin(t / 4 + own * 50)) * 0.5 });
    /* who buys goes from table to table along the row */ if (h21(s.id, 5) < 0.75) this.mover(s.id * 3 + 1, t, own, (i) => [s.x + sx * 1 - sz * (i - 1) * 3.4, s.z + sz * 1 + sx * (i - 1) * 3.4], 3, 9 + own * 14, 6, false, [s.x - sx * 40, s.z - sz * 40], { arms: 0.3 });
  }
  fields(f: PitchFile) { f.pitches.forEach((pitch, i) => this.keep(this.spots, pitch[1], pitch[2], { k: 'pitch', x: pitch[1], z: pitch[2], id: i + 90001, r: [], pitch })); }
  /** the share of cyclists that are out now */ private bikes = 0;
  /** Playgrounds near by with children at them now, and how many of their places are taken. */ private lively = new Map<number, number>();
  /** How far a seat of a swing is out, for parkland.ts, which draws it. */
  sway(id: number, at: number, seat: number): number { const k = this.lively.get(id); return (k && swinging(this.clock() / 1000, h21(id * 5 + at, seat + 1), k * 0.6)) || 0; }
  private rider(id: number, m: THREE.Matrix4, by: number) {
    if (this.count >= MOST) return; this.count++; const of = (l: THREE.Color[], j: number) => l[Math.floor(h21(id, j) * l.length)], size = 0.6 + h21(id, 6) * 0.12, top = of(this.warm ? PAINT.shirts : PAINT.coats, 3), legs = of(PAINT.legs, 5), skin = of(PAINT.skin, 4), kick = 1.2 + by * 0.6;
    this.J.makeScale(size, size, size).setPosition(0, -SWING.chain - 0.8 * size, 0); this.base.multiplyMatrices(m, this.J); this.put('body', this.base, top); this.put('head', this.base, skin); this.put('hair', this.base, of(PAINT.hair, 7)); for (const e of [-0.095, 0.095]) this.joint('leg', e, 0.88, kick, legs); for (const e of [-0.255, 0.255]) this.joint('arm', e, 1.36, 2.65, this.warm ? skin : top);
  }
  /** A ball, `r` metres in radius: with one of them, or on its way to the next. */
  private ball(s: Spot, t: number, at: [number, number][], [keep, fly, r, held, arc]: number[], c: THREE.Color, sides = false) {
    if (at.length < 2 || this.count >= MOST) return; const [i, j, k, had] = pass(t, s.id + 77, at.length, keep, fly, sides), a = at[i], b = at[j], p = this.en.rig.pose, x = a[0] + (b[0] - a[0]) * k + (k ? 0 : 0.35), z = a[1] + (b[1] - a[1]) * k + (k ? 0 : 0.35); if (Math.hypot(x - p.x, z - p.z) > 160) return;
    const y = !k && held > 0.8 && !sides ? /* bounced */ r + Math.abs(Math.cos(had * 5)) * (held - r) : held + arc * 4 * k * (1 - k); this.stand(x, z, 0, r, Math.max(r, y) - 0.03); this.put('ball', this.base, c);
  }
  /** Someone who runs or walks from place to place, and does something at each. */
  private mover(id: number, t: number, own: number, at: (i: number) => [number, number], n: number, stay: number, v: number, child: boolean, look: [number, number], rest: Pose, shirt?: number): [number, number] {
    const go = 3.2, [i, j, k] = hop(t, own, id, n, stay, go), a = at(i), b = at(j), far = Math.hypot(b[0] - a[0], b[1] - a[1]), s = k * k * (3 - 2 * k), x = a[0] + (b[0] - a[0]) * s, z = a[1] + (b[1] - a[1]) * s, moving = k > 0.02 && k < 0.98 && far > 0.5, haste = far / go > (child ? 1.3 : 2);
    this.person(x, z, moving ? Math.atan2(b[0] - a[0], a[1] - b[1]) : Math.atan2(look[0] - x, z - look[1]), id, child, moving ? { step: Math.min(0.8, (far / go) * 0.28), gone: s * far, /* a whole number of strides, so that they start and end standing */ stride: far / Math.max(1, Math.round(far / (haste ? 1.9 : child ? 1 : 1.4))), run: haste, wave: haste ? 0.8 : 0.6, much: Math.min(1, 6 * k * (1 - k)) } : rest, 0, shirt); return [x, z];
  }
  /** Where one is on a path who goes to and fro on it: x, z, which way (0 is north), or null when that is out of sight. */
  private place(q: Path, s: number, back: boolean): [number, number, number] | null {
    let j = 1; while (j < q.at.length - 1 && q.at[j] < s) j++; const k = (s - q.at[j - 1]) / (q.at[j] - q.at[j - 1] || 1), ax = q.p[j * 2 - 2], az = q.p[j * 2 - 1], bx = q.p[j * 2], bz = q.p[j * 2 + 1], x = ax + (bx - ax) * k, z = az + (bz - az) * k;
    return Math.abs(x - this.en.rig.pose.x) > this.reach || Math.abs(z - this.en.rig.pose.z) > this.reach ? null : [x, z, Math.atan2(bx - ax, az - bz) + (back ? Math.PI : 0)];
  }
  /** Someone on a bicycle, who leans forward to the bar and turns the pedals. */
  private cyclist(x: number, z: number, head: number, id: number, beat: number) {
    if (this.count >= MOST) return; this.count++; const of = (l: THREE.Color[], j: number) => l[Math.floor(h21(id, j) * l.length)], top = of(this.warm ? PAINT.shirts : PAINT.coats, 3), skin = of(PAINT.skin, 4), legs = of(PAINT.legs, 5), lean = -0.6;
    this.stand(x, z, head, 0.95 + h21(id, 6) * 0.1); this.note(id, x, this.base.elements[13] + 0.9, z, 2, 'Cyclist', this.way); this.put('bike', this.base, of(PAINT.shirts, 13)); const own = this.base.clone(), set = (y: number, zz: number, a: number, down: number) => { this.J.makeRotationX(a); this.J.setPosition(0, y - down * Math.cos(a), zz - down * Math.sin(a)); this.base.multiplyMatrices(own, this.J); };
    set(0.98, 0.2, 0, 0); const near = this.near(x, z); for (const e of [-1, 1]) if (near) this.leg(e * 0.085, 0, 0, [...bend(0.15 + Math.cos(beat) * e * 0.16, 0.98 - 0.28 - ANKLE - Math.sin(beat) * e * 0.16), -0.15], legs); else this.joint('leg', e * 0.095, 0, 0.2 + Math.sin(beat) * e * 0.26, legs);
    set(0.98, 0.2, lean, 0.84); if (near) { this.put('seat', this.base, legs); this.trunk(top, skin, of(PAINT.shirts, 14)); for (const e of [-0.225, 0.225]) this.limb(e, 1.38, 1.24, 0.35, top, this.warm ? skin : top, skin); return; } this.put('body', this.base, top); this.put('head', this.base, skin); this.put('hair', this.base, of(PAINT.shirts, 14)); /* a helmet */ for (const e of [-0.235, 0.235]) this.joint('arm', e, 1.38, 1.24, this.warm ? skin : top);
  }
  /** Both ends of a path, for one who goes on and for one who comes back. */ private ends(q: Path): [[End, End], [End, End]] { if (!q.ends) { const a = { x: q.p[0], z: q.p[1] }, b = { x: q.p[q.p.length - 2], z: q.p[q.p.length - 1] }; q.ends = [[a, b], [b, a]]; } return q.ends; }
  private walk(q: Path, t: number, share: number) {
    const ends = this.ends(q);
    if (q.ride && this.bikes) for (let i = 0, n = Math.floor(q.L / 300 + h21(q.id, 21)); i < n; i++) { if (h21(q.id + 5, i + 9) >= this.bikes) continue; const own = h21(q.id + 6, i + 1), v = 3.8 + own * 2, [s, back] = along(t + own * 5000, q.L, v), at = this.place(q, s, back); if (at) this.way = ends[back ? 1 : 0], this.cyclist(at[0], at[1], at[2], q.id * 37 + i + 300007, t * 7 + own * 9); }
    const many = q.busy ? (q.L * q.busy[1]) / 1000 : 0, park = q.busy?.[0] === PARK, n = q.busy ? Math.floor(many + h21(q.id, 1)) : Math.max(1, Math.round(q.L / 110)); for (let i = 0; i < n; i++) {
      const own = h21(q.id + 1, i + 1); if (h21(q.id + 3, i + 5) >= share) continue; const run = own > (park ? 1 : q.busy ? 0.97 : 0.78), v = run ? 2.6 + own * 0.6 : 1.15 + own * 0.35, [s, back] = along(t + own * 5000, q.L, v), at = this.place(q, s, back); if (!at) continue;
      this.way = ends[back ? 1 : 0]; const [x, z, head] = at, c = Math.cos(head), e = Math.sin(head), id = q.id * 31 + i, side = q.busy ? 0.1 + h21(id, 12) * 0.7 : 0.5, gone = t * v, step = run ? 0.62 : 0.42; this.person(x + c * side, z + e * side, head, id, false, { step, gone, run, arms: run ? 0.5 : 0, wave: run ? 0.8 : 0.6 });
      if (own < 0.3) this.person(x + c * (side + 0.75), z + e * (side + 0.75), head, id + 7001, h21(id, 9) < (park ? 0.6 : 0.3), { step, gone, run, wave: 0.6 }); else if (own < (park ? 0 : q.busy ? 0.34 : 0.48) && this.count < MOST) { this.stand(x + c * (side + 0.7) + e * 1.1, z + e * (side + 0.7) - c * 1.1, head + Math.sin(t / 3 + own * 40) * 0.15, 0.8 + h21(id, 10) * 0.45); this.put('dog', this.base, PAINT.hair[Math.floor(h21(id, 11) * PAINT.hair.length)]); }
    }
  }
  private play(s: Spot, t: number, share: number) {
    this.lively.set(s.id, share); for (let i = HEAD; i + 3 < s.play!.length; i += 4) if (s.play![i] === 1) { const [, x10, z10, turn] = s.play!.slice(i, i + 4) as number[], x = x10 / 10, z = z10 / 10; if (Math.abs(x - this.en.rig.pose.x) < this.reach && Math.abs(z - this.en.rig.pose.z) < this.reach) for (let n = 0; n < 4; n++) { const own = h21(s.id * 5 + i, n + 1), by = swinging(t, own, share * 0.6); if (by !== null) this.rider(s.id * 41 + i + n * 7 + (Math.floor(t / SEAT + own * 7) % 997) * 3, hang(this.S, { x, z, a: (turn * Math.PI) / 180 }, n, by, this.en.city.height(x, z)), by); } }
    const n = s.r.length / 2, kids = Math.min(9, 2 + Math.floor(s.play![4] / 90)), at = (own: number) => (i: number): [number, number] => { const a = own * 6.283 + i * 2.4, r = 2.6 + own * 1.4; return [s.r[i * 2] + Math.cos(a) * r, s.r[i * 2 + 1] + Math.sin(a) * r]; }; let here = 0;
    for (let i = 0; i < kids; i++) { if (h21(s.id, i + 20) >= share) continue; here++; const own = h21(s.id, i + 40), id = s.id * 13 + i; this.mover(id, t, own, at(own), Math.max(n, 1), 4 + own * 7, 10, true, [s.x, s.z], { arms: own > 0.6 ? 2.4 + Math.sin(t * 5 + own * 9) * 0.4 : 0.15 }); }
    for (let i = 0; i < Math.ceil(here / 2); i++) { const own = h21(s.id, i + 60), a = own * 6.283, r = Math.sqrt(s.play![4] / Math.PI) + 1.5, x = s.x + Math.cos(a) * r, z = s.z + Math.sin(a) * r; this.person(x, z, Math.atan2(s.x - x, z - s.z) + Math.sin(t / 7 + own * 30) * 0.4, s.id * 17 + i, false, { arms: own > 0.5 ? 0.35 : 0 }); }
  }
  private game(s: Spot, t: number) {
    const l = layout(s.pitch!), sides = [Math.floor(h21(s.id, 2) * SHIRTS.length), 0]; sides[1] = (sides[0] + 3) % SHIRTS.length; if (Math.hypot(l.x - this.en.rig.pose.x, l.z - this.en.rig.pose.z) > this.reach + 80) return;
    const who = (i: number, spots: [number, number][], look: [number, number], stay: number, rest: Pose, child = false) => this.mover(s.id * 23 + i, t, h21(s.id, i + 3), (j) => place(l, ...spots[j]), spots.length, stay, 10, child, place(l, ...look), rest, sides[i % 2]);
    const at: [number, number][] = [], ready: Pose = { arms: 0.55 }, young = h21(s.id, 9) < 0.5;
    if (l.how <= 1) { const b = l.base, d = b / Math.SQRT2; const man = (i: number, u: number, v: number) => { const [x, z] = place(l, u, v), [hx, hz] = place(l, 0, 0); this.person(x, z, Math.atan2(hx - x, z - hz) + Math.sin(t / 5 + i * 2) * 0.2, s.id * 23 + i, young, ready, 0, sides[0]); }; [[0, l.mound], [d + 1, d + 2], [d * 0.45, b * 1.35], [-d * 0.5, b * 1.35], [-d - 1, d + 2], [l.long * 0.42, l.long * 0.55], [0, l.long * 0.74], [-l.long * 0.42, l.long * 0.55], [0, -1.6]].forEach(([u, v], i) => man(i, u, v)); const [x, z] = place(l, -0.9, 0), [mx, mz] = place(l, 0, l.mound), home = place(l, 0, -1.2); this.person(x, z, Math.atan2(mx - x, z - mz), s.id * 23 + 10, young, { arms: 1.1 }, 0, sides[1]); /* pitched, and thrown back */ this.ball(s, t, [[mx, mz], home], [3.5, l.mound / 22, 0.07, 0.75, 0.5], BALLS[0], true); return; }
    if (l.how === 5 || l.how === 6) { const n = l.how === 6 || h21(s.id, 4) > 0.6 ? 4 : 2, v = l.len * (l.how === 6 ? 0.34 : 0.48), u = l.wid * 0.25; for (let i = 0; i < n; i++) { const e = i % 2 ? 1 : -1, m = n === 2 ? 0 : i < 2 ? -u : u; at.push(who(i, [[m - u * 0.7, v * e], [m + u * 0.7, v * e], [m, v * e * 0.8]], [0, 0], 1.2, { arms: 0.8 })); } this.ball(s, t, at, [0, l.how === 6 ? 0.9 : 1.25, 0.06, 0.9, l.how === 6 ? 0.7 : 1.1], BALLS[5], true); return; }
    const n = l.how === 4 || l.how === 12 ? 6 : l.how === 7 || l.how === 8 ? 8 : 14, net = l.how === 7 || l.how === 8; for (let i = 0; i < n; i++) { const e = i % 2 ? 1 : -1, spots = Array.from({ length: 5 }, (_, j): [number, number] => { const a = h21(s.id * 23 + i, j + 70) - 0.5, b = h21(s.id * 23 + i, j + 80); return [a * l.wid * 0.85, net ? e * (0.06 + b * 0.4) * l.len : (b - 0.5) * l.len * 0.8]; }); at.push(who(i, spots, [0, 0], net ? 4 : 1.4, ready, young && !net)); }
    const b = PASSES[l.how]; if (b) this.ball(s, t, at, b, BALLS[l.how] ?? BALLS[3], net);
  }
  private door(s: Spot, t: number, share: number) {
    for (let i = 3; i + 1 < s.r.length; i += 2) { let dx = s.r[i] / 10, dz = s.r[i + 1] / 10; const c0 = this.car(s.x + dx, s.z + dz); if (c0) { dx = c0[0] - s.x; dz = c0[1] - s.z; /* they get out beside it */ const l = Math.hypot(dx, dz) || 1; dx -= (dx / l) * 2.2; dz -= (dz / l) * 2.2; } const L = Math.hypot(dx, dz) || 1, own = h21(s.id, i), u = t + own * ROUND, turn = Math.floor(u / ROUND) % 9973; if (h21(s.id * 7 + i, turn + 1) >= share) continue;
      const v = visit(u % ROUND, L / 1.3, STAY); if (!v) continue; const [k, back] = v, car: End = { x: s.x + dx, z: s.z + dz, lot: true }, door: End = { x: s.x, z: s.z, door: s.r[0] }; this.way = back ? [door, car] : [car, door]; const x = s.x + dx * (1 - k), z = s.z + dz * (1 - k), head = Math.atan2(-dx, dz) + (back ? Math.PI : 0), id = s.id * 29 + i + turn * 101, gone = t * 1.3, kid = s.r[0] === SCHOOL; this.person(x, z, head, id, kid && own > 0.35, { step: 0.42, gone, wave: 0.6 });
      if (own > 0.55) { const c = Math.cos(head) * 0.8, e = Math.sin(head) * 0.8; this.person(x + c, z + e, head, id + 3, own > 0.8, { step: 0.42, gone, wave: 0.6 }); } }
  }
  private lawn(s: Spot, t: number, share: number) {
    /* another lot of lawns every twenty minutes, so that no house has a habit */ if (h21(s.id, (Math.floor(t / 1200) % 9973) + 1) >= share) return; const [ax, az, bx, bz] = s.r.map((v) => v / 10), L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, own = h21(s.id, 2), id = s.id + Math.floor(t / 1200) % 997;
    if (own < 0.25) { const x = s.x + Math.sin(own * 90) * 1.5, z = s.z; this.person(x, z, own * 25 + Math.sin(t / 11) * 0.6, id, false, { arms: 0.7 + Math.sin(t * 2.4) * 0.25, wave: 0 }); if (this.count < MOST) this.put('rake', this.base, PAINT.as); return; }
    const row = 5, way = Math.floor((t * 0.9) / L), lane = way % (2 * row - 2), w = (Math.abs(lane - (row - 1)) - (row - 1) / 2) * 0.95, [q, back] = along(t, L, 0.9), x = ax + ux * q - uz * w, z = az + uz * q + ux * w, head = Math.atan2(ux, -uz) + (back ? Math.PI : 0); this.person(x, z, head, id, false, { step: 0.34, gone: t * 0.9, arms: 0.75, wave: 0 }); this.stand(x + Math.sin(head) * 1.15, z - Math.cos(head) * 1.15, head, 1); this.put('mower', this.base, PAINT.as);
  }
  /** Three who keep the grounds: one on a riding mower, one with a string trimmer along the edge and one with a blower. */
  private crew(s: Spot, t: number, share: number) {
    if (h21(s.id, (Math.floor(t / 2400) % 9973) + 1) >= share) return; const [ax, az, bx, bz] = s.r.map((v) => v / 10), L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, id = s.id + (Math.floor(t / 2400) % 997), shirt = Math.floor(h21(id, 3) * SHIRTS.length), on = (q: number, w: number): [number, number] => [ax + ux * q - uz * w, az + uz * q + ux * w], ahead = Math.atan2(ux, -uz);
    const row = 5, way = Math.floor((t * 1.7) / L), lane = way % (2 * row - 2), [q, back] = along(t, L, 1.7), [x, z] = on(q, (Math.abs(lane - (row - 1)) - (row - 1) / 2) * 1.5); if (this.count < MOST) { this.count++; this.stand(x, z, ahead + (back ? Math.PI : 0), 0.78); this.note(id, x, this.base.elements[13] + 0.8, z, 2.4, '', null); this.put('tractor', this.base, PAINT.mower); }
    for (const e of [-1, 1]) { const own = h21(id, 5 + e), [d, turned] = along(t + own * 700, L, 0.35), [u, v] = on(d, e * 4.6), had = this.count; this.person(u, v, ahead + (turned ? Math.PI : 0) + Math.sin(t * 1.3 + own * 9) * 0.35, id + 13 + e, false, { step: 0.16, gone: t * 0.35, stride: 0.7, arms: 0.75, wave: 0 }, 0, shirt); if (this.count > had) this.put(e < 0 ? 'trimmer' : 'blower', this.base, PAINT.as); }
  }
  update() {
    const en = this.en, p = en.rig.pose, more = en.city.more, show = this.on() && !!en.city.heightData && en.mpp < SMALL * more && (this.paths.size > 0 || this.spots.size > 0); this.count = 0; this.movers.clear(); this.lively.clear(); this.group.visible = show; if (!show) { for (const b of this.batch.values()) b.flush(); return; }
    this.frame++; const t = this.clock() / 1000, n = (this.n = this.now()); this.warm = n.temp > 15; this.reach = Math.min(700, p.dist * 1.2 + 80); const R = this.reach + 60, stroll = (this.bikes = cycling(n), strolling(n)), kids = this.drawn.play() ? playing(n) : 0, mow = U.uGrass.value > 0.5 ? mowing(n) : 0, crews = U.uGrass.value > 0.5 ? crewing(n) : 0, field = this.drawn.pitch(), full = [crowded(TOWN, n), crowded(PARK, n)], sells = trading(n);
    /* the nearest squares first, as there is a most */ const near: [number, string][] = []; for (let i = Math.floor((p.x - R) / SQUARE); i <= Math.floor((p.x + R) / SQUARE); i++) for (let j = Math.floor((p.z - R) / SQUARE); j <= Math.floor((p.z + R) / SQUARE); j++) near.push([Math.hypot((i + 0.5) * SQUARE - p.x, (j + 0.5) * SQUARE - p.z), `${i},${j}`]); near.sort((a, b) => a[0] - b[0]);
    for (const [, k] of near) {
      for (const s of this.spots.get(k) ?? []) { if (Math.abs(s.x - p.x) > R + 60 || Math.abs(s.z - p.z) > R + 60) continue; this.word = s.k === 'lawn' || s.k === 'crew' || (s.k === 'door' && s.r[0] === HOMES) ? '' : PERSON; this.way = null; if (s.k === 'door') this.door(s, t, calling(s.r[0], n)); else if (s.k === 'play') { if (kids) this.play(s, t, kids * (0.35 + h21(s.id, 1) * 0.65)); } else if (s.k === 'lawn') { if (mow) this.lawn(s, t, mow); } else if (s.k === 'seat') { if (kids || stroll) if (this.drawn.play()) this.rest(s, t, resting(n, s.r[0] === 1)); } else if (s.k === 'stand') { if (sells) this.stall(s, t, sells); } else if (s.k === 'crew') { if (crews) this.crew(s, t, crews); } else if (field && h21(s.id, (Math.floor(t / 3600) % 9973) + 1) < sporting(s.pitch![0], n)) this.game(s, t); }
      for (const q of this.paths.get(k) ?? []) if (q.seen !== this.frame) { q.seen = this.frame; this.word = PERSON; const share = q.busy ? full[q.busy[0]] : stroll; if (share) this.walk(q, t, share); }
    }
    for (const b of this.batch.values()) b.flush();
  }
}
