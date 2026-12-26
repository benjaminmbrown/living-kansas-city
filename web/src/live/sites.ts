/**
 * Made-up machines and crews on building sites (city.json "sites", made by tools/bake/sites.py). The sites are real, as people have mapped them; what stands on one is
 * not known, so the layer and every site's card say that it is simulated. Everything goes by the clock, so everyone sees the same: people come in the daytime, on
 * weekdays and on some Saturdays, and the machines stand still when they have gone. Nothing here gives light.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { h21 } from './cars.ts';
import { Batch, MODELS } from './models.ts';

/** [x, z, a number of its own, then for each thing: what, metres east and south of there in tenths, the way it points in degrees, how far it drives in tenths of a metre] */
export type SiteRow = [number, number, number, number[]];
export interface SiteFile { asOf: string; sites: SiteRow[] }
/** in the order of tools/bake/sites.py */
export const WHAT = ['digger', 'dozer', 'loader', 'hauler', 'pickup', 'soil', 'worker', 'office', 'framed', 'toilet'] as const;
const TINT: Partial<Record<(typeof WHAT)[number], string[]>> = { pickup: ['#e4e3dd', '#9b2f28', '#2e3f57', '#54585c', '#c8c9c6'], worker: ['#c8682c', '#a9b83e'], toilet: ['#3f6f92', '#4d7a5c'] };
/** How fast each one drives, forward and backing up, in metres per second. */
const PACE: Record<string, [number, number]> = { dozer: [1.1, 1.8], loader: [2.2, 2.2], hauler: [3.6, 2.4] };

/** Whether there is work on a site at an hour of a day (0 Sunday). `own` is the site's number, `date` any number that differs from day to day. */
export function working(own: number, hour: number, day: number, date: number): boolean {
  if (day === 0) return false; const u = h21(own, 3), from = 6.75 + u * 0.75, to = (day === 6 ? 13 : 16) + u; return hour >= from && hour < to && h21(own, (date % 997) + 11) < (day === 6 ? 0.35 : 0.9);
}
/** Where a machine is on its way up and down, from -1/2 to 1/2 of its length: it stops at both ends. */
export function shuttle(t: number, L: number, [ahead, back]: [number, number]): number {
  const a = L / ahead, b = L / back, rest = 5, u = ((t % (a + b + 2 * rest)) + a + b + 2 * rest) % (a + b + 2 * rest); return u < a ? u / a - 0.5 : u < a + rest ? 0.5 : u < a + rest + b ? 0.5 - (u - a - rest) / b : -0.5;
}
/** How far a digger has turned, in radians: it digs ahead, swings round to tip, and swings back. */
export function swing(t: number, own: number): number {
  const u = (((t + own * 31) / 21) % 1 + 1) % 1, far = 1.5 + own * 0.9, S = (a: number, b: number) => { const k = Math.min(1, Math.max(0, (u - a) / (b - a))); return k * k * (3 - 2 * k); }; return far * (S(0.38, 0.55) - S(0.7, 0.9));
}

/** metres per pixel beyond which a machine, and a person, are too small to draw */
const FAR = 1.8, SMALL = 0.45;
export class Sites {
  group = new THREE.Group(); count = 0; private file: SiteFile | null = null; private batch = new Map<string, Batch>();
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private C = new THREE.Color();
  constructor(private en: Engine, private on: () => boolean, /** the time to show in ms, the hour there and the day of the week */ private clock: () => { t: number; hour: number; day: number }) { this.group.visible = false; en.scene.add(this.group); }
  load(f: SiteFile) { this.file = f; }
  private b(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); return b; }
  /** Stands a thing on the ground, leaning as the ground does under its length and width. */
  private put(k: string, x: number, z: number, head: number, own: number, tint: string, half: number, turn = 0) {
    const c = this.en.city, s = Math.sin(head), n = Math.cos(head), y = Math.max(0, c.height(x, z)); let pitch = 0, roll = 0;
    if (half) { pitch = Math.atan2(c.height(x + s * half, z - n * half) - c.height(x - s * half, z + n * half), 2 * half); roll = Math.atan2(c.height(x + n * half, z + s * half) - c.height(x - n * half, z - s * half), 2 * half); }
    this.E.set(pitch, -head, roll); this.Q.setFromEuler(this.E); if (turn) this.Q.multiply(TURN.setFromAxisAngle(UP, -turn)); this.M.compose(this.V.set(x, y + 0.03, z), this.Q, this.S); this.b(k).add(this.M, this.C.set(tint), own, 0); this.count++;
  }
  update() {
    const en = this.en, p = en.rig.pose, more = en.city.more, show = !!this.file && this.on() && !!en.city.heightData && en.mpp < FAR * more; this.group.visible = show; this.count = 0; if (!show) { for (const b of this.batch.values()) b.flush(); return; }
    const { t: ms, hour, day } = this.clock(), t = ms / 1000, date = Math.floor(ms / 864e5), reach = Math.min(4000 * more, p.dist * 1.6 + 300), people = en.mpp < SMALL * more;
    for (const [sx, sz, id, l] of this.file!.sites) {
      if (Math.abs(sx - p.x) > reach + 1500 || Math.abs(sz - p.z) > reach + 1500) continue; const busy = working(id, hour, day, date);
      for (let i = 0; i < l.length; i += 5) {
        let x = sx + l[i + 1] / 10, z = sz + l[i + 2] / 10; if (Math.abs(x - p.x) > reach || Math.abs(z - p.z) > reach) continue; const k = WHAT[l[i]], own = h21(id, i + 1), tints = TINT[k], tint = tints ? tints[Math.floor(own * tints.length)] : '#ffffff'; let head = (l[i + 3] * Math.PI) / 180; const L = l[i + 4] / 10;
        if ((k === 'pickup' || k === 'worker') && !busy) continue; // they have gone home
        if (k === 'worker') { if (!people) continue; if (own < 0.45) { const w = shuttle(t + own * 900, 7, [1.1, 1.1]), at = (t + own * 900) % (14 / 1.1 + 10); x += Math.sin(head) * w * 7; z -= Math.cos(head) * w * 7; if (at > 7 / 1.1 + 5) head += Math.PI; } else head += Math.sin(t / 9 + own * 40) * 0.5; this.put(k, x, z, head, own, tint, 0); continue; }
        const pace = PACE[k]; if (pace) { const w = busy ? shuttle(t + own * 500, L, pace) : own - 0.5; x += Math.sin(head) * w * L; z -= Math.cos(head) * w * L; }
        this.put(k, x, z, head, own, tint, k === 'toilet' || k === 'framed' || k === 'soil' ? 0 : 2.5); if (k === 'digger') this.put('digarm', x, z, head, own, tint, 2.5, busy ? swing(t, own) : 0);
      }
    }
    for (const b of this.batch.values()) b.flush();
  }
}
const UP = new THREE.Vector3(0, 1, 0), TURN = new THREE.Quaternion();
