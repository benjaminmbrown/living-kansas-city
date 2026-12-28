/**
 * Made-up boats on a city's lakes and large rivers, on the water that a file names (city.json "boats", made by tools/bake/boats.py). They go by the clock, so everyone sees
 * the same boat at the same place. Which kinds a lake has, and how many are out by season and hour, is guessed from its size: the map does not know what a lake allows.
 */
import * as THREE from 'three';
import { toX, toZ } from '../../../shared/geo.ts';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, U } from '../engine/env.ts';
import { h21 } from './cars.ts';
import { Batch, MODELS } from './models.ts';
import { Seen, WORDS } from './movers.ts';

export interface BoatFile { asOf: string; /** `trips` closed ways round the lake, `still` places to lie: latitude and longitude in millionths and centimetres of the water's height, then steps */ lakes: { name: string; ha: number; trips: number[][]; still: number[][] }[]; /** the middle of a river, and metres to the nearer bank at each point */ rivers: { name: string; line: number[]; bank: number[] }[] }
export type Craft = 'pontoon' | 'runabout' | 'jonboat' | 'kayak' | 'sloop' | 'tow';
/** metres a second */
const SPEED: Record<Craft, number> = { pontoon: 3.6, runabout: 9.5, jonboat: 2.6, kayak: 1.4, sloop: 2.4, tow: 3 };
const PAINT: Record<Craft, string[]> = { pontoon: ['#8e9599', '#4c3533', '#36434f', '#23262a', '#a8a294'], runabout: ['#e9e7e0', '#613a36', '#3a4c5e', '#24272b', '#c9a24a'], jonboat: ['#5c6650', '#7d8287', '#4d5a62', '#6c6553'], kayak: ['#c2562f', '#c79a2c', '#3f7f8c', '#6a8a3f', '#a83b3b'], sloop: ['#ffffff'], tow: ['#6b4438', '#4a5258', '#7a3a30', '#565049'] };
const pick = <T,>(a: T[], u: number) => a[Math.min(a.length - 1, Math.floor(u * a.length))], mod = (a: number, b: number) => a - Math.floor(a / b) * b;

/** A way over the water, closed for a round trip. */
export class Way {
  x: Float64Array; y: Float64Array; z: Float64Array; s: Float64Array; n: number; len: number; cx = 0; cz = 0; r = 0;
  constructor(d: number[], public closed: boolean, public bank?: number[]) {
    const m = d.length / 3, n = (this.n = m + (closed ? 1 : 0)); this.x = new Float64Array(n); this.y = new Float64Array(n); this.z = new Float64Array(n); this.s = new Float64Array(n); let la = 0, lo = 0, up = 0;
    for (let i = 0; i < m; i++) { la += d[i * 3]; lo += d[i * 3 + 1]; up += d[i * 3 + 2]; this.y[i] = up / 100; this.x[i] = toX(lo / 1e6); this.z[i] = toZ(la / 1e6); } if (closed) { this.x[m] = this.x[0]; this.y[m] = this.y[0]; this.z[m] = this.z[0]; }
    for (let i = 1; i < n; i++) this.s[i] = this.s[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.z[i] - this.z[i - 1]); this.len = this.s[n - 1] ?? 0;
    let a = Infinity, b = -Infinity, c = Infinity, e = -Infinity; for (let i = 0; i < n; i++) { a = Math.min(a, this.x[i]); b = Math.max(b, this.x[i]); c = Math.min(c, this.z[i]); e = Math.max(e, this.z[i]); } this.cx = (a + b) / 2; this.cz = (c + e) / 2; this.r = Math.hypot(b - a, e - c) / 2;
  }
  /** x, z, metres to the bank on a river, and the height of the water */
  at(s: number): [number, number, number, number] { if (this.closed) s = mod(s, this.len); let lo = 0, hi = this.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= s) lo = m; else hi = m; } const u = Math.min(1, Math.max(0, (s - this.s[lo]) / (this.s[hi] - this.s[lo] || 1))), k = this.bank; return [this.x[lo] + (this.x[hi] - this.x[lo]) * u, this.z[lo] + (this.z[hi] - this.z[lo]) * u, k ? k[lo] + (k[hi] - k[lo]) * u : 0, this.y[lo] + (this.y[hi] - this.y[lo]) * u]; }
}
/** What goes round a lake: every boat on one trip is of one kind of pace, so none runs into another. The outermost trip is for the slow; motors need room. */
export function craftOf(ha: number, trip: number, u: number): Craft { if (ha < 25) return u < 0.6 ? 'kayak' : 'jonboat'; if (trip === 0) return u < 0.45 ? 'pontoon' : u < 0.8 ? 'kayak' : 'jonboat'; if (ha < 90) return u < 0.6 ? 'pontoon' : u < 0.85 ? 'sloop' : 'jonboat'; return u < 0.5 ? 'runabout' : u < 0.75 ? 'pontoon' : 'sloop'; }
/** The share of the boats that are out: `leaf` 1 in summer and 0 in winter, `lamps` 1 at night. Assumed. A few go out in any weather but few at night. */
export const share = (leaf: number, lamps: number) => (0.3 + 0.6 * Math.min(1, Math.max(0, leaf))) * (1 - 0.85 * Math.min(1, Math.max(0, lamps)));
export interface Boat { x: number; /** the height of the water */ y: number; z: number; /** where it points */ dx: number; dz: number; craft: Craft; seed: number; speed: number; /** lake it lies on, or -1 on a river */ lake: number }

interface Trip { way: Way; craft: Craft; lake: number; id: number; /** boats at most */ n: number; dir: number; /** for a river: how far to the right, as a share of the way to the bank */ side: number }
/** Every boat that is out near a place at a moment, in seconds since 1970. */
export class Fleet {
  trips: Trip[] = []; still: { x: number; y: number; z: number; lake: number; id: number }[] = [];
  constructor(public file: BoatFile) {
    let id = 1; file.lakes.forEach((l, lake) => {
      let rank = 0; for (const t of l.trips) { const way = new Way(t, true), craft = craftOf(l.ha, rank++ ? 1 : 0, h21(id, 3)); this.trips.push({ way, craft, lake, id: id++, n: Math.max(1, Math.round(way.len / (craft === 'runabout' ? 1500 : 700))), dir: h21(id, 5) < 0.5 ? 1 : -1, side: 0 }); }
      for (const s of l.still) { const w = new Way(s, false); this.still.push({ x: w.x[0], y: w.y[0], z: w.z[0], lake, id: id++ }); }
    });
    for (const r of file.rivers) { const way = new Way(r.line, false, r.bank), big = r.bank.reduce((a, b) => a + b, 0) / r.bank.length > 100; for (const dir of [1, -1]) { if (big) this.trips.push({ way, craft: 'tow', lake: -1, id: id++, n: Math.max(1, Math.round(way.len / 9000)), dir, side: 0.24 }); this.trips.push({ way, craft: big ? 'runabout' : 'jonboat', lake: -1, id: id++, n: Math.max(1, Math.round(way.len / 3500)), dir, side: 0.62 }); } }
  }
  out(now: number, leaf: number, lamps: number, x: number, z: number, reach: number, far: boolean): Boat[] {
    const list: Boat[] = [], all = share(leaf, lamps);
    for (const t of this.trips) {
      const w = t.way; if ((far && t.craft !== 'tow') || Math.hypot(w.cx - x, w.cz - z) > w.r + reach) continue;
      const some = t.craft === 'tow' ? (leaf > 0.3 ? 0.7 : 0) : all, v = SPEED[t.craft], gap = w.len / t.n; /* tows run while the river is kept deep enough, from about April to November */
      for (let k = 0; k < t.n; k++) {
        const seed = h21(t.id * 13 + k, 71 + t.id); if (h21(t.id + 0.5, k * 7 + 2) >= some) continue;
        const s = mod((k + (h21(t.id, k + 9) - 0.5) * 0.5) * gap + v * now, w.len), at = t.dir > 0 ? s : w.len - s, h = t.craft === 'tow' ? 90 : 5, a = w.at(at + t.dir * h), b = w.at(at - t.dir * h), dx = a[0] - b[0], dz = a[1] - b[1], run = Math.hypot(dx, dz) || 1, m = w.at(at), o = t.side * m[2];
        const px = (a[0] + b[0]) / 2 - (dz / run) * o, pz = (a[1] + b[1]) / 2 + (dx / run) * o; if (Math.hypot(px - x, pz - z) < reach) list.push({ x: px, y: m[3], z: pz, dx: dx / run, dz: dz / run, craft: t.craft, seed, speed: v, lake: t.lake });
      }
    }
    if (!far) for (const p of this.still) {
      if (Math.abs(p.x - x) > reach || Math.abs(p.z - z) > reach || h21(p.id, 17) >= all * 0.45) continue; const seed = h21(p.id, 29), a = seed * 40 + Math.sin(now / 47 + seed * 9) * 0.35; /* it swings on its anchor */
      list.push({ x: p.x + Math.sin(now / 61 + seed * 7) * 2, y: p.y, z: p.z + Math.cos(now / 53 + seed * 5) * 2, dx: Math.sin(a), dz: Math.cos(a), craft: seed < 0.7 ? 'jonboat' : 'pontoon', seed, speed: 0, lake: p.lake });
    }
    return list;
  }
}
/** The pieces of a tow, two abreast and pushed from behind: [model, metres to the right, metres ahead of its middle] */
export function tow(seed: number): [string, number, number][] { const L = MODELS.barge.len, rows = 1 + Math.floor(seed * 3), out: [string, number, number][] = []; for (let k = 0; k < rows; k++) for (const s of [-5.35, 5.35]) out.push(['barge', s, 15 + (k - (rows - 1) / 2) * L]); out.push(['towboat', 0, -(rows * L) / 2]); return out; }

/** metres per pixel beyond which a small boat, and a tow, are too small to draw */
const FAR = 1.5, FAR_TOW = 14, LAMPS = 600;
export class Boats {
  movers = new Seen('boats');
  group = new THREE.Group(); count = 0; private fleet: Fleet | null = null; private batch = new Map<string, Batch>(); private wake: THREE.InstancedMesh; private lamps: THREE.Points;
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(1, 1, 1); private C = new THREE.Color();
  constructor(private en: Engine, private on: () => boolean, /** the time to show, in ms */ private clock: () => number) {
    const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); q.translate(0, 0, 0.5);
    this.wake = new THREE.InstancedMesh(q, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U }, vertexShader: 'varying vec2 vU; varying vec3 vW; void main(){ vU=vec2(position.x*2.,position.z); vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; gl_Position.z-=.0004*gl_Position.w; }', fragmentShader: COMMON_FRAG + 'varying vec2 vU; varying vec3 vW; void main(){ float x=abs(vU.x),t=vU.y; float arm=exp(-pow((x-.12-t*.75)/(.05+t*.1),2.))*(1.-t); float core=exp(-pow(x/(.13+t*.1),2.))*exp(-t*3.2); float n=.45+.8*noise(vW.xz*.35); float a=(arm*.45+core*.7)*n*smoothstep(0.,.03,t); gl_FragColor=vec4(vec3(.85,.9,.92)*(uSunCol*.28+uSkyCol*.9+uLamps*.02),a*.6); }' }), 256);
    this.wake.frustumCulled = false; this.wake.renderOrder = 6; this.wake.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(this.wake);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(LAMPS * 3), 3)); g.setAttribute('col', new THREE.Float32BufferAttribute(new Float32Array(LAMPS * 3), 3));
    this.lamps = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: 'attribute vec3 col; uniform vec2 uRes; varying vec3 vC; void main(){ vC=col; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=clamp(2.6*projectionMatrix[1][1]*uRes.y*.5/gl_Position.w,5.,26.); }', fragmentShader: 'precision highp float; uniform float uLamps; varying vec3 vC; void main(){ float d=length(gl_PointCoord*2.-1.); if(d>1.) discard; gl_FragColor=vec4(vC*(pow(1.-d,3.)*.5+exp(-d*d*40.)*1.4)*uLamps,1.); }' }));
    this.lamps.frustumCulled = false; this.lamps.renderOrder = 47; this.group.add(this.lamps); this.group.visible = false; en.scene.add(this.group);
  }
  load(f: BoatFile) { this.fleet = new Fleet(f); }
  private b(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); return b; }
  update() {
    const en = this.en, p = en.rig.pose, show = !!this.fleet && this.on() && en.mpp < FAR_TOW * en.city.more; this.group.visible = show; this.count = 0; this.movers.clear(); if (!show) { for (const b of this.batch.values()) b.flush(); return; }
    const now = this.clock() / 1000, lit = U.uLamps.value > 0.02, list = this.fleet!.out(now, U.uLeaf.value, U.uLamps.value, p.x, p.z, en.mpp < FAR * en.city.more ? Math.min(5000 * en.city.more, p.dist * 1.6 + 300) : p.dist * 1.6, en.mpp >= FAR * en.city.more); let wakes = 0, lamps = 0;
    const lp = this.lamps.geometry.getAttribute('position') as THREE.BufferAttribute, lc = this.lamps.geometry.getAttribute('col') as THREE.BufferAttribute;
    for (const o of list) {
      this.count++; const y = o.y + 0.02, u = (o.seed * 977) % 1, big = o.craft === 'tow', bob = big ? 0 : Math.sin(now * 1.3 + o.seed * 40) * 0.035;
      this.E.set(o.speed > 6 ? 0.05 : bob * 0.4, Math.atan2(-o.dx, -o.dz), bob); this.Q.setFromEuler(this.E); this.S.setScalar(1); this.C.set(pick(PAINT[o.craft], u)).multiplyScalar(0.85);
      this.movers.add(o.seed, o.x, y + 0.6, o.z, big ? 40 : MODELS[o.craft].len, WORDS[o.craft]);
      const pieces: [string, number, number][] = big ? tow(o.seed) : [[o.craft, 0, 0]]; let bow = 0, stern = 0;
      for (const [k, side, ahead] of pieces) { this.M.compose(this.V.set(o.x + o.dx * ahead - o.dz * side, y + bob, o.z + o.dz * ahead + o.dx * side), this.Q, this.S); this.b(k).add(this.M, this.C, o.seed, 0); const h = MODELS[k].len / 2; bow = Math.max(bow, ahead + h); stern = Math.min(stern, ahead - h); }
      if (o.speed && wakes < 256) { this.E.set(0, Math.atan2(-o.dx, -o.dz), 0); this.Q.setFromEuler(this.E); const L = big ? 150 : o.speed * 5.5; this.M.compose(this.V.set(o.x + o.dx * stern * 0.8, y + 0.07, o.z + o.dz * stern * 0.8), this.Q, this.S.set(big ? 46 : 2 + o.speed * 1.6, 1, L)); this.wake.setMatrixAt(wakes++, this.M); }
      if (lit && o.craft !== 'kayak' && lamps + 3 <= LAMPS) { const w = big ? 10 : 0.8, h = big ? 4 : 1.1, put = (side: number, ahead: number, up: number, r: number, g: number, b: number) => { lp.setXYZ(lamps, o.x + o.dx * ahead - o.dz * side, y + up, o.z + o.dz * ahead + o.dx * side); lc.setXYZ(lamps++, r, g, b); }; if (o.speed) { put(-w, bow * 0.85, h, 1, 0.06, 0.04); put(w, bow * 0.85, h, 0.05, 1, 0.3); } put(0, stern * 0.85, big ? 13 : 2.6, 1, 0.95, 0.85); }
    }
    this.wake.count = wakes; this.wake.visible = wakes > 0; this.wake.instanceMatrix.needsUpdate = wakes > 0; this.lamps.geometry.setDrawRange(0, lamps); this.lamps.visible = lamps > 0; if (lamps) lp.needsUpdate = lc.needsUpdate = true; for (const b of this.batch.values()) b.flush();
  }
}
