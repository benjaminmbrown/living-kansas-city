/**
 * How a person is drawn (people.ts, and the crews of sites.ts and pushback.ts): from close by with knees, elbows and feet that stay where they are put (gait.ts), and from farther off as a simple
 * figure in the same step, so that nothing jumps when one takes over from the other.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { h21 } from './cars.ts';
import { B, Batch, MODELS } from './models.ts';
import { ANKLE, bend, gait, HIP, SHIN, STRIDE, THIGH } from './gait.ts';

export const SHIRTS = ['#7a4038', '#3f5570', '#58684a', '#8b8478', '#393d44', '#a08a5c', '#6b5570', '#4d7370', '#a9a59b', '#5b3b3e'], COATS = ['#2c3038', '#3c4654', '#5a3a34', '#46503e', '#5d5a54', '#6e5a40'], LEGS = ['#2f3846', '#3a3c40', '#5a5144', '#25282d', '#4a5564'], SKIN = ['#8d6248', '#a4785a', '#6b4833', '#4a3226', '#b08a6c', '#7d563e'], HAIR = ['#1d1815', '#33251c', '#54402c', '#7d6a52', '#6d6b68'];
const W = '#ffffff', COL = (l: string[]) => l.map((c) => new THREE.Color(c)); export const PAINT = { shirts: COL(SHIRTS), coats: COL(COATS), legs: COL(LEGS), skin: COL(SKIN), hair: COL(HAIR), as: new THREE.Color(1, 1, 1), mower: new THREE.Color('#8a4a22') };
/** Metres in a pixel up to which a figure has knees, elbows and a round body: some forty pixels tall, and closer on devices with little to spare. */
const FINE = 0.045, WEAK = 0.02;
/** An upright round body through rings of [height, half its width, half its depth, how far back]. */
const round = (b: B, rings: number[][], hex = W, tint = 1, seg = 8) => { const k = new THREE.Color(hex), c = [k.r, k.g, k.b], P = ([y, w, d, z = 0]: number[], j: number) => { const a = (j / seg) * 2 * Math.PI; return [Math.sin(a) * w, y, z + Math.cos(a) * d]; }; for (let i = 0; i + 1 < rings.length; i++) for (let j = 0; j < seg; j++) b.quad(P(rings[i], j), P(rings[i], j + 1), P(rings[i + 1], j + 1), P(rings[i + 1], j), c, tint); return b; };
/** The pieces of a figure 1.75 m high. Legs and arms hang from their joint, so that they can swing. */
const FORM = {
  body: () => new B().box(0, 0.82, 0, 0.36, 0.22, 0.22, W, { tint: 1 }).box(0, 1.02, 0, 0.42, 0.42, 0.24, W, { tint: 1, tx: 0.04, tz: 0.02 }),
  head: () => new B().box(0, 1.42, 0, 0.1, 0.1, 0.11, W, { tint: 1 }).box(0, 1.5, -0.01, 0.17, 0.2, 0.19, W, { tint: 1, tx: 0.015, tz: 0.015 }),
  hair: () => new B().box(0, 1.65, 0.01, 0.2, 0.09, 0.22, W, { tint: 1, tx: 0.035, tz: 0.035 }).box(0, 1.52, 0.09, 0.19, 0.15, 0.06, W, { tint: 1 }),
  leg: () => new B().box(0, -0.8, 0, 0.13, 0.82, 0.15, W, { tint: 1 }).box(0, -0.86, -0.04, 0.12, 0.08, 0.26, '#2a2826'),
  arm: () => new B().box(0, -0.56, 0, 0.09, 0.58, 0.1, W, { tint: 1 }),
  /* and close to the eye */
  chest: () => round(new B(), [[0.9, 0.01, 0.01], [0.9, 0.168, 0.115], [1.05, 0.155, 0.105], [1.25, 0.183, 0.12], [1.37, 0.192, 0.108], [1.43, 0.14, 0.085], [1.47, 0.05, 0.05]], W, 1, 10),
  seat: () => round(new B(), [[0.77, 0.06, 0.07], [0.84, 0.158, 0.112], [0.95, 0.155, 0.106]], W, 1, 10),
  face: () => round(round(new B(), [[1.41, 0.052, 0.056], [1.53, 0.048, 0.054]]), [[1.495, 0.03, 0.045, -0.02], [1.53, 0.062, 0.08, -0.012], [1.61, 0.077, 0.096, -0.008], [1.69, 0.07, 0.088, -0.002], [1.74, 0.03, 0.04]], W, 1, 10).box(0, 1.585, -0.108, 0.026, 0.045, 0.03, W, { tint: 1 }),
  crop: () => round(new B(), [[1.55, 0.05, 0.04, 0.05], [1.58, 0.078, 0.07, 0.038], [1.65, 0.086, 0.092, 0.016], [1.71, 0.079, 0.097, 0.002], [1.755, 0.045, 0.058, 0.002], [1.768, 0.002, 0.002]], W, 1, 10),
  thigh: () => round(new B(), [[-0.44, 0.03, 0.03], [-0.41, 0.056, 0.061], [-0.2, 0.069, 0.079], [-0.02, 0.079, 0.09], [0.05, 0.04, 0.05]]),
  shin: () => round(new B(), [[-0.41, 0.045, 0.05], [-0.2, 0.053, 0.061, 0.008], [-0.02, 0.055, 0.06], [0.03, 0.03, 0.03]]),
  shoe: () => new B().box(0, -0.07, -0.05, 0.09, 0.05, 0.27, '#2a2826', { tx: 0.008, tz: 0.012 }).box(0, -0.022, 0.012, 0.075, 0.06, 0.12, '#2a2826', { tx: 0.008, tz: 0.015 }),
  sleeve: () => round(new B(), [[-0.3, 0.036, 0.038], [-0.14, 0.045, 0.05], [-0.02, 0.05, 0.056], [0.035, 0.022, 0.025]]),
  fore: () => round(new B(), [[-0.25, 0.026, 0.03], [-0.09, 0.037, 0.04], [0, 0.036, 0.038], [0.02, 0.015, 0.015]]),
  hand: () => round(new B(), [[-0.41, 0.012, 0.025], [-0.37, 0.018, 0.04], [-0.29, 0.02, 0.04], [-0.245, 0.02, 0.024]], W, 1, 6),
  hat: () => round(new B(), [[1.655, 0.1, 0.122, 0.004], [1.668, 0.106, 0.14, -0.012], [1.678, 0.098, 0.112, 0.004], [1.73, 0.088, 0.1, 0.004], [1.775, 0.055, 0.066, 0.004], [1.788, 0.002, 0.002]], W, 1, 10),
  stripes: () => round(new B(), [[1.075, 0.16, 0.11], [1.075, 0.166, 0.116], [1.125, 0.17, 0.118], [1.125, 0.16, 0.11]], '#c9c9bd', 0, 10),
  dog: () => { const b = new B(); for (const x of [-0.08, 0.08]) for (const z of [-0.2, 0.22]) b.box(x, 0, z, 0.05, 0.28, 0.06, W, { tint: 1 }); return b.box(0, 0.26, 0, 0.2, 0.22, 0.58, W, { tint: 1 }).box(0, 0.42, -0.36, 0.15, 0.17, 0.26, W, { tint: 1 }).bar(0, [0.44, 0.28], [0.6, 0.46], 0.04, 0.05, W, 1); },
  mower: () => new B().box(0, 0.08, 0, 0.5, 0.16, 0.62, '#5a2723').box(0, 0.24, -0.04, 0.26, 0.14, 0.28, '#26282a').box(0, 0.2, 0.42, 0.42, 0.26, 0.3, '#2b2d2f').bar(-0.2, [0.2, 0.25], [0.98, 0.95], 0.03, 0.03, '#2b2d2f').bar(0.2, [0.2, 0.25], [0.98, 0.95], 0.03, 0.03, '#2b2d2f').box(0, 0.96, 0.95, 0.44, 0.03, 0.03, '#2b2d2f'),
  bike: () => { const b = new B(), ink = '#1b1c1e'; for (const z of [-0.52, 0.52]) for (let i = 0; i < 10; i++) { const a = (i / 10) * 2 * Math.PI, c = ((i + 1) / 10) * 2 * Math.PI; b.bar(0, [0.34 + Math.cos(a) * 0.32, z + Math.sin(a) * 0.32], [0.34 + Math.cos(c) * 0.32, z + Math.sin(c) * 0.32], 0.04, 0.04, ink); }
    for (const [p, q] of [[[0.28, 0.05], [0.9, 0.2]], [[0.8, 0.17], [0.84, -0.36]], [[0.28, 0.05], [0.78, -0.36]], [[0.28, 0.05], [0.34, 0.52]], [[0.34, 0.52], [0.8, 0.17]], [[0.34, -0.52], [0.98, -0.36]]] as [[number, number], [number, number]][]) b.bar(0, p, q, 0.04, 0.04, W, 1); return b.box(0, 0.9, 0.2, 0.14, 0.05, 0.26, ink).box(0, 0.98, -0.4, 0.5, 0.04, 0.05, ink); },
  ball: () => new B().tube(0, [[-1, 0.02, 0], [-0.6, 0.8, 0], [0, 1, 0], [0.6, 0.8, 0], [1, 0.02, 0]], 8, W, { tint: 1 }),
  trimmer: () => new B().bar(0.12, [1.12, 0.32], [0.12, -0.95], 0.035, 0.035, '#8d9092').box(0.12, 0.05, -1, 0.24, 0.05, 0.24, '#26282a').box(0.12, 1.08, 0.36, 0.2, 0.2, 0.26, '#8a4a22'),
  blower: () => new B().box(0, 0.98, 0.26, 0.36, 0.46, 0.24, '#8a4a22').bar(0.26, [1.0, 0.2], [0.35, -0.85], 0.1, 0.1, '#26282a'),
  tractor: () => ({ build: () => MODELS.mower.geo.clone() }),
  stall: () => { const b = new B().box(0, 0, 0, 2, 0.78, 0.8, W, { tint: 1 }); ['#56663a', '#7f4036', '#9a8048', '#8c5f3e', '#647548', '#5f4350'].forEach((c, i) => { const x = -0.65 + (i % 3) * 0.65, z = i < 3 ? 0.18 : -0.2; b.box(x, 0.78, z, 0.56, 0.12, 0.34, '#7a6244').box(x, 0.86, z, 0.48, 0.1, 0.27, c); }); return b; },
  club: () => new B().box(0, -0.9, 0, 0.014, 0.66, 0.014, '#a7abad').box(0, -0.26, 0, 0.026, 0.28, 0.026, '#1d1e20').box(0, -0.9, -0.04, 0.035, 0.045, 0.11, '#5c6164'),
  bag: () => { const b = new B().box(0, 0, 0, 0.26, 0.82, 0.22, W, { tint: 1, tx: 0.01, tz: 0.01 }).box(0, 0.12, 0.13, 0.2, 0.3, 0.08, W, { tint: 1 }); [[-0.07, 0.05, 0.3], [0.05, 0.06, 0.24], [0, -0.05, 0.34], [0.08, -0.04, 0.2], [-0.08, -0.05, 0.22]].forEach(([x, z, h], i) => b.box(x, 0.82, z, 0.014, h, 0.014, '#a7abad').box(x, 0.82 + h, z, 0.05, 0.05, 0.08, i < 2 ? '#1f2022' : '#7d8285')); return b; },
  pin: () => new B().box(0, 0, 0, 0.024, 2.15, 0.024, W, { tint: 1 }).box(0, 0.012, 0, 0.16, 0.006, 0.16, '#0d0f0d'),
  flag: () => { const b = new B(); for (const [z, s] of [[0.006, 1], [-0.006, -1]]) { const p = [[0, 2.13, z], [0, 1.7, z], [0.3, 1.79, z + 0.04], [0.6, 1.93, z]]; const q = s > 0 ? p : [p[3], p[2], p[1], p[0]]; b.quad(q[0], q[1], q[2], q[3], [1, 1, 1], 1); } return b; },
  cart: () => {
    const b = new B(), ink = '#1f2123', wheel = (x: number, z: number, r: number, w: number) => { for (let i = 0; i < 10; i++) { const p = (k: number, s: number, q = r) => { const a = (k / 10) * 2 * Math.PI; return [x + s * w, r + Math.cos(a) * q, z + Math.sin(a) * q]; }, c = [0.02, 0.02, 0.022], d = [0.55, 0.55, 0.53]; b.quad(p(i, -1), p(i, 1), p(i + 1, 1), p(i + 1, -1), c).quad(p(i + 1, -1), p(i, -1), p(i, 1), p(i + 1, 1), c); for (const s of [-1, 1]) { const e = [x + s * (w + 0.004), r, z], [u, v] = s > 0 ? [i + 1, i] : [i, i + 1]; b.quad(p(u, s), p(v, s), p(v, s, r * 0.55), p(u, s, r * 0.55), c).quad(p(u, s, r * 0.55), p(v, s, r * 0.55), e, e, d); } } };
    for (const x of [-0.48, 0.48]) { wheel(x, -0.82, 0.22, 0.09); wheel(x, 0.82, 0.22, 0.1); }
    b.box(0, 0.24, -0.1, 1.0, 0.1, 2.0, ink).box(0, 0.3, -0.98, 1.12, 0.44, 0.5, W, { tint: 1, tx: 0.07, tz: 0.12, dz: 0.1 }).box(0, 0.32, 0.3, 1.08, 0.42, 0.56, W, { tint: 1, tx: 0.02 }).box(0, 0.34, 0.84, 1.14, 0.34, 0.66, W, { tint: 1, tx: 0.04, tz: 0.04 });
    b.box(0, 0.74, 0.28, 1.02, 0.1, 0.5, '#cfc7b0', { tx: 0.03, tz: 0.03 }).box(0, 0.9, 0.56, 1.02, 0.36, 0.09, '#cfc7b0', { tz: 0.02, dz: 0.05 }).box(0, 0.7, -0.66, 1.0, 0.16, 0.1, ink).bar(-0.27, [0.66, -0.66], [0.98, -0.36], 0.04, 0.04, ink).box(-0.27, 0.96, -0.36, 0.34, 0.04, 0.26, ink);
    for (const x of [-0.5, 0.5]) b.bar(x, [0.7, -0.84], [1.84, -0.62], 0.035, 0.035, ink).bar(x, [0.66, 0.66], [1.84, 0.72], 0.035, 0.035, ink); return b.box(0, 1.82, 0.05, 1.16, 0.05, 1.72, '#e2ded0', { tx: 0.06, tz: 0.08 }).box(0, 1.8, 0.05, 1.12, 0.02, 1.68, '#8f8c82').box(0, 0.5, 1.2, 0.96, 0.05, 0.05, ink);
  },
  trolley: () => { const b = new B(), ink = '#2a2c2e'; for (const x of [-0.27, 0.27]) b.tube(x, [[-0.15, 0.02, 0.15], [-0.09, 0.12, 0.15], [0, 0.15, 0.15], [0.09, 0.12, 0.15], [0.15, 0.02, 0.15]], 4, ink); return b.box(0, 0.13, 0, 0.54, 0.03, 0.03, ink).bar(0, [0.14, -0.3], [0.2, 0.05], 0.04, 0.04, '#8d9092').bar(0, [0.16, -0.14], [0.98, 0.5], 0.035, 0.035, '#8d9092').box(0, 0.96, 0.5, 0.3, 0.035, 0.035, ink); },
  rake: () => new B().bar(0, [1.25, 0.1], [0.05, -0.75], 0.03, 0.03, '#7a6244').box(0, 0.02, -0.78, 0.5, 0.05, 0.05, '#2f3a30'),
};
export type Part = keyof typeof FORM;
export interface Pose { step?: number; beat?: number; arms?: number; wave?: number; /** metres gone on foot: the steps follow from it, so that no foot slides */ gone?: number; run?: boolean; /** metres in a left and a right step, if not the usual for one of that height */ stride?: number; /** how much of a step is taken, below 1 when starting and stopping */ much?: number }
/** What somebody at work wears: a vest in one color over sleeves of another, and a hard hat. */
export interface Kit { vest: THREE.Color; sleeves: THREE.Color; hat: THREE.Color }
/** No more than this many are drawn at once. */
export const MOST = 260;
export class Figures {
  count = 0; protected batch = new Map<Part, Batch>(); protected base = new THREE.Matrix4(); protected M = new THREE.Matrix4(); protected J = new THREE.Matrix4(); /** short sleeves */ protected warm = true; /** metres from what is looked at */ protected reach = Infinity;
  constructor(protected en: Engine, protected clock: () => number, public group = new THREE.Group()) {}
  protected put(k: Part, m: THREE.Matrix4, c: THREE.Color) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(FORM[k]().build(), false, this.group, (o) => this.en.casters.push(o)))); b.add(m, c, -1, 0); }
  protected joint(k: Part, x: number, y: number, a: number, c: THREE.Color, z = 0) { const s = Math.sin(a), n = Math.cos(a), e = this.J.elements; e[0] = 1; e[1] = e[2] = e[3] = e[4] = 0; e[5] = n; e[6] = s; e[7] = e[8] = 0; e[9] = -s; e[10] = n; e[11] = 0; e[12] = x; e[13] = y; e[14] = z; e[15] = 1; this.put(k, this.M.multiplyMatrices(this.base, this.J), c); }
  /** Sets the place and way of what is drawn next. */
  protected stand(x: number, z: number, head: number, size: number, up = 0) { const s = Math.sin(head) * size, n = Math.cos(head) * size; this.base.set(n, 0, -s, x, 0, size, 0, Math.max(0, this.en.city.height(x, z)) + 0.03 + up, s, 0, n, z, 0, 0, 0, 1); }
  /** Is it near enough for a figure with every joint? */
  protected near(x: number, z: number) { const p = this.en.rig.pose, eye = this.en.rig.cam?.position; return !!eye && Math.hypot(x - eye.x, eye.y - Math.max(0, this.en.city.height(x, z)), z - eye.z) * (this.en.mpp / p.dist) < (this.en.tier === 'mini' || this.en.tier === 'low' ? WEAK : FINE) * this.en.city.more; }
  /** An arm with an elbow, the hand about where a straight one at angle `a` would have it. */
  protected limb(x: number, y: number, a: number, elbow: number, top: THREE.Color, sleeve: THREE.Color, skin: THREE.Color) { const u = a - elbow * 0.45, l = a + elbow * 0.55, yy = y - Math.cos(u) * 0.28, zz = -Math.sin(u) * 0.28; this.joint('sleeve', x, y, u, top); this.joint('fore', x, yy, l, sleeve, zz); this.joint('hand', x, yy, l, skin, zz); }
  protected leg(x: number, y: number, z: number, [a, b, pitch]: number[], c: THREE.Color) { const yy = y - Math.cos(a) * THIGH, zz = z - Math.sin(a) * THIGH; this.joint('thigh', x, y, a, c, z); this.joint('shin', x, yy, b, c, zz); this.joint('shoe', x, yy - Math.cos(b) * SHIN, pitch, c, zz - Math.sin(b) * SHIN); }
  protected trunk(top: THREE.Color, skin: THREE.Color, hair: THREE.Color, kit?: Kit) { this.put('chest', this.base, kit?.vest ?? top); this.put('face', this.base, skin); this.put(kit ? 'hat' : 'crop', this.base, kit?.hat ?? hair); if (kit) this.put('stripes', this.base, PAINT.as); }
  /** Someone close by. `u` is how far they are in their stride, `s` how long that is for a figure of full height. */
  protected whole(u: number, s: number, run: boolean, arms: number, wave: number, id: number, top: THREE.Color, skin: THREE.Color, legs: THREE.Color, hair: THREE.Color, kit?: Kit) {
    const g = gait(u, s, run), go = Math.min(1, s / 1.2), t = this.clock() / 1000 + h21(id, 16) * 50, turn = Math.cos(u * 2 * Math.PI) * go, sleeve = kit?.sleeves ?? (this.warm ? skin : top), upper = kit?.sleeves ?? top, still = 1 - go; g.legs.forEach((l, i) => this.leg(i ? 0.085 : -0.085, g.hip, 0, l, legs));
    /* the hips turn with the leg that goes forward and the shoulders against them; who stands breathes and shifts from one leg to the other */
    const own = this.O.copy(this.base), lie = (y: number, lean: number, roll: number, x: number) => { this.J.makeRotationFromEuler(this.E.set(lean, y, roll)); const e = this.J.elements; e[12] = x - e[4] * HIP; e[13] = g.hip - e[5] * HIP; e[14] = -e[6] * HIP; this.base.multiplyMatrices(own, this.J); }, side = Math.sin((u - 0.06) * 2 * Math.PI) * go * -0.014 + Math.sin(t * 0.45) * 0.012 * still;
    lie(-turn * 0.1, 0, turn * 0.03, side); this.put('seat', this.base, legs); lie(turn * (run ? 0.2 : 0.12) + Math.sin(t * 0.31) * 0.05 * still, run ? -0.13 : -0.025 - Math.sin(t * 1.5) * 0.008 * still, 0, side); this.trunk(top, skin, hair, kit);
    for (const e of [-1, 1]) { const w = -turn * -e * go * wave; if (run) this.limb(e * 0.206, 1.39, w * 0.6 + 0.75, 1.5, upper, sleeve, skin); else { const a = arms + w * 0.42 + Math.sin(t * 0.8 + e) * 0.02 * still; this.limb(e * 0.206, 1.39, a, 0.18 + Math.min(Math.abs(arms), 1.6) * 0.6 + Math.max(0, w) * 0.35, upper, sleeve, skin); } }
  }
  protected O = new THREE.Matrix4(); protected E = new THREE.Euler(0, 0, 0, 'YXZ');
  person(x: number, z: number, head: number, id: number, child: boolean, { step = 0, beat = 0, arms = 0, wave = 1, gone, run = false, stride, much = 1 }: Pose = {}, up = 0, shirt?: number) {
    if (this.count >= MOST) return; const p = this.en.rig.pose; if (Math.abs(x - p.x) > this.reach || Math.abs(z - p.z) > this.reach) return; this.count++;
    const of = (l: THREE.Color[], j: number) => l[Math.floor(h21(id, j) * l.length)], top = shirt === undefined ? of(this.warm ? PAINT.shirts : PAINT.coats, 3) : PAINT.shirts[shirt], skin = of(PAINT.skin, 4), legs = of(PAINT.legs, 5);
    const size = child ? 0.58 + h21(id, 6) * 0.2 : 0.92 + h21(id, 6) * 0.13, long = stride ?? (run ? STRIDE.run : STRIDE.walk) * size, u = gone === undefined ? beat / 6.2832 : gone / long + (stride ? 0 : h21(id, 15)), swing = Math.sin(u * 6.2832) * step * much;
    if (this.near(x, z)) { this.stand(x, z, head, size, up); this.whole(u - 0.25, step ? (Math.min(long / size, run ? 2.6 : 1.7)) * much : 0, run, arms, wave, id, top, skin, legs, of(PAINT.hair, 7)); this.stand(x, z, head, size, up); return; }
    this.stand(x, z, head, size, up + Math.abs(Math.cos(u * 6.2832)) * step * much * 0.04); this.put('body', this.base, top); this.put('head', this.base, skin); this.put('hair', this.base, of(PAINT.hair, 7));
    this.joint('leg', -0.095, 0.84, swing, legs); this.joint('leg', 0.095, 0.84, -swing, legs); const sleeve = this.warm ? skin : top; this.joint('arm', -0.255, 1.4, arms - swing * wave, sleeve); this.joint('arm', 0.255, 1.4, arms + swing * wave, sleeve);
  }
  /** Somebody who sits on a bench or at a table, `up` metres high, knees bent and feet on the ground. `busy` is how far the forearms are raised, as with a phone or a sandwich. */
  sitter(x: number, z: number, head: number, id: number, child: boolean, up: number, busy = 0) {
    if (this.count >= MOST) return; const p = this.en.rig.pose; if (Math.abs(x - p.x) > this.reach || Math.abs(z - p.z) > this.reach) return; this.count++; const of = (l: THREE.Color[], j: number) => l[Math.floor(h21(id, j) * l.length)], top = of(this.warm ? PAINT.shirts : PAINT.coats, 3), skin = of(PAINT.skin, 4), legs = of(PAINT.legs, 5), hair = of(PAINT.hair, 7), size = child ? 0.62 + h21(id, 6) * 0.16 : 0.92 + h21(id, 6) * 0.13, t = this.clock() / 1000 + h21(id, 16) * 50, sleeve = this.warm ? skin : top;
    /* the seat of the figure is at 0.78 of its height of 1, and its knees over the edge */ this.stand(x, z, head, size, up - 0.03 - 0.78 * size); const hip = 0.87, low = Math.min(SHIN, (up + (hip - 0.78) * size - 0.06) / size - 0.04), a = 1.42, b = Math.acos(Math.min(1, Math.max(0.2, low / SHIN))) * (h21(id, 18) < 0.5 ? -1 : 0.6);
    for (const e of [-0.09, 0.09]) this.leg(e, hip, 0, [a, b, 0], legs);
    if (!this.near(x, z)) { this.put('body', this.base, top); this.put('head', this.base, skin); this.put('hair', this.base, hair); for (const e of [-0.24, 0.24]) this.joint('arm', e, 1.38, 0.55 + busy * 0.4, sleeve); return; }
    this.put('seat', this.base, legs); this.J.makeRotationFromEuler(this.E.set(0.05 - busy * 0.12, Math.sin(t * 0.23) * 0.12, 0)); const e = this.J.elements; e[12] = 0; e[13] = HIP - e[5] * HIP; e[14] = -e[6] * HIP; this.base.multiply(this.J); this.trunk(top, skin, hair); for (const s of [-0.206, 0.206]) this.limb(s, 1.39, 0.42 + busy * 0.5 + Math.sin(t * 0.6 + s) * 0.03, 0.75 + busy, top, sleeve, skin);
  }
  /** Somebody at work outdoors, if they are near enough to have joints; if not, whoever asks draws them simpler. */
  worker(x: number, z: number, head: number, id: number, vest: string, pose: Pose): boolean {
    if (!this.near(x, z)) return false; const size = 0.95 + h21(id, 6) * 0.1, long = STRIDE.walk * size, much = pose.much ?? 1, own = Math.floor(h21(id, 4) * PAINT.skin.length); this.count++; this.stand(x, z, head, size);
    this.whole((pose.gone ?? 0) / long, pose.gone === undefined ? 0 : STRIDE.walk * much, false, pose.arms ?? 0, pose.wave ?? 0.7, id, SLEEVES, PAINT.skin[own], TROUSERS, SLEEVES, { vest: this.V.set(vest), sleeves: SLEEVES, hat: HATS[Math.floor(h21(id, 8) * HATS.length)] }); return true;
  }
  private V = new THREE.Color();
  flush() { for (const b of this.batch.values()) b.flush(); }
}
const SLEEVES = new THREE.Color('#5a5f66'), TROUSERS = new THREE.Color('#343c48'), HATS = COL(['#d9d5c8', '#d9d5c8', '#b98a35', '#4a6480']);
