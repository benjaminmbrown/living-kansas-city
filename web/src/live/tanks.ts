import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { lean } from '../engine/lean.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { parts } from './parts.ts';

/**
 * Water towers, from a file a city names (city.json "tanks"). Their height and the width of the tank are measured; from those the four usual
 * shapes are built: a tank on legs, on one column, on a wide column, and one that stands on the ground. All are one mesh, so that a hundred
 * cost one call, and they are painted steel: they take the light of the sun and sky, throw a shadow, and do not shine by night.
 * Silos, storage tanks and chimneys are drawn the same way from a file of their own ("vats", made by tools/bake/vats.py), and are always there, as the buildings they replace were.
 */
export type Shape = 'legs' | 'column' | 'wide' | 'ground' | /** a silo or a storage tank: walls to `eave` and a cone on top */ 'bin' | /** or a flat roof */ 'flat' | /** a chimney, open at the top */ 'stack';
export interface Tank { id: string; name: string; kind: string; lat: number; lon: number; /** metres, to the top */ height: number; /** of a bin: how high its walls are */ eave?: number; /** half the width of the tank */ r: number; shape: Shape; /** how far around it the map's own building and trees make way, metres; 0 where it comes out of a building that stays */ over?: number; paint: string; /** a second colour for the legs, in bands */ bands?: string; /** warning lights, as a tower has them (towers.ts) */ beacons?: { levels: number[]; side?: number[]; perMinute: number; white?: 'day' | 'always' }; rows: [string, string][]; asOf: string; more?: string }
export interface Made { p: number[]; n: number[]; c: number[]; i: number[] }

/** The outline of the tank and what it stands on, from the foot up, as [distance from the middle, height]. */
export function outline(t: Tank): [number, number][] {
  const { r, height: h } = t, dome = (from: number, k: number) => Array.from({ length: 6 }, (_, j): [number, number] => { const a = ((j + 1) / 6) * Math.PI * 0.5; return [Math.cos(a) * r, from + Math.sin(a) * k]; });
  const bowl = (from: number, k: number, least: number) => Array.from({ length: 6 }, (_, j): [number, number] => { const a = (j / 6) * Math.PI * 0.5; return [Math.max(least, Math.sin(a) * r), from + (1 - Math.cos(a)) * k]; });
  if (t.shape === 'flat') return [[r, 0], [r, h], [0, h]]; if (t.shape === 'bin') return [[r, 0], [r, Math.min(h, t.eave ?? h * 0.8)], [Math.min(0.5, r * 0.15), h], [0, h]];
  if (t.shape === 'stack') { const k = r * 0.7; return [[r, 0], [k, h - r * 0.5], [k * 1.12, h - r * 0.5], [k * 1.12, h], [k * 0.8, h], [k * 0.75, h - r * 2]]; }
  if (t.shape === 'ground') { const k = Math.min(r * 0.3, h * 0.2); return [[r, 0], [r, h - k], ...dome(h - k, k)]; }
  const deep = Math.min(h * 0.45, r * (t.shape === 'column' ? 1.5 : t.shape === 'wide' ? 1.05 : 1.35)), low = h - deep, side = low + deep * 0.5, up = low + deep * 0.68;
  if (t.shape === 'legs') return [[0.9, 0], [0.9, low], ...bowl(low, side - low, 0.9).slice(1), [r, side], [r, up], ...dome(up, h - up)];
  const c = t.shape === 'wide' ? r * 0.52 : Math.max(1.1, r * 0.2), foot = t.shape === 'wide' ? c : c * 2.3; // one column spreads at the foot
  return [[foot, 0], [foot * 0.8 + c * 0.2, h * 0.04], [c, h * 0.13], [c, low], ...bowl(low, side - low, c).slice(1), [r, side], [r, up], ...dome(up, h - up)];
}
/** How far out it reaches at a height, legs and all. */
export const reach = (t: Tank, h: number) => { const o = outline(t); if (t.shape === 'legs') { const k = o.findIndex((q) => q[0] >= t.r); if (h < o[k][1]) return t.r; } for (let i = 1; i < o.length; i++) if (h <= o[i][1]) return Math.max(o[i][0], o[i - 1][0]); return 0; };

export function shape(t: Tank): Made {
  const out: Made = { p: [], n: [], c: [], i: [] }, rgb = (s: string) => new THREE.Color(s).toArray(), own = rgb(t.paint), second = t.bands ? rgb(t.bands) : own, o = outline(t), N = 24;
  const vert = (p: number[], n: number[], c: number[]) => { out.p.push(...p); out.n.push(...n); out.c.push(...c); return out.p.length / 3 - 1; };
  for (let k = 1; k < o.length; k++) { // each ring has its own corners along the outline, smooth around
    const [a, b] = [o[k - 1], o[k]], dr = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dr, dy); if (L < 0.01) continue; const nr = dy / L, ny = -dr / L; let was = -1;
    for (let j = 0; j <= N; j++) { const e = (j / N) * Math.PI * 2, x = Math.cos(e), z = Math.sin(e), lo = vert([x * a[0], a[1], z * a[0]], [x * nr, ny, z * nr], own), hi = vert([x * b[0], b[1], z * b[0]], [x * nr, ny, z * nr], own); if (j) out.i.push(was, was + 1, lo, lo, was + 1, hi); was = lo; }
  }
  const bar = (a: number[], b: number[], w: number, sides: number, c: number[]) => { const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), u = new THREE.Vector3(Math.abs(d.y) > 0.9 ? 1 : 0, Math.abs(d.y) > 0.9 ? 0 : 1, 0).cross(d).normalize(), v = d.clone().cross(u); let was = -1; for (let j = 0; j <= sides; j++) { const e = (j / sides) * Math.PI * 2, n = u.clone().multiplyScalar(Math.cos(e)).addScaledVector(v, Math.sin(e)), lo = vert([a[0] + n.x * w, a[1] + n.y * w, a[2] + n.z * w], n.toArray(), c), hi = vert([b[0] + n.x * w, b[1] + n.y * w, b[2] + n.z * w], n.toArray(), c); if (j) out.i.push(was, lo, was + 1, lo, hi, was + 1); was = lo; } };
  if (t.shape === 'legs') {
    const top = o.find((q) => q[0] >= t.r)![1], legs = t.r < 6 ? 4 : t.r < 9 ? 6 : 8, at = (j: number, y: number) => { const e = ((j + 0.5) / legs) * Math.PI * 2, q = t.r * (1.12 - 0.12 * (y / top)); return [Math.cos(e) * q, y, Math.sin(e) * q]; }, decks = Math.max(2, Math.round(top / 11)), w = 0.24 + t.r * 0.028;
    for (let j = 0; j < legs; j++) for (let k = 0; k < decks; k++) {
      const lo = (top * k) / decks, hi = (top * (k + 1)) / decks, parts = t.bands ? 2 : 1; for (let m = 0; m < parts; m++) bar(at(j, lo + ((hi - lo) * m) / parts), at(j, lo + ((hi - lo) * (m + 1)) / parts), w, 6, (k * parts + m) % 2 ? second : own);
      bar(at(j, lo), at(j + 1, hi), 0.07, 3, own); bar(at(j + 1, lo), at(j, hi), 0.07, 3, own); if (k < decks - 1) bar(at(j, hi), at(j + 1, hi), 0.14, 4, own);
    }
    const rail = Array.from({ length: 24 }, (_, j) => { const e = (j / 24) * Math.PI * 2; return [Math.cos(e) * (t.r + 0.6), top, Math.sin(e) * (t.r + 0.6)]; }); rail.forEach((q, j) => bar(q, rail[(j + 1) % 24], 0.32, 4, own)); // the walk around the tank
  }
  return out;
}

export class Tanks {
  hover: string | null = null; selected: string | null = null; private set: Tank[] = []; private own: { t: Tank; x: number; y: number; z: number }[] = []; private mesh: THREE.Mesh | null = null;
  constructor(private en: Engine, private on: () => boolean, /** the walls show the rings they are put together from */ private rings = false) {}
  add(set: Tank[]) { this.set = set; }
  get list(): readonly Tank[] { return this.set; }
  /** All in one shape, one of them after the other so that no frame has to wait for the lot. */
  private *build(): Generator<void, void, void> {
    const P: number[] = [], N: number[] = [], C: number[] = [], W: number[] = [], I: number[] = [];
    const own: typeof this.own = []; for (const [who, t] of this.set.entries()) { const x = toX(t.lon), z = toZ(t.lat), y = Math.max(0, this.en.city.height(x, z)), m = shape(t), from = P.length / 3; for (let k = 0; k < m.p.length; k += 3) { P.push(m.p[k] + x, m.p[k + 1] + y - (m.p[k + 1] === 0 ? 1.5 : 0), m.p[k + 2] + z); W.push(who); } for (const v of m.n) N.push(v); for (const v of m.c) C.push(v); for (const i of m.i) I.push(from + i); own.push({ t, x, y, z }); yield; } // the feet go a little into the ground, which slopes
    const g = new THREE.BufferGeometry(); for (const [name, v, size] of [['position', P, 3], ['normal', N, 3], ['tint', C, 3], ['who', W, 1]] as const) { g.setAttribute(name, new THREE.Float32BufferAttribute(v, size)); yield; } g.setIndex(I); yield; lean(g); yield;
    const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, sel: { value: new THREE.Vector2(-1, -1) } }, vertexShader: COMMON_VERT + 'attribute vec3 tint; attribute float who; uniform vec2 sel; varying vec3 vW,vN,vC; varying float vO; void main(){ vC=tint; vN=normal; vec4 p=modelMatrix*vec4(position,1.); vW=p.xyz; vO=abs(who-sel.x)<.5?1.:abs(who-sel.y)<.5?.5:0.; gl_Position=projectionMatrix*viewMatrix*p; }',
      fragmentShader: COMMON_FRAG + (this.rings ? '#define RINGS\n' : '') + 'varying vec3 vW,vN,vC; varying float vO; void main(){ REFLCLIP vec3 n=normalize(vN); float streak=.93+.1*noise(vec2(atan(n.z,n.x)*.35,vW.y*.004))+.05*noise(vW.xz*.05); vec3 a=vC*streak; \n#ifdef RINGS\nfloat up=vW.y/1.12, px=fwidth(up), ln=abs(fract(up)-.5); a*=1.-.16*step(abs(n.y),.1)*smoothstep(.5-max(px,.035),.5,ln)*(1.-smoothstep(.12,.4,px));\n#endif\n a=mix(a,vec3(.86,.89,.93),uSnow*smoothstep(.45,.85,n.y)); vec3 c=lit(a,n,vW,1.); c=fog(c,vW,cameraPosition); c=mix(c,c*1.35+vec3(.05,.04,.02),vO); if(uXray>.01) c=mix(c,c*.3+vec3(.008,.016,.026),uXray); gl_FragColor=vec4(c,1.); }' });
    const m = new THREE.Mesh(g, mat); m.frustumCulled = false; m.userData.depth = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }' });
    this.own = own; this.mesh = m; this.en.scene.add(m); this.en.casters.push(m); this.en.sDirty = true;
  }
  private work: Generator<void, void, void> | null = null;
  update() {
    if (!this.mesh) { if (!this.set.length || !this.en.city.heightData || (!this.work && !this.en.turn())) return; this.work ??= this.build(); if (!parts(this.work, this.en.frameMs)) return; this.work = null; }
    const m = this.mesh!, was = m.visible; m.visible = this.on(); if (was !== m.visible) this.en.sDirty = true; const who = (id: string | null) => (id === null ? -1 : this.own.findIndex((o) => o.t.id === id)); ((m.material as THREE.ShaderMaterial).uniforms.sel.value as THREE.Vector2).set(who(this.selected), who(this.hover));
  }
  find(id: string) { return this.own.find((o) => o.t.id === id) ?? null; }
  /** the water tower under a point on the screen, the nearest of them, with a little to spare */
  pick(px: number, py: number, w: number, h: number, spare = 4): string | null {
    if (!this.mesh?.visible) return null; const v = new THREE.Vector3(), cam = this.en.rig.cam, f = cam.projectionMatrix.elements[5] * h * 0.5; let best: string | null = null, near = Infinity;
    for (const o of this.own) { const away = Math.hypot(cam.position.x - o.x, cam.position.y - o.y - o.t.height / 2, cam.position.z - o.z); if (away > near || (Math.max(o.t.height, o.t.r * 2) * f) / away < 14) continue; /* too small to mean */
      for (let i = 0; i <= 10; i++) { const y = (o.t.height * i) / 10; v.set(o.x, o.y + y, o.z).project(cam); if (v.z > 1) continue; if (Math.hypot(px - ((v.x + 1) / 2) * w, py - ((1 - v.y) / 2) * h) < (Math.max(reach(o.t, y), o.t.height / 20) * f) / away + spare) { best = o.t.id; near = away; break; } } }
    return best;
  }
}
