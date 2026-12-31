/**
 * Made-up cars in the painted stalls of car parks (engine/stalls.ts). How full a lot is follows from the hour and a number of its own: the map does not know what most lots are for, and nobody counts
 * the cars. Those that stand still are only put together again when the view has moved or a minute has passed; now and then one pulls out or comes in (live/parking.ts).
 */
import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { h21, PAINT } from './cars.ts';
import { Batch, MODELS } from './models.ts';
import { crosses, LONGEST, trip, type Trip, where } from './parking.ts';
import { Leaving, PATIENT } from './leaving.ts';
import { calling, CIVIC, EVENTS, FOOD, HOMES, inTerm, type Now, SCHOOL, SEASON, WORSHIP } from './people.ts';
import { Seen, WORDS } from './movers.ts';
import type { Drive } from '../engine/yards.ts';

const COATS = PAINT.map((c) => new THREE.Color(c).multiplyScalar(0.8));
const KINDS: [string, number][] = [['sedanparked', 0.34], ['suvparked', 0.68], ['pickupstill', 0.84], ['hatchparked', 0.93], ['minivanparked', 1]];
/** what each is once it drives, with its lights */
export const DRIVEN: Record<string, string> = { sedanparked: 'sedan', suvparked: 'suv', pickupstill: 'pickup', hatchparked: 'hatch', minivanparked: 'minivan' };
const STILL = new Map(Object.entries(DRIVEN).map(([a, b]) => [b, a])), TAKES: ReadonlySet<string> = new Set(STILL.keys());
/** The share of a lot's stalls that are taken where nothing is known of it: nearly none at night. `own` 0 to 1 is the lot's own number. */
export function full(hour: number, weekend: boolean, own: number): number {
  const S = (a: number, b: number) => { const k = Math.min(1, Math.max(0, (hour - a) / (b - a))); return k * k * (3 - 2 * k); }, day = S(6, 10) * (1 - S(17, 22)), size = 0.35 + h21(own * 977, 5) * 0.65;
  return (0.03 + (weekend ? 0.42 : 0.55) * day) * size;
}
/** The same where the map knows what is beside the lot. Schools are full through the lessons, not only when people come and go. */
export function fullBy(kind: number, n: Now, own: number): number {
  const size = 0.55 + own * 0.45; if (kind === SCHOOL) return size * (n.day > 0 && n.day < 6 && inTerm(n.month, n.date) && n.hour > 7.3 && n.hour < 16.2 ? 0.8 : 0.05);
  const day = n.hour > 9.5 && n.hour < 20; if (kind === HOMES) return size * (n.hour > 8 && n.hour < 17 && n.day > 0 && n.day < 6 ? 0.4 : 0.8);
  /* open in the warm months, as far as anyone knows here; and no calendar says when there is a game */ if (kind === SEASON) return size * (day && n.month > 4 && n.month < 10 ? 0.6 : 0.03); if (kind === EVENTS) return size * 0.03;
  return size * Math.max(0.02, calling(kind, { ...n, rain: 0 }) * (kind === WORSHIP ? 0.85 : kind === FOOD ? 0.8 : kind === CIVIC ? 1 : 0.9));
}
const /** the share of driveways with a car, and of those with room for two that have both */ ONE = 0.42, BOTH = 0.38, /** metres of a driveway that a car takes, and that stay free for the walk along the street */ CAR = 5.6, WALK = 1.6;
/**
 * Cars left standing in the driveways of a tile: x, z, the way they point, and two numbers of their own from 0 to 1. Which driveways have one is drawn by lot for each `day`, and stays so all day long: the
 * map knows nothing of who lives where, and nobody is to read from it when a home is empty.
 */
export function inDrives(drives: Drive[], cx: number, cz: number, day: number): [number, number, number, number, number][] {
  const out: [number, number, number, number, number][] = [];
  for (const d of drives) {
    const L = Math.hypot(d.sx - d.x, d.sz - d.z); if (L < CAR + WALK) continue; const a = Math.round((cx + d.x) * 2) * 13, b = Math.round((cz + d.z) * 2) * 7 + (day % 977) * 131; if (h21(a, b) >= ONE) continue;
    const ux = (d.sx - d.x) / L, uz = (d.sz - d.z) / L, two = h21(a + 5, b + 3) < BOTH, wide = d.wide >= 5, side = !wide ? 0 : h21(a + 9, b) < 0.5 ? 1.35 : -1.35;
    const put = (along: number, over: number, k: number) => { const u = h21(a + k, b + 11), v = h21(a + k + 4, b + 17), s = along + (u - 0.5) * 0.5, o = over + (v - 0.5) * 0.25, out1 = h21(a + k + 8, b + 23) < 0.15 ? 1 : -1; out.push([d.x + ux * s - uz * o, d.z + uz * s + ux * o, Math.atan2(ux * out1, -uz * out1) + (v - 0.5) * 0.06, u, v]); };
    /* most stand close before the garage; on a long one some are left further out */ const from = 3.1 + (L > 3 * CAR && h21(a + 2, b + 29) < 0.3 ? CAR : 0); put(from, side, 1);
    if (two && wide) put(3.1, -side, 31); else if (two && from + 1.5 * CAR + WALK < L) put(from + CAR, 0, 31);
  }
  return out;
}
/** metres per pixel beyond which they are not drawn, how many at most, and metres in a square of the table of them */
const FAR = 0.6, MOST = 2600, CELL = 8, /** seconds until a stall may change hands */ TURN = 3000;
const NONE = [0, 0, 0];
interface Mover { /** its stall */ key: number; o: Trip; cx: number; cz: number; x: number; z: number; head: number; k: string; coat: THREE.Color; paint: string; seed: number; comes: boolean; /** when it starts, in seconds */ from: number }
/** What tools/bake/driveways.py writes: an index, and files of rows of x, z at the house's end of a driveway and metres from there to its other end, all in tenths of a metre. */
export interface DrivewayIndex { asOf: string; cell: number; cells: string[] }
export const mapped = (rows: number[][]): Drive[] => rows.map(([x, z, dx, dz]) => ({ x: x / 10, z: z / 10, sx: (x + dx) / 10, sz: (z + dz) / 10, wide: 3, paved: 'concrete' }));
/** milliseconds of one frame that go into the next picture of parked cars at least */ const SLICE = 2;
export class Parked {
  /** driveways that the map has, by squares of `cell` metres, those not asked for yet, and how to ask */ private real = new Map<string, Drive[]>(); private cell = 0; private unasked = new Set<string>(); private get: ((k: string) => Promise<number[][]>) | null = null;
  driveways(d: DrivewayIndex, get: (k: string) => Promise<number[][]>) { this.cell = d.cell; this.unasked = new Set(d.cells); this.get = get; }
  /** Those around a place; what is missing is fetched. */
  private around(x: number, z: number, r: number) {
    const out: { cx: number; cz: number; drives: Drive[] }[] = []; if (!this.cell) return out;
    for (let i = Math.floor((x - r) / this.cell); i <= Math.floor((x + r) / this.cell); i++) for (let j = Math.floor((z - r) / this.cell); j <= Math.floor((z + r) / this.cell); j++) {
      const k = `${i}_${j}`, l = this.real.get(k); if (l) out.push({ cx: 0, cz: 0, drives: l }); else if (this.unasked.delete(k)) void this.get!(k).then((q) => { this.real.set(k, mapped(q)); }).catch(() => { setTimeout(() => this.unasked.add(k), 20e3); });
    }
    return out;
  }
  movers = new Seen('parked'); /** those in the driveways of a tile, on one day */ private left = new WeakMap<Drive[], { day: number; at: ReturnType<typeof inDrives> }>();
  group = new THREE.Group(); count = 0; private batch = new Map<string, Batch>(); private at = { x: 0, z: 0, dist: 0, slot: -1, tiles: 0, hour: -1, day: -1 }; private shown = new Map<number, [number, number][]>(); private taken = new Set<number>(); private M = new THREE.Matrix4(); private drawn = false;
  /** those who drive out onto the street */ leaving = new Leaving((x, z) => Math.max(0, this.en.city.height(x, z)));
  /** stalls that stay empty until their next turn, as nobody came along who could take them */ private empty = new Set<number>();
  /** what stands in a stall if it came from the street traffic, by stall */ private guests = new Map<number, { k: string; coat: THREE.Color; paint: string; seed: number }>();
  /** how many drive now */ going = 0; private moving: Mover[] = []; private trips = new Map<number, Trip | null>(); private wheels = new Map<string, Batch>(); private E = new THREE.Euler(0, 0, 0, 'YXZ');
  constructor(private en: Engine, private on: () => boolean, private clock: () => number, private now: () => Now, /** what is behind the door nearest to a place */ private kind: (x: number, z: number) => number | null = () => null, /** is something else going on there at that time, such as a market? */ private busy: (x: number, z: number, n: Now) => boolean = () => false) { this.group.visible = false; en.scene.add(this.group); }
  /** A place where something else stands, such as a police car of a station's lot. */
  keepOff(x: number, z: number) { for (const a of [-4, 0, 4]) for (const b of [-4, 0, 4]) this.taken.add(Math.floor((x + a) / 4) * 1e6 + Math.floor((z + b) / 4)); this.at.slot = -1; }
  /** Look again: more is known. */
  again() { this.at.slot = -1; this.beside.clear(); } private beside = new Map<number, number | null>();
  private what(x: number, z: number) { const k = Math.floor(x / 24) * 1e6 + Math.floor(z / 24); let v = this.beside.get(k); if (v === undefined) this.beside.set(k, (v = this.kind(x, z))); return v; }
  /** The nearest car within `r` metres that is drawn now. */
  near(x: number, z: number, r = 9): [number, number] | null { if (!this.group.visible) return null; let best: [number, number] | null = null; const i = Math.floor(x / CELL), j = Math.floor(z / CELL), n = Math.ceil(r / CELL); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const q of this.shown.get((i + a) * 1e6 + j + b) ?? []) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < r) { r = d; best = q; } } return best; }
  private share(x: number, z: number, n: Now, weekend: boolean, own: number) { if (this.busy(x, z, n)) return 0; const k = this.what(x, z); return k === null ? full(n.hour, weekend, own) : fullBy(k, n, own); }
  /** The next picture of those that stand, put together over some frames so that none of them waits for it; the last one stays until it is done. */
  private work: Generator<void> | null = null; private next: { k: string; c: THREE.Color; m: THREE.Matrix4 }[] = [];
  private put(k: string, c: THREE.Color) { this.next.push({ k, c, m: this.M.clone() }); }
  private lay(k: string, c: THREE.Color, m: THREE.Matrix4) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); b.add(m, c, -1, 0); }
  private clear() { this.work = null; if (!this.drawn) { this.at.slot = -1; return; } this.drawn = false; this.count = this.going = 0; this.moving.length = 0; this.shown.clear(); this.at.slot = -1; for (const m of [this.batch, this.wheels]) for (const b of m.values()) b.flush(); }
  update() {
    const en = this.en, p = en.rig.pose, more = en.city.more, show = this.on() && !!en.city.heightData && en.mpp < FAR * more; this.group.visible = show; if (!show) { this.clear(); return; }
    const reach = Math.min(900 * more, p.dist * 1.4 + 120), slot = Math.floor(this.clock() / 60000), n0 = this.now(), { hour, day } = n0, tiles = [...en.city.stalls(p.x, p.z, reach)], homes = [...en.city.driveways(p.x, p.z, reach), ...this.around(p.x, p.z, reach)], loaded = tiles.length + homes.length * 1000, was = this.at;
    if (this.work) { if (this.work.next().done) this.work = null; this.move(); return; }
    if (was.slot === slot && was.tiles === loaded && Math.abs(was.hour - hour) < 0.2 && was.day === day && Math.hypot(p.x - was.x, p.z - was.z) < was.dist * 0.12 && Math.abs(p.dist / was.dist - 1) < 0.15) { this.move(); return; } this.at = { x: p.x, z: p.z, dist: p.dist, slot, tiles: loaded, hour, day };
    this.work = this.build({ x: p.x, z: p.z }, reach, n0, tiles, homes); if (this.work.next().done) this.work = null; this.move();
  }
  private *build(p: { x: number; z: number }, reach: number, n0: Now, tiles: { cx: number; cz: number; at: Float32Array; out?: Float32Array }[], homes: { cx: number; cz: number; drives: Drive[] }[]): Generator<void> {
    const en = this.en, more = en.city.more, { hour, day } = n0, slice = Math.max(SLICE, Math.min(250, en.frameMs) * 0.08); let end = performance.now() + slice, c = 0; const late0 = () => (++c & 31) === 0 && performance.now() > end;
    let count = 0; const shown: typeof this.shown = new Map(), moving: Mover[] = []; this.next = []; const today = Math.floor(n0.month * 31 + n0.date), standing = homes.map(({ cx, cz, drives }) => { const l = this.left.get(drives); if (l?.day === today) return { cx, cz, at: l.at }; const at = inDrives(drives, cx, cz, today); this.left.set(drives, { day: today, at }); return { cx, cz, at }; }); let far = reach * 1.15; const most = MOST * more; /* too many: only the nearest */ { const steps = 24, n = new Array<number>(steps).fill(0); for (const { cx, cz, at } of tiles) for (let i = 0; i < at.length; i += 5) { const d = Math.max(Math.abs(cx + at[i] - p.x), Math.abs(cz + at[i + 2] - p.z)); if (d < far) n[Math.floor((d / far) * steps)] += 0.6; } for (const { cx, cz, at } of standing) for (const q of at) { const d = Math.max(Math.abs(cx + q[0] - p.x), Math.abs(cz + q[1] - p.z)); if (d < far) n[Math.floor((d / far) * steps)]++; } let sum = 0; for (let k = 0; k < steps; k++) if ((sum += n[k]) > most) { far *= Math.max(1, k) / steps; break; } }
    const sec = this.clock() / 1000, rest = day === 0 || day === 6, n1 = { ...n0 }, old = this.trips, trips: typeof this.trips = new Map();
    for (const { cx, cz, at, out } of tiles) for (let i = 0; i < at.length; i += 5) {
      if (late0()) { yield; end = performance.now() + slice; }
      const x = cx + at[i], z = cz + at[i + 2]; if (Math.abs(x - p.x) > far || Math.abs(z - p.z) > far) continue; const id = Math.round(x * 2) % 8191, on = Math.round(z * 2) % 8191; if (this.taken.has(Math.floor(x / 4) * 1e6 + Math.floor(z / 4))) continue;
      /* one stall after another changes, each every fifty minutes; whether a car comes is decided by the hour at which it does, so that nothing changes in between */ const u0 = sec / TURN + h21(id, on), e = Math.floor(u0), since = (u0 - e) * TURN, until = TURN - since, lot = h21(at[i + 4] + 1, Math.abs(Math.round(cx)) % 997), here = (k: number) => { n1.hour = (hour + ((k - u0) * TURN) / 3600 + 48) % 24; return h21(id + (k % 997), on + 3) < this.share(x, z, n1, rest, lot); };
      const is = here(e), soon = until < 66 && here(e + 1) !== is, late = !soon && since < LONGEST + PATIENT && here(e - 1) !== is; const stall = (id + 8191) * 16384 + on + 8191; if (!is && !late) this.guests.delete(stall); if (this.empty.has(stall)) { if (is || soon || late) continue; this.empty.delete(stall); } if (!is && !soon && !late) continue; const guest = this.guests.get(stall);
      const u = h21(id + 1, on + 7), v = h21(id + 5, on + 2), k = guest?.k ?? KINDS.find((q) => u < q[1])![0], turn = at[i + 3], head = turn + (v < 0.2 ? Math.PI : 0) + (v - 0.5) * 0.05, s = Math.sin(head), n = Math.cos(head), off = (h21(id + 9, on) - 0.5) * 0.3, X = x + n * off, Z = z + s * off, coat = guest?.coat ?? COATS[Math.floor(v * COATS.length)];
      if ((soon || late) && out) { const comes = soon ? !is : is, key = ((id + 8191) * 16384 + on + 8191) * 2 + Number(comes); let o = old.get(key); if (o === undefined) { o = trip(out, X - cx, Z - cz, turn, comes, v >= 0.2); if (o && crosses(o, at, X - cx, Z - cz)) o = null; } trips.set(key, o); if (o) { moving.push({ key: stall, o, cx, cz, x: X, z: Z, head, k, coat, paint: guest?.paint ?? PAINT[Math.floor(v * COATS.length)], seed: guest?.seed ?? u, comes, from: soon ? sec + until : sec - since }); continue; } } if (!is) continue;
      this.M.set(n, 0, -s, X, 0, 1, 0, Math.max(0, en.city.height(x, z)) + 0.04, s, 0, n, Z, 0, 0, 0, 1);
      this.put(k, coat); count++; const key = Math.floor(x / CELL) * 1e6 + Math.floor(z / CELL), l = shown.get(key); if (l) l.push([x, z]); else shown.set(key, [[x, z]]);
    }
    for (const { cx, cz, at } of standing) for (const [dx, dz, head, u, v] of at) {
      if (late0()) { yield; end = performance.now() + slice; }
      const x = cx + dx, z = cz + dz; if (Math.abs(x - p.x) > far || Math.abs(z - p.z) > far || this.taken.has(Math.floor(x / 4) * 1e6 + Math.floor(z / 4))) continue;
      const s = Math.sin(head), n = Math.cos(head), a = en.city.height(x + s * 1.4, z - n * 1.4), b = en.city.height(x - s * 1.4, z + n * 1.4); this.E.set(Math.atan2(a - b, 2.8), -head, 0); this.M.makeRotationFromEuler(this.E).setPosition(x, Math.max(0, (a + b) / 2) + 0.09, z);
      this.put(KINDS.find((q) => u < q[1])![0], COATS[Math.floor(v * COATS.length)]); count++;
    }
    this.count = count; this.shown = shown; this.trips = trips; this.moving = moving; this.drawn = true; for (const { k, c, m } of this.next) this.lay(k, c, m); this.next = []; for (const b of this.batch.values()) b.flush();
  }
  /** Those that come and go. They have batches of their own, as they are put together again for every picture. */
  private move() {
    const sec = this.clock() / 1000, height = (x: number, z: number) => Math.max(0, this.en.city.height(x, z)); this.going = 0; this.movers.clear();
    this.leaving.begin(); for (const c of this.moving) {
      let t = sec - c.from; if (!c.comes) { t = this.leaving.step(c.o, t, c.cx, c.cz, { kind: DRIVEN[c.k], paint: c.paint, own: c.seed }, (id) => this.movers.passed.set(c.x * 1e4 + c.z, [this.leaving.traffic!.movers, id])); } else t = this.leaving.come(c.o, t, c.cx, c.cz, TAKES, (as, id) => { c.k = STILL.get(as.kind)!; c.paint = as.paint; c.coat = new THREE.Color(as.paint).multiplyScalar(0.8); c.seed = as.own; this.guests.set(c.key, { k: c.k, coat: c.coat, paint: c.paint, seed: c.seed }); this.leaving.traffic!.movers.passed.set(id, [this.movers, c.x * 1e4 + c.z + 0.5]); }, () => this.empty.add(c.key)); if (t === Infinity) continue; const stands = c.comes ? t >= c.o.T : t < 0; if (!stands && (t < 0 || t >= c.o.T)) continue; let { x, z, head } = c; if (!stands) { const q = where(c.o, t), r = c.comes ? this.leaving.rest(c.o, t) : NONE; x = c.cx + q[0] + r[0]; z = c.cz + q[1] + r[1]; head = q[2] + r[2]; this.going++; }
      const s = Math.sin(head), n = Math.cos(head), k = stands ? c.k : DRIVEN[c.k], a = height(x + s * 1.4, z - n * 1.4), b = height(x - s * 1.4, z + n * 1.4); this.E.set(stands ? 0 : Math.atan2(a - b, 2.8), -head, 0); this.M.makeRotationFromEuler(this.E).setPosition(x, (stands ? height(x, z) : (a + b) / 2) + 0.04, z);
      this.movers.add(c.x * 1e4 + c.z + Number(c.comes) * 0.5, x, this.M.elements[13] + 0.8, z, MODELS[k].len, WORDS[DRIVEN[c.k]]);
      let q = this.wheels.get(k); if (!q) this.wheels.set(k, (q = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); q.add(this.M, c.coat, stands ? -1 : c.seed, 0);
    }
    for (const b of this.wheels.values()) b.flush();
  }
}
