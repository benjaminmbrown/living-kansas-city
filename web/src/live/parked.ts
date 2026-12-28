/**
 * Made-up cars in the painted stalls of car parks (engine/stalls.ts). How full a lot is follows from the hour and a number of its own: the map does not know what most lots are for, and nobody counts
 * the cars. They stand still, so they are only put together again when the view has moved or a minute has passed.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { h21, PAINT } from './cars.ts';
import { Batch, MODELS } from './models.ts';
import { calling, CIVIC, EVENTS, FOOD, HOMES, inTerm, type Now, SCHOOL, SEASON, WORSHIP } from './people.ts';

const COATS = PAINT.map((c) => new THREE.Color(c).multiplyScalar(0.8));
const KINDS: [string, number][] = [['sedanparked', 0.34], ['suvparked', 0.68], ['pickupstill', 0.84], ['hatchparked', 0.93], ['minivanparked', 1]];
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
/** metres per pixel beyond which they are not drawn, how many at most, and metres in a square of the table of them */
const FAR = 0.6, MOST = 2600, CELL = 8;
export class Parked {
  group = new THREE.Group(); count = 0; private batch = new Map<string, Batch>(); private at = { x: 0, z: 0, dist: 0, slot: -1, tiles: 0, hour: -1 }; private shown = new Map<number, [number, number][]>(); private taken = new Set<number>(); private M = new THREE.Matrix4(); private drawn = false;
  constructor(private en: Engine, private on: () => boolean, private clock: () => number, private now: () => Now, /** what is behind the door nearest to a place */ private kind: (x: number, z: number) => number | null = () => null) { this.group.visible = false; en.scene.add(this.group); }
  /** A place where something else stands, such as a police car of a station's lot. */
  keepOff(x: number, z: number) { for (const a of [-4, 0, 4]) for (const b of [-4, 0, 4]) this.taken.add(Math.floor((x + a) / 4) * 1e6 + Math.floor((z + b) / 4)); this.at.slot = -1; }
  /** Look again: more is known. */
  again() { this.at.slot = -1; this.beside.clear(); } private beside = new Map<number, number | null>();
  private what(x: number, z: number) { const k = Math.floor(x / 24) * 1e6 + Math.floor(z / 24); let v = this.beside.get(k); if (v === undefined) this.beside.set(k, (v = this.kind(x, z))); return v; }
  /** The nearest car within `r` metres that is drawn now. */
  near(x: number, z: number, r = 9): [number, number] | null { if (!this.group.visible) return null; let best: [number, number] | null = null; const i = Math.floor(x / CELL), j = Math.floor(z / CELL), n = Math.ceil(r / CELL); for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) for (const q of this.shown.get((i + a) * 1e6 + j + b) ?? []) { const d = Math.hypot(q[0] - x, q[1] - z); if (d < r) { r = d; best = q; } } return best; }
  private share(x: number, z: number, n: Now, weekend: boolean, own: number) { const k = this.what(x, z); return k === null ? full(n.hour, weekend, own) : fullBy(k, n, own); }
  private put(k: string, c: THREE.Color, seed: number) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); b.add(this.M, c, seed, 0); }
  private clear() { if (!this.drawn) return; this.drawn = false; this.count = 0; this.shown.clear(); this.at.slot = -1; for (const b of this.batch.values()) b.flush(); }
  update() {
    const en = this.en, p = en.rig.pose, more = en.city.more, show = this.on() && !!en.city.heightData && en.mpp < FAR * more; this.group.visible = show; if (!show) { this.clear(); return; }
    const reach = Math.min(900 * more, p.dist * 1.4 + 120), slot = Math.floor(this.clock() / 60000), n0 = this.now(), { hour, day } = n0, tiles = [...en.city.stalls(p.x, p.z, reach)], was = this.at;
    if (was.slot === slot && was.tiles === tiles.length && Math.abs(was.hour - hour) < 0.2 && Math.hypot(p.x - was.x, p.z - was.z) < was.dist * 0.12 && Math.abs(p.dist / was.dist - 1) < 0.15) return; this.at = { x: p.x, z: p.z, dist: p.dist, slot, tiles: tiles.length, hour };
    this.count = 0; this.shown.clear(); this.drawn = true; let far = reach * 1.15; const most = MOST * more; /* too many: only the nearest */ { const steps = 24, n = new Array<number>(steps).fill(0); for (const { cx, cz, at } of tiles) for (let i = 0; i < at.length; i += 5) { const d = Math.max(Math.abs(cx + at[i] - p.x), Math.abs(cz + at[i + 2] - p.z)); if (d < far) n[Math.floor((d / far) * steps)]++; } let sum = 0; for (let k = 0; k < steps; k++) if ((sum += n[k] * 0.6) > most) { far *= Math.max(1, k) / steps; break; } }
    for (const { cx, cz, at } of tiles) for (let i = 0; i < at.length; i += 5) {
      const x = cx + at[i], z = cz + at[i + 2]; if (Math.abs(x - p.x) > far || Math.abs(z - p.z) > far) continue; const id = Math.round(x * 2) % 8191, on = Math.round(z * 2) % 8191, own = h21(id, on);
      /* one stall after another changes, each about every fifty minutes */ if (h21(id + Math.floor(slot / 50 + own) % 997, on + 3) >= this.share(x, z, n0, day === 0 || day === 6, h21(at[i + 4] + 1, Math.abs(Math.round(cx)) % 997)) || this.taken.has(Math.floor(x / 4) * 1e6 + Math.floor(z / 4))) continue;
      const u = h21(id + 1, on + 7), v = h21(id + 5, on + 2), k = KINDS.find((q) => u < q[1])![0], head = at[i + 3] + (v < 0.2 ? Math.PI : 0) + (v - 0.5) * 0.05, s = Math.sin(head), n = Math.cos(head), off = (h21(id + 9, on) - 0.5) * 0.3; this.M.set(n, 0, -s, x + n * off, 0, 1, 0, Math.max(0, en.city.height(x, z)) + 0.04, s, 0, n, z + s * off, 0, 0, 0, 1);
      this.put(k, COATS[Math.floor(v * COATS.length)], -1); this.count++; const key = Math.floor(x / CELL) * 1e6 + Math.floor(z / CELL), l = this.shown.get(key); if (l) l.push([x, z]); else this.shown.set(key, [[x, z]]);
    }
    for (const b of this.batch.values()) b.flush();
  }
}
