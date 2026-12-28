import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { h21 } from './cars.ts';
import { Batch, MODELS } from './models.ts';
import { TINT, WHAT } from './sites.ts';
import { Figures } from './figures.ts';
import { Seen, WORDS } from './movers.ts';

/**
 * Made-up airliners that are pushed back from their gate, taxi round on the mapped lanes and come back to the same gate (city.json "airports", made by tools/bake/taxi.py, which
 * also sees to it that they are clear of everything and of each other). They never go to a runway, so that none looks like a flight. Everything goes by the clock, so everyone sees the same.
 */
/** [what, its jet bridge, when it sets off in seconds, how many of its places it is pushed, x, z and heading in tenths and then how each changes at every step, and what serves it: what, x, z, heading, and x and z of where that waits meanwhile] */
export type MoveRow = [number, number, number, number, number[], number[]];
export interface Moves { every: number; step: number; hold: number; moves: MoveRow[] }
/** x, z and heading in radians */
export type Pose = [number, number, number];
export interface Move { kind: string; bridge: number; start: number; /** seconds: of the push, and of all from setting off until it stands again */ push: number; all: number; at: Pose[]; pushed: number; tug: number; crew: { k: string; x: number; z: number; head: number; wx: number; wz: number }[] }
/** Seconds: what serves a plane draws off this long before it goes, and comes back this long after; how fast a tug drives home. */
const LEAD = 55, AFTER = 12, HOME = 3.4;
const NOSE: Record<string, number> = { narrowparked: 19.5 + 4.5, regionalparked: 16 + 4.5 };

export function read(f: Moves): Move[] {
  return f.moves.map(([what, bridge, start, pushed, d, c]) => {
    const at: Pose[] = [], v = [0, 0, 0]; for (let i = 0; i < d.length; i += 3) { for (let k = 0; k < 3; k++) v[k] += d[i + k]; at.push([v[0] / 10, v[1] / 10, (v[2] * Math.PI) / 1800]); }
    const crew: Move['crew'] = []; for (let i = 0; i < c.length; i += 6) crew.push({ k: WHAT[c[i]], x: c[i + 1] / 10, z: c[i + 2] / 10, head: (c[i + 3] * Math.PI) / 180, wx: c[i + 4] / 10, wz: c[i + 5] / 10 });
    const kind = WHAT[what]; return { kind, bridge, start, pushed, push: (pushed - 1) * f.step, all: (at.length - 2) * f.step + f.hold, at, tug: NOSE[kind], crew };
  });
}
/** Seconds since it last set off, from -every/2 to every/2: below 0 it is still to go. */
export function since(m: Move, f: { every: number }, t: number): number { const u = (((t - m.start) % f.every) + f.every) % f.every; return u > f.every - 120 ? u - f.every : u; }
const smooth = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
/** Between places a..b of its way, u steps after a: a smooth line through all of them, that stands still at both ends. */
function along(at: Pose[], a: number, b: number, u: number, out: Pose): Pose {
  if (u <= 0 || u >= b - a) { const q = at[u <= 0 ? a : b]; for (let k = 0; k < 3; k++) out[k] = q[k]; return out; }
  const i = a + Math.floor(u), w = i === a + u ? 0 : a + u - i, p = at[i], q = at[i + 1], o = at[Math.max(a, i - 1)], r = at[Math.min(b, i + 2)];
  for (let k = 0; k < 3; k++) { const s = i === a ? 0 : (q[k] - o[k]) / 2, e = i + 1 === b ? 0 : (r[k] - p[k]) / 2, w2 = w * w, w3 = w2 * w; out[k] = p[k] * (2 * w3 - 3 * w2 + 1) + s * (w3 - 2 * w2 + w) + q[k] * (3 * w2 - 2 * w3) + e * (w3 - w2); } return out;
}
/** Where the plane is u seconds after setting off. */
export function plane(m: Move, step: number, hold: number, u: number, out: Pose = [0, 0, 0]): Pose { return u <= m.push + hold ? along(m.at, 0, m.pushed - 1, u / step, out) : along(m.at, m.pushed, m.at.length - 1, (u - m.push - hold) / step + 0, out); }
/** Where the tug is: at the nose while it pushes, and then back the way it came to where the nose will be. It looks at the plane. */
export function tug(m: Move, step: number, hold: number, u: number, out: Pose = [0, 0, 0]): Pose {
  let v = u; if (u > m.push + 6) v = Math.max(0, m.push - ((u - m.push - 6) * HOME) / 1.5); plane(m, step, hold, Math.min(v, m.push), out); out[0] += Math.sin(out[2]) * m.tug; out[1] -= Math.cos(out[2]) * m.tug; out[2] += Math.PI; return out;
}
/** How far what serves it has drawn off: 0 at work, 1 out of the way. And the bridge, which goes last and comes first. */
export function drawn(m: Move, u: number, own = 0): number { return u < 0 ? smooth((u + LEAD - own * 14) / 20) : 1 - smooth((u - m.all - AFTER - own * 12) / 20); }
export function undocked(m: Move, u: number): number { return u < 0 ? smooth((u + 30) / 18) : 1 - smooth((u - m.all - 6) / 18); }

const FAR = 1.8, SMALL = 0.45;
export class Pushbacks {
  movers = new Seen('airports');
  group = new THREE.Group(); list: Move[] = []; private f: Moves | null = null; private batch = new Map<string, Batch>(); private P: Pose = [0, 0, 0];
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private C = new THREE.Color();
  constructor(private en: Engine, private on: () => boolean, private clock: () => number, private live: (x: number, z: number, r: number) => boolean) { this.men = new Figures(en, clock, this.group); this.group.visible = false; en.scene.add(this.group); }
  private men: Figures;
  load(f: Moves) { this.f = f; this.list = read(f); }
  /** For the jet bridges: which stand off now, and how far, 0 to 1. */
  away(): Map<number, number> { const out = new Map<number, number>(); if (this.f && this.on()) for (const m of this.list) { const k = undocked(m, since(m, this.f, this.clock() / 1000)); if (k > 0) out.set(m.bridge, k); } return out; }
  private b(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); return b; }
  private put(k: string, x: number, z: number, head: number, own: number, tint: string, half: number) {
    const c = this.en.city, s = Math.sin(head), n = Math.cos(head), y = Math.max(0, c.height(x, z)); let pitch = 0, roll = 0;
    if (half) { pitch = Math.atan2(c.height(x + s * half, z - n * half) - c.height(x - s * half, z + n * half), 2 * half); roll = Math.atan2(c.height(x + n * half, z + s * half) - c.height(x - n * half, z - s * half), 2 * half); }
    this.Q.setFromEuler(this.E.set(pitch, -head, roll)); this.M.compose(this.V.set(x, y + 0.03, z), this.Q, this.S); this.b(k).add(this.M, this.C.set(tint), own, 0);
  }
  private note(key: number, k: string, x: number, z: number, up: number, size: number) { this.movers.add(key, x, Math.max(0, this.en.city.height(x, z)) + up, z, size, WORDS[k]); }
  update() {
    const en = this.en, p = en.rig.pose, more = en.city.more, f = this.f, show = !!f && this.on() && !!en.city.heightData && en.mpp < FAR * more * 4; this.group.visible = show; this.movers.clear(); if (!show || !f) return;
    const t = this.clock() / 1000, reach = Math.min(9000 * more, p.dist * 1.6 + 600), near = en.mpp < FAR * more, P = this.P, dark = U.uLamps.value > 0.1;
    this.list.forEach((m, i) => {
      if (Math.abs(m.at[0][0] - p.x) > reach + 2500 || Math.abs(m.at[0][1] - p.z) > reach + 2500) return; const u = since(m, f, t), own = h21(i, 77), pick = (k: string, o: number) => { const l = TINT[k as keyof typeof TINT]; return l ? l[Math.floor(o * l.length)] : '#ffffff'; }, L = MODELS[m.kind].len;
      plane(m, f.step, f.hold, u, P); if (en.mpp < (L / 6) * more && !this.live(P[0], P[1], L)) { this.put(/* with its lights on from the push until it stands */ dark && u > -20 && u < m.all + 15 ? m.kind.replace('parked', '') : m.kind, P[0], P[1], P[2], own, pick(m.kind, own), L * 0.2); this.note(i * 100, m.kind, P[0], P[1], 4, L); }
      if (!near) return; tug(m, f.step, f.hold, u, P); this.put('pushback', P[0], P[1], P[2], own, pick('pushback', h21(i, 78)), 2.5); this.note(i * 100 + 1, 'pushback', P[0], P[1], 1.2, 7);
      m.crew.forEach((c, j) => { if (c.k === 'worker' && en.mpp > SMALL * more) return; const o = h21(i, 80 + j), k = drawn(m, u, o), go = k > 0.02 && k < 0.98, x = c.x + (c.wx - c.x) * k, z = c.z + (c.wz - c.z) * k, head = /* it looks where it goes, there and back */ go ? Math.atan2(c.wx - c.x, c.z - c.wz) + (u > 0 ? Math.PI : 0) : c.head; if (WORDS[c.k]) this.note(i * 100 + 2 + j, c.k, x, z, 1, c.k === 'worker' ? 1.8 : MODELS[c.k].len); if (c.k === 'worker' && this.men.worker(x, z, head, i * 97 + j, pick(c.k, o), { gone: go ? (u > 0 ? 1 - k : k) * Math.hypot(c.wx - c.x, c.wz - c.z) : undefined, much: Math.min(1, 8 * k * (1 - k)) })) return; this.put(c.k, x, z, head, o, pick(c.k, o), c.k === 'worker' ? 0 : 2.5); });
    });
    for (const b of this.batch.values()) b.flush(); this.men.flush();
  }
}
