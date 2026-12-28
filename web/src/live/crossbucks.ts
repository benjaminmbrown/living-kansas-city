import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { B, Batch } from './models.ts';
import { RAIL, type Sign } from './signs.ts';
import type { Timetable, Run } from './trains.ts';

/**
 * Railroad crossings: crossed boards on every side, and at some red lights that flash in turn and gates, from the file of tools/bake/railroad.py. Where a road crosses a track is mapped; what stands there mostly is
 * assumed. They go by the made-up trains (live/trains.ts): the lights begin before one comes, then the gate comes down, and it opens behind the last car. The simulated traffic waits there (live/queues.ts).
 */
export interface CrossingFile { asOf: string; /** what: 0 boards, 1 lights, 2 gates; 1 if that is assumed; by side x and z of the signs, the way one drives there in degrees and the length of the gate, lengths in tenths of a metre; and [line, seconds until the front of a train is there] */ places: [number, number, [number, number, number, number][], [number, number][]][] }

const /** seconds from the first flash to the train, from the first flash until the gate moves, and for the gate to come down */ WARN = 26, WAIT = 4, FALL = 8, /** metres behind the last car */ BEHIND = 9, /** radians, a gate that is up */ UP = 1.48;
/** Is a train coming, on, or just off a crossing? `at` are its places on the lines. */
export function taken(table: Timetable, runs: readonly Run[], at: readonly [number, number][]): boolean {
  for (const [line, sec] of at) { const s = table.tracks[line].along(sec); for (const r of runs) if (r.line === line && r.head + Math.max(3, r.speed) * WARN >= s && r.head - r.train.length < s + BEHIND) return true; }
  return false;
}
/** The angle of a gate after `dt` more seconds, `since` seconds after the lights began, or null while they are off. */
export const swing = (a: number, since: number | null, dt: number) => (since === null ? Math.min(UP, a + (UP / FALL) * 1.2 * dt) : since > WAIT ? Math.max(0, a - (UP / FALL) * dt) : a);
/** Which of the two lamps is lit: they change 50 times a minute. */
export const flash = (t: number, own: number) => Math.floor(t * (100 / 60) + own * 2) % 2;

const STEEL = '#8d9294', DARK = '#17191b', WHITE = '#d9d8d2', RED = '#8a1a1e';
/** x is to the right of those who drive there, z back towards them. */
function mast(what: number): THREE.BufferGeometry {
  const b = new B(), rgb = (hex: string) => { const k = new THREE.Color(hex); return [k.r, k.g, k.b]; }, H = what ? 3.9 : 3.3, w = 0.115, white = rgb(WHITE), grey = rgb(STEEL);
  b.box(0, -0.2, 0, 0.11, H + 0.2, 0.11, STEEL);
  for (const s of [-1, 1]) { const c = Math.SQRT1_2, L = 0.62, p = (u: number, v: number, z: number) => [c * (u - s * v), H - 0.42 + c * (s * u + v), z], z = 0.08 + (s > 0 ? 0.012 : 0); b.quad(p(-L, -w, z), p(L, -w, z), p(L, w, z), p(-L, w, z), white); b.quad(p(-L, w, z - 0.01), p(L, w, z - 0.01), p(L, -w, z - 0.01), p(-L, -w, z - 0.01), grey); }
  if (what) {
    b.box(0, 2.42, 0, 1.15, 0.07, 0.07, DARK); for (const x of [-0.42, 0.42]) for (const e of [1, -1]) { const at = (z: number) => z * e, disc: [number, number, number][] = [[at(0.09), 0.3, 2.46], [at(0.11), 0.3, 2.46], [at(0.11), 0, 2.46]], lens: [number, number, number][] = [[at(0.112), 0.15, 2.46], [at(0.15), 0.11, 2.46], [at(0.16), 0, 2.46]]; b.tube(x, e > 0 ? disc : [...disc].reverse(), 12, DARK); b.tube(x, e > 0 ? lens : [...lens].reverse(), 10, '#3a0b0c'); }
    b.tube(0, [[-0.1, 0, H + 0.08], [-0.1, 0.13, H + 0.08], [0.1, 0.13, H + 0.08], [0.1, 0, H + 0.08]], 8, STEEL); b.box(0, -0.1, 0, 0.5, 0.25, 0.5, '#9b978c');
  }
  if (what > 1) b.box(0, 0.8, 0.16, 0.42, 0.62, 0.34, STEEL);
  return b.build();
}
/** A gate one metre long, towards -x. */
function arm(): THREE.BufferGeometry { const b = new B(), n = 9; for (let i = 0; i < n; i++) b.box(-(i + 0.5) / n, -0.06, 0, 1 / n, 0.12, 0.05, i % 2 ? WHITE : RED); return b.build(); }
/** What balances it, on the other side. */
function weight(): THREE.BufferGeometry { return new B().box(0.45, -0.07, 0, 0.9, 0.1, 0.05, STEEL).box(0.9, -0.2, 0, 0.34, 0.36, 0.12, DARK).build(); }

interface Place { what: number; x: number; z: number; own: number; sides: { x: number; z: number; head: number; arm: number }[]; at: [number, number][]; /** when the lights began, seconds */ from: number | null; angle: number; seen: number; busy: boolean; sign: Sign[] }
const GRID = 500;
export class Crossbucks {
  group = new THREE.Group(); /** those with a train, near the view */ ringing: { id: number; x: number; z: number; own: number }[] = []; private all: Place[] = []; private cells = new Map<number, Place[]>(); private parts: Batch[] | null = null; private lamps: THREE.Points; private M = new THREE.Matrix4(); private N = new THREE.Matrix4(); private O = new THREE.Matrix4(); private C = new THREE.Color('#ffffff');
  constructor(private en: Engine, private on: () => boolean, /** the trains that are out; null while none are shown */ private trains: () => { table: Timetable; runs: readonly Run[] } | null) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(1200), 3));
    this.lamps = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: 'uniform vec2 uRes; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=clamp(1.5*projectionMatrix[1][1]*uRes.y*.5/gl_Position.w,5.,70.); }', fragmentShader: 'precision highp float; uniform float uLamps; void main(){ float d=length(gl_PointCoord*2.-1.); if(d>1.) discard; float a=pow(1.-d,3.)*(.25+.5*uLamps)+exp(-d*d*26.)*1.7; gl_FragColor=vec4(vec3(1.,.06,.03)*a,1.); }' }));
    this.lamps.frustumCulled = false; this.lamps.renderOrder = 47; this.group.add(this.lamps); this.group.visible = false; en.scene.add(this.group);
  }
  ready = false;
  load(f: CrossingFile) {
    f.places.forEach(([what, , sides, at], i) => { if (!sides.length) return; const l = sides.map(([x, z, h, a]) => ({ x: x / 10, z: z / 10, head: (h * Math.PI) / 180, arm: a / 10 })), p: Place = { what, x: l.reduce((s, q) => s + q.x, 0) / l.length, z: l.reduce((s, q) => s + q.z, 0) / l.length, own: (i * 0.618) % 1, sides: l, at, from: null, angle: UP, seen: -9, busy: false, sign: [] };
      if (at.length) p.sign = l.map((q) => ({ x: q.x, z: q.z, head: q.head, kind: RAIL, guess: true, value: 0, shut: () => this.shut(p) })); this.all.push(p); const k = Math.floor(p.x / GRID) * 4096 + Math.floor(p.z / GRID); const c = this.cells.get(k); if (c) c.push(p); else this.cells.set(k, [p]); }); this.ready = true;
  }
  private *near(x: number, z: number, r: number) { for (let i = Math.floor((x - r) / GRID); i <= Math.floor((x + r) / GRID); i++) for (let j = Math.floor((z - r) / GRID); j <= Math.floor((z + r) / GRID); j++) for (const p of this.cells.get(i * 4096 + j) ?? []) if (Math.hypot(p.x - x, p.z - z) < r) yield p; }
  /** Where the traffic waits while a train is there, in the shape of signs. */
  around(x: number, z: number, r: number): Sign[] { const out: Sign[] = []; for (const p of this.near(x, z, r + 20)) out.push(...p.sign); return out; }
  private shut(p: Place) { this.ask(p); return p.busy; }
  private asked = new Map<Place, number>();
  /** Looked up at most five times a second: hundreds of cars may ask. */
  private ask(p: Place) { const t = performance.now(); if (t - (this.asked.get(p) ?? -1e9) < 200) return; this.asked.set(p, t); const T = p.at.length ? this.trains() : null; p.busy = !!T && taken(T.table, T.runs, p.at); }
  update() {
    const en = this.en, p = en.rig.pose, show = this.on() && this.all.length > 0 && en.mpp < 1.6 * en.city.more && !!en.city.heightData; this.group.visible = show; this.ringing.length = 0; if (!show) return;
    this.parts ??= [mast(0), mast(1), mast(2), arm(), weight()].map((g) => new Batch(g, false, this.group, (o) => en.casters.push(o))); const now = performance.now() / 1000, reach = Math.min(1500 * en.city.more, 260 + p.dist * 1.5), P = this.lamps.geometry.getAttribute('position') as THREE.BufferAttribute, most = P.count; let n = 0;
    for (const c of this.near(p.x, p.z, reach)) {
      this.ask(c); const dt = Math.min(0.2, now - c.seen); if (now - c.seen > 1) { c.from = c.busy ? now - 99 : null; c.angle = c.busy ? 0 : UP; } c.seen = now; if (c.busy) c.from ??= now; else c.from = null; c.angle = swing(c.angle, c.from === null ? null : now - c.from, dt);
      const lit = c.what > 0 && (c.busy || c.angle < UP * 0.5); if (lit) this.ringing.push({ id: Math.round(c.x * 7 + c.z), x: c.x, z: c.z, own: c.own }); const on = flash(U.uTime.value, c.own);
      for (const q of c.sides) {
        this.M.makeRotationY(-q.head).setPosition(q.x, en.city.height(q.x, q.z), q.z); this.parts[c.what].add(this.M, this.C, -1, 0);
        const light = (x: number, y: number, z: number) => { if (n >= most) return; const e = this.M.elements; P.setXYZ(n++, e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]); };
        if (lit) { const x = on ? -0.42 : 0.42; light(x, 2.46, 0.2); light(-x, 2.46, -0.2); }
        if (c.what < 2) continue; const a = -c.angle, L = q.arm; this.N.makeRotationZ(a).setPosition(0, 1.12, 0.38); this.O.multiplyMatrices(this.M, this.N); this.parts[4].add(this.O, this.C, -1, 0); this.O.scale(new THREE.Vector3(L, 1, 1)); this.parts[3].add(this.O, this.C, -1, 0);
        if (lit) for (const [f, s] of [[1, 2], [0.66, on], [0.36, 1 - on]]) if (s) light(-Math.cos(c.angle) * L * f, 1.12 + Math.sin(c.angle) * L * f + 0.12, 0.38);
      }
    }
    P.needsUpdate = n > 0; this.lamps.geometry.setDrawRange(0, n); this.lamps.visible = n > 0; for (const b of this.parts) b.flush();
  }
}
