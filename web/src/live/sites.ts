/**
 * Made-up machines and crews on building sites (city.json "sites", made by tools/bake/sites.py). The sites are real, as people have mapped them; what stands on one is
 * not known, so the layer and every site's card say that it is simulated. They work at any hour and on any day, so that there is always something to see. Everything goes
 * by the clock, so everyone sees the same. Nothing here gives light.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { CITY } from '../../../shared/city.ts';
import { U } from '../engine/env.ts';
import { h21 } from './cars.ts';
import { Batch, MODELS } from './models.ts';
import { inTerm } from './people.ts';
import { Figures } from './figures.ts';
import type { BridgeRow } from './bridges.ts';
import type { Moves } from './pushback.ts';
import { Seen, WORDS } from './movers.ts';

/** [x, z, a number of its own, then for each thing: what, metres east and south of there in tenths, the way it points in degrees, how far it drives in tenths of a metre] */
export type SiteRow = [number, number, number, number[]];
export interface SiteFile extends Partial<Moves> { asOf: string; sites: SiteRow[]; /** ground without grass, see bare.ts */ bare?: number[][]; /** at airports: jet bridges, see bridges.ts */ bridges?: BridgeRow[]; /** terminals whose height is not on the map: outline in tenths of a metre, and the usual height */ halls?: [number[], number][] }
/** in the order of tools/bake/sites.py */
export const WHAT = ['digger', 'dozer', 'loader', 'hauler', 'pickup', 'soil', 'worker', 'office', 'framed', 'toilet', /* and on airports: tools/bake/airports.py */ 'gaparked', 'bizparked', 'regionalparked', 'narrowparked', 'wideparked', 'bagtug', 'belt', 'pushback', 'fueler', 'van', /* and where a city's services are: tools/bake/fleets.py */ 'policecar', 'patrol', 'engineparked', 'ladder', 'ambulanceparked', 'bucket', 'watertruck', 'plow', 'sweeper', 'rubbish', 'schoolbus', 'mower', 'golfcart', /* building sites once more */ 'mixer', 'crane', 'grader', 'railtruck', /* bus yards */ 'busparked', /* where waste goes: tools/bake/waste.py */ 'compactor', 'rolloff', 'heap', 'windrow'] as const;
export const TINT: Partial<Record<(typeof WHAT)[number], string[]>> = { pickup: ['#e4e3dd', '#9b2f28', '#2e3f57', '#54585c', '#c8c9c6'], worker: ['#c8682c', '#a9b83e'], toilet: ['#3f6f92', '#4d7a5c'],
  gaparked: ['#8f2f2b', '#2f4a73', '#3c5f4a', '#b08a3a', '#6d6f73', '#e6e4de'], bizparked: ['#3a4354', '#7a7c80', '#8f8468', '#e6e4de'], regionalparked: ['#55657a', '#8a8d91', '#6f4a48'], narrowparked: ['#4a5d78', '#7d4442', '#8a8d91', '#4f6b62'], wideparked: ['#5f6670', '#7a7468'], bagtug: ['#d8d6cd', '#b9a13c'], belt: ['#d8d6cd', '#c3b27a'], pushback: ['#d8d6cd', '#b9a13c'], fueler: ['#e0dfd9'], van: ['#e0dfd9', '#c8c9c6'],
  policecar: ['#1f2124', '#22262d'], patrol: ['#1f2124', '#22262d'], engineparked: ['#d3c8c6'], ambulanceparked: ['#e9e7e0'], bucket: ['#e4e3dd', '#d9d8d0'], watertruck: ['#e4e3dd', '#b9c4cc'], plow: ['#b8762c', '#d8d6cd', '#a9552c'], sweeper: ['#e4e3dd', '#c9ccc9'], busparked: ['#e4e3dd', '#4a5f78', '#8a8d91'], rubbish: ['#4d6b52', '#e0dfd9', '#4a5f78'], mower: ['#7d3b32', '#4f6b3f', '#b8762c'], golfcart: ['#e9e7df', '#4f6b52', '#6f7f8c'], railtruck: ['#e4e3dd', '#d9d8d0', '#c9a23c'], rolloff: ['#4a6a55', '#6b4a3a', '#4a5f78', '#6d6f73'], mixer: ['#d8d6cd', '#7d3b32', '#4a5f78'] };
/** Planes: how long one is, in metres, which says from how far it can still be seen, and how close a live one has to be for this one not to be there. */
const PLANES: Record<string, number> = { gaparked: 9, bizparked: 20, regionalparked: 32, narrowparked: 39, wideparked: 64 };
/** What drives round and round, in metres per second, and what it pulls. */
const LAPS: Record<string, [number, string[]]> = { bagtug: [3.4, ['bagcart', 'bagcart', 'bagcart']], fueler: [3.6, []], van: [5, []], mower: [1.7, []], rubbish: [3.2, []] };
/** When children are taken to school and home again, by the city's own clock, and not in summer or around the new year (assumed, not a school calendar): then all the school buses are there, and else only those that wait for the next day. */
const CLOCK = new Intl.DateTimeFormat('en-US', { timeZone: CITY.tz, weekday: 'short', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' });
export function schoolRun(ms: number): boolean { const p = Object.fromEntries(CLOCK.formatToParts(ms).map((q) => [q.type, q.value])), h = Number(p.hour) + Number(p.minute) / 60, m = Number(p.month), d = Number(p.day); return !/^S/.test(p.weekday) && inTerm(m, d) && ((h >= 7 && h < 8.75) || (h >= 14.25 && h < 16)); }
const WAITING = 0.35;
/** A long round with half circles at its ends: how far ahead and to the right of its middle a thing is after s metres, and which way it points from there. L between the middles of the ends, r the half width. */
export function lap(s: number, L: number, r: number): [number, number, number] {
  const half = L + Math.PI * r, u = ((s % (2 * half)) + 2 * half) % (2 * half), back = u >= half, v = back ? u - half : u, k = back ? -1 : 1; if (v < L) return [(v - L / 2) * k, -r * k, back ? Math.PI : 0];
  const a = (v - L) / r; return [(L / 2 + Math.sin(a) * r) * k, -Math.cos(a) * r * k, a + (back ? Math.PI : 0)];
}
/** How fast each one drives, forward and backing up, in metres per second. */
const PACE: Record<string, [number, number]> = { dozer: [1.1, 1.8], loader: [2.2, 2.2], hauler: [3.6, 2.4], grader: [1.8, 2.6], compactor: [1.7, 1.7] };

/** Where a machine is on its way up and down, from -1/2 to 1/2 of its length: it stops at both ends. */
export function shuttle(t: number, L: number, [ahead, back]: [number, number]): number {
  const a = L / ahead, b = L / back, rest = 5, u = ((t % (a + b + 2 * rest)) + a + b + 2 * rest) % (a + b + 2 * rest); return u < a ? u / a - 0.5 : u < a + rest ? 0.5 : u < a + rest + b ? 0.5 - (u - a - rest) / b : -0.5;
}
/** How far a digger has turned, in radians: it digs ahead, swings round to tip, and swings back. */
export function swing(t: number, own: number): number {
  const u = (((t + own * 31) / 21) % 1 + 1) % 1, far = 1.5 + own * 0.9, S = (a: number, b: number) => { const k = Math.min(1, Math.max(0, (u - a) / (b - a))); return k * k * (3 - 2 * k); }; return far * (S(0.38, 0.55) - S(0.7, 0.9));
}

/** How far a crane has turned, in radians: slowly from one side to the other, waiting at each. */
export function slew(t: number, own: number): number { const u = (((t + own * 200) / 130) % 1 + 1) % 1, S = (a: number, b: number) => { const k = Math.min(1, Math.max(0, (u - a) / (b - a))); return k * k * (3 - 2 * k); }; return (1.1 + own) * (S(0.2, 0.45) - S(0.7, 0.95)); }

/** metres per pixel beyond which a machine, and a person, are too small to draw */
const FAR = 1.8, SMALL = 0.45;
export class Sites {
  movers: Seen;
  group = new THREE.Group(); count = 0; /** for the sounds: motors that run, and where the men are, once for each site */ noise: { id: string; x: number; z: number; own: number; men: boolean }[] = []; private file: SiteFile | null = null; private batch = new Map<string, Batch>();
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private C = new THREE.Color();
  constructor(private en: Engine, private on: () => boolean, /** the time to show in ms */ private clock: () => number, /** is a live plane standing so near a place? */ private live: (x: number, z: number, r: number) => boolean = () => false, layer = 'sites') { this.movers = new Seen(layer); this.men = new Figures(en, clock, this.group); this.group.visible = false; en.scene.add(this.group); }
  private men: Figures;
  load(f: SiteFile) { this.file = f; this.planes = f.sites.some((s) => s[3].some((k, i) => i % 5 === 0 && WHAT[k] in PLANES)); }
  /** Where things stand that may be in a car park. */
  each(f: (x: number, z: number) => void) { for (const [x, z, , l] of this.file?.sites ?? []) for (let i = 0; i < l.length; i += 5) f(x + l[i + 1] / 10, z + l[i + 2] / 10); }
  private planes = false;
  private b(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); return b; }
  /** Stands a thing on the ground, leaning as the ground does under its length and width. */
  private put(k: string, x: number, z: number, head: number, own: number, tint: string, half: number, turn = 0) {
    const c = this.en.city, s = Math.sin(head), n = Math.cos(head), y = Math.max(0, c.height(x, z)); let pitch = 0, roll = 0;
    if (half) { pitch = Math.atan2(c.height(x + s * half, z - n * half) - c.height(x - s * half, z + n * half), 2 * half); roll = Math.atan2(c.height(x + n * half, z + s * half) - c.height(x - n * half, z - s * half), 2 * half); }
    this.E.set(pitch, -head, roll); this.Q.setFromEuler(this.E); if (turn) this.Q.multiply(TURN.setFromAxisAngle(UP, -turn)); this.M.compose(this.V.set(x, y + 0.03, z), this.Q, this.S); this.b(k).add(this.M, this.C.set(tint), own, 0); this.count++;
  }
  private note(key: number, k: string, x: number, z: number) { const man = k === 'worker'; this.movers.add(key, x, Math.max(0, this.en.city.height(x, z)) + (man ? 0.95 : 1.4), z, man ? 1.8 : MODELS[k].len, WORDS[k]); }
  update() {
    const en = this.en, p = en.rig.pose, more = en.city.more, show = !!this.file && this.on() && !!en.city.heightData && en.mpp < FAR * more * (this.planes ? 4 : 1), near = en.mpp < FAR * more; this.group.visible = show; this.count = this.noise.length = 0; this.men.count = 0; this.movers.clear(); if (!show) { for (const b of this.batch.values()) b.flush(); this.men.flush(); return; }
    const t = this.clock() / 1000, reach = Math.min((this.planes ? 9000 : 4000) * more, p.dist * 1.6 + 300), people = en.mpp < SMALL * more, run = schoolRun(t * 1000), light = U.uNight.value < 0.3, /* golf is for when the grass grows */ green = U.uGrass.value > 0.5 && U.uSnow.value < 0.25;
    let men = -1; for (const [sx, sz, id, l] of this.file!.sites) {
      if (Math.abs(sx - p.x) > reach + 1500 || Math.abs(sz - p.z) > reach + 1500) continue;
      for (let i = 0; i < l.length; i += 5) {
        let x = sx + l[i + 1] / 10, z = sz + l[i + 2] / 10; if (Math.abs(x - p.x) > reach || Math.abs(z - p.z) > reach) continue; const k = WHAT[l[i]], own = h21(id, i + 1), tints = TINT[k], tint = tints ? tints[Math.floor(own * tints.length)] : '#ffffff'; let head = (l[i + 3] * Math.PI) / 180; const L = l[i + 4] / 10;
        if (k === 'schoolbus' && /* at a school, or with a length at the yard they come from */ run === L > 0 && own > WAITING) continue; if (k === 'busparked' && light && own > 0.5) continue; if ((k === 'mower' || k === 'golfcart') && (!light || !green || en.mpp > 0.9 * more)) continue;
        const plane = PLANES[k]; if (plane) { if (en.mpp < (plane / 6) * more && !this.live(x, z, plane)) this.put(k, x, z, head, own, tint, plane * 0.2); continue; } if (!near) continue;
        const round = L ? LAPS[k] : undefined; if (round) { const s = Math.sin(head), n = Math.cos(head), way = (t + own * 700) * round[0]; [k, ...round[1]].forEach((q, j) => { const [a, r, turn] = lap(way - (j ? 0.2 + j * 3.5 : 0), L, 4.5); this.put(q, x + s * a + n * r, z - n * a + s * r, head + turn, own, tint, 1.2); this.note(id * 1000 + i + j * 0.1, q, x + s * a + n * r, z - n * a + s * r); }); continue; }
        if (k === 'worker' && men !== id) { men = id; this.noise.push({ id: `men${id}`, x, z, own: h21(id, 3), men: true }); }
        if (k === 'worker') { if (!people) continue; let gone: number | undefined, much = 1; if (own < 0.45) { const w = shuttle(t + own * 900, 7, [1.1, 1.1]), at = (t + own * 900) % (14 / 1.1 + 10); x += Math.sin(head) * w * 7; z -= Math.cos(head) * w * 7; const back = at > 7 / 1.1 + 5; if (back) head += Math.PI; if (Math.abs(w) < 0.5) { gone = (back ? 0.5 - w : w + 0.5) * 7; much = Math.min(1, (0.5 - Math.abs(w)) * 14); } } else head += Math.sin(t / 9 + own * 40) * 0.5; /* some stand and look, some have their hands full */ this.note(id * 1000 + i, k, x, z); if (this.men.worker(x, z, head, id * 61 + i, tint, { gone, much, arms: own > 0.75 ? 0.95 + Math.sin(t * 4 + own * 60) * 0.22 : own > 0.45 ? 0.25 : 0 })) this.count++; else this.put(k, x, z, head, own, tint, 0); continue; }
        const pace = PACE[k]; if (pace) { const w = shuttle(t + own * 500, L, pace); x += Math.sin(head) * w * L; z -= Math.cos(head) * w * L; } if (pace || k === 'digger' || k === 'mixer') this.noise.push({ id: `${id}.${i}`, x, z, own, men: false });
        if (pace || k === 'digger' || k === 'mixer' || k === 'crane') this.note(id * 1000 + i, k, x, z);
        this.put(k, x, z, head, own, tint, k === 'toilet' || k === 'framed' || k === 'soil' || k === 'crane' || k === 'rolloff' || k === 'heap' || k === 'windrow' ? 0 : 2.5); if (k === 'digger') this.put('digarm', x, z, head, own, tint, 2.5, swing(t, own)); if (k === 'crane') this.put('cranetop', x, z, head, own, tint, 0, slew(t, own));
      }
    }
    for (const b of this.batch.values()) b.flush(); this.men.flush();
  }
}
const UP = new THREE.Vector3(0, 1, 0), TURN = new THREE.Quaternion();
