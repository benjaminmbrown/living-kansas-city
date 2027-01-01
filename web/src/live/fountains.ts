import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { inSeason } from './zoo.ts';

/**
 * Fountains ("fountains" in city.json, made by tools/bake/fountains.py): basins, jets in ponds, splash pads. Where they are, their outlines and names are from the map; how the water plays is a usual set for
 * the kind and the size, and that it runs in the warm half of the year only is assumed. The jets are ribbons along the path of thrown water, all moved by the graphics card.
 */
export type FountainRow = [id: number, kind: number, x: number, z: number, half: number, name: string, ring: number[], jets: number[]];
export interface FountainsFile { asOf: string; rows: FountainRow[] }
/** x and z from the middle, the way it is thrown (radians), how far it lands, how high it rises, its width: all in metres */
export type Jet = [x: number, z: number, way: number, far: number, high: number, wide: number];
export const BASIN = 0, POND = 1, SPLASH = 2, SMALL = 3, RUNS: [number, number] = [415, 1015], RIM = 0.5;
const POND_JETS = 11;

/** The jets of a fountain: those that are mapped, or a ring that plays inwards around one in the middle. */
export function jetsOf(r: FountainRow): Jet[] {
  const [id, kind, , , h10, , ring, own] = r, half = h10 / 10, out: Jet[] = [], turn = (id % 97) / 97;
  if (kind === POND) { const high = Math.min(2.6 + 1.6 * turn, half * 1.9), wide = high * 0.16; for (let k = 0; k < POND_JETS; k++) out.push([0, 0, ((k + turn) / POND_JETS) * Math.PI * 2, high * 0.62, high, wide]); out.push([0, 0, 0, 0.1, high * 1.15, wide]); return out; }
  if (kind === SPLASH) { const n = Math.min(14, Math.max(5, Math.round(half * 2))); for (let k = 0; k < n; k++) { const e = k * 2.4 + turn, d = Math.sqrt((k + 0.5) / n) * half * 0.7; out.push([Math.cos(e) * d, Math.sin(e) * d, e, k % 3 ? 0.1 : 1.6, k % 3 ? 1.1 : 1.9, 0.14]); } return out; }
  if (kind === SMALL) { for (let k = 0; k < 6; k++) out.push([0, 0, ((k + turn) / 6) * Math.PI * 2, half * 0.55, 1.5, 0.12]); out.push([0, 0, 0, 0.05, 1.9, 0.16]); return out; }
  const tall = Math.min(7, Math.max(1.4, half * 0.75)); if (own.length) { for (let i = 0; i + 1 < own.length; i += 2) out.push([own[i] / 10, own[i + 1] / 10, 0, 0.15, tall, 0.4]); return out; }
  // around the inside of the outline, evenly, each thrown towards the middle
  const p: [number, number][] = []; for (let i = 0; i + 1 < ring.length; i += 2) p.push([(ring[i] / 10) * 0.84, (ring[i + 1] / 10) * 0.84]); const len = p.map((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(b[0] - a[0], b[1] - a[1]); }), all = len.reduce((a, b) => a + b, 0), n = Math.min(28, Math.max(6, Math.round(all / 1.7)));
  for (let k = 0; k < n; k++) { let d = (k / n) * all, i = 0; while (d > len[i] && i < len.length - 1) d -= len[i++]; const a = p[i], b = p[(i + 1) % p.length], t = len[i] ? d / len[i] : 0, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t, l = Math.hypot(x, z); out.push([x, z, Math.atan2(-z, -x), l * 0.55, Math.min(3.2, 0.7 + l * 0.32), 0.16]); }
  for (let k = 0; k < 5; k++) out.push([0, 0, (k / 5) * Math.PI * 2 + turn, tall * 0.12, tall * (k ? 0.82 : 1), 0.34]); return out;
}
export const fountainName = (r: FountainRow) => r[5] || (r[1] === SPLASH ? 'Splash pad' : 'Fountain');
export const runs = (md: number) => inSeason(md, RUNS);
/** The rows of its card. */
export function fountainRows(r: FountainRow, asOf: string, metric: boolean, day: (s: string) => string): [string, string][] {
  const w = r[4] / 5; return [...(r[6].length ? [['Size', `About ${metric ? `${Math.round(w)} m` : `${Math.round(w * 3.281)} ft`} across, as mapped`] as [string, string]] : []), ['Water', 'Drawn from mid April to mid October. The jets are a usual set, not a copy, and nobody reports whether it is running'], ['Last updated', day(asOf)]];
}

/** Basins: a wall around, its top, and the water in it. `part` is 0 for stone and 1 for water. */
export function basin(r: FountainRow, y: number): { p: number[]; part: number[]; n: number[]; i: number[] } {
  const o = { p: [] as number[], part: [] as number[], n: [] as number[], i: [] as number[] }, x0 = r[2] / 10, z0 = r[3] / 10, half = r[4] / 10; let q: THREE.Vector2[] = []; if (r[1] === SMALL) for (let k = 0; k < 14; k++) q.push(new THREE.Vector2(Math.cos((k / 14) * Math.PI * 2) * half, Math.sin((k / 14) * Math.PI * 2) * half)); else for (let i = 0; i + 1 < r[6].length; i += 2) q.push(new THREE.Vector2(r[6][i] / 10, r[6][i + 1] / 10));
  if (q.length < 3 || r[1] === POND || r[1] === SPLASH) return o; if (THREE.ShapeUtils.area(q) > 0) q = q.reverse(); const N = q.length, side = (k: number) => { const a = q[(k + N) % N], b = q[(k + 1) % N], l = a.distanceTo(b) || 1; return new THREE.Vector2(-(b.y - a.y) / l, (b.x - a.x) / l); };
  const wide = Math.min(0.38, half * 0.2), inn = q.map((v, k) => { const a = side(k - 1), b = side(k), m = wide / Math.max(0.4, 1 + a.dot(b)); return new THREE.Vector2(v.x - (a.x + b.x) * m, v.y - (a.y + b.y) * m); });
  const quad = (c: [THREE.Vector2, number][], n: [number, number, number], part = 0) => { const s = o.part.length; for (const [v, h] of c) { o.p.push(x0 + v.x, y + h, z0 + v.y); o.part.push(part); o.n.push(...n); } for (let k = 2; k < c.length; k++) o.i.push(s, s + k - 1, s + k); };
  for (let k = 0; k < N; k++) { const m = (k + 1) % N, s = side(k); quad([[q[k], -1], [q[m], -1], [q[m], RIM], [q[k], RIM]], [s.x, 0, s.y]); quad([[q[k], RIM], [q[m], RIM], [inn[m], RIM], [inn[k], RIM]], [0, 1, 0]); quad([[inn[k], 0], [inn[k], RIM], [inn[m], RIM], [inn[m], 0]], [-s.x, 0, -s.y]); }
  const s = o.part.length; for (const v of inn) { o.p.push(x0 + v.x, y + RIM - 0.17, z0 + v.y); o.part.push(1); o.n.push(0, 1, 0); } for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(inn, [])) o.i.push(s + a, s + c, s + b); return o;
}

// The map's paving is drawn a little nearer than it lies (see ground.ts), so what is low is too, along the line of sight, or it would be hidden by it.
const NEARER = 'vec3 nearer(vec3 w){ vec3 e=cameraPosition-w; float d=length(e); return w+e/d*min(2.6,d*.3); }';
const POOL = COMMON_FRAG + `varying vec3 vW,vN; varying float vP; uniform float on;
void main(){ REFLCLIP vec3 n=normalize(vN),c; if(vP<.5){ vec3 a=vec3(.36,.345,.315)*(.88+.2*noise(vW.xz*1.3)); a=mix(a,vec3(.86,.89,.93),uSnow*smoothstep(.45,.85,n.y)); c=lit(a,n,vW,1.); }
 else if(on<.5) c=lit(mix(vec3(.3,.31,.3)*(.8+.3*noise(vW.xz*.9)),vec3(.86,.89,.93),uSnow),n,vW,.8);
 else { float r=noise(vW.xz*2.3+uTime*vec2(.9,.6))+noise(vW.xz*4.1-uTime*vec2(.7,1.1)); vec3 e=normalize(cameraPosition-vW); float f=.03+.45*pow(1.-max(e.y,0.),4.); c=lit(vec3(.045,.085,.09)*(.75+.35*r),n,vW,1.)+uSkyCol*f*(.6+.4*r)+vec3(.55,.75,.8)*uLamps*.04*r; }
 c=fog(c,vW,cameraPosition); if(uXray>.01) c=mix(c,c*.3+vec3(.008,.016,.026),uXray); gl_FragColor=vec4(c,1.); }`;
const JET_V = COMMON_VERT + NEARER + `attribute vec4 a,b; varying vec2 vU; varying float vL,vF; varying vec3 vW; vec3 way(float t){ return vec3(a.x+cos(a.w)*b.x*t, a.y+b.y*4.*t*(1.-t)*1.0, a.z+sin(a.w)*b.x*t); }
void main(){ float t=position.y; vec3 p=way(t), q=way(t+.02)-way(t-.02), e=cameraPosition-p; vec3 s=normalize(cross(q,e)+vec3(1e-5,0.,0.)); float w=b.z*(.35+.65*t+.35*t*t); vU=vec2(position.x,t); vL=b.y; vF=fract(b.w*7.31); p+=s*position.x*w; vW=p; gl_Position=projectionMatrix*viewMatrix*vec4(nearer(p),1.); }`;
const JET_F = COMMON_FRAG + `varying vec2 vU; varying float vL,vF; varying vec3 vW;
void main(){ REFLCLIP float fall=sqrt(max(vL,.3)*.82), s=vU.y*fall*2.-uTime*1.9+vF*9.; float d=noise(vec2(vU.x*2.2+vF*31.,s*3.1))*.6+noise(vec2(vU.x*5.+vF*17.,s*8.))*.5; float k=(1.-vU.x*vU.x)*smoothstep(.12+.45*vU.y,.75+.2*vU.y,d+.42*(1.-vU.y)); k*=smoothstep(0.,.03,vU.y)*(1.-smoothstep(.9,1.,vU.y)); if(k<.01) discard;
 vec3 c=lit(vec3(.82,.87,.9),vec3(0.,1.,0.),vW,1.)+vec3(1.,.95,.84)*uLamps*.34*(1.-.45*vU.y); c=fog(c,vW,cameraPosition); gl_FragColor=vec4(c,k*.8); }`;

const REACH = 1500, MOST = 1400, STEPS = 12;
export class Fountains {
  file: FountainsFile | null = null; private pools: THREE.Mesh | null = null; private jets: THREE.Mesh | null = null; private on01 = { value: 0 }; private at0 = { x: 1e9, z: 1e9, on: false };
  constructor(private en: Engine, private on: () => boolean, private md: () => number) {}
  load(f: FountainsFile) { this.file = f; }
  /** The fountains that run around a place, for the sounds. */
  near(x: number, z: number, r: number) { return this.file && this.on() && runs(this.md()) ? this.file.rows.filter((q) => Math.abs(q[2] / 10 - x) < r && Math.abs(q[3] / 10 - z) < r).map((q) => ({ id: q[0], x: q[2] / 10, z: q[3] / 10 })) : []; }
  /** The fountain at a point of the ground, while they are drawn. */
  at(x: number, z: number) { if (!this.file || !this.on()) return null; let best: FountainRow | null = null, d = 1; for (const r of this.file.rows) { const l = Math.hypot(r[2] / 10 - x, r[3] / 10 - z) / Math.max(3.2, r[4] / 10 + 1); if (l < d) { d = l; best = r; } } return best; }
  private work = { at: 0, P: [] as number[], T: [] as number[], N: [] as number[], I: [] as number[] };
  /** Puts all the fountains together, a few in each picture and before anyone is near. All in one took 30 ms. */
  private make() {
    const up = (r: FountainRow) => { let h = this.en.city.height(r[2] / 10, r[3] / 10); if (r[1] === BASIN) for (let i = 0; i + 1 < r[6].length; i += 2) h = Math.max(h, this.en.city.height((r[2] + r[6][i]) / 10, (r[3] + r[6][i + 1]) / 10) - 0.15); return h; }, { P, T, N, I } = this.work, rows = this.file!.rows, end = performance.now() + 2;
    while (this.work.at < rows.length) { if (performance.now() > end) return; const r = rows[this.work.at++], b = basin(r, up(r)), n = T.length; for (const v of b.p) P.push(v); T.push(...b.part); N.push(...b.n); for (const v of b.i) I.push(v + n); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(T, 1)); g.setIndex(I);
    this.pools = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, on: this.on01 }, vertexShader: COMMON_VERT + NEARER + 'attribute float part; varying vec3 vW,vN; varying float vP; void main(){ vP=part; vN=normal; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(nearer(position),1.); }', fragmentShader: POOL })); this.pools.frustumCulled = false; this.en.scene.add(this.pools);
    const j = new THREE.InstancedBufferGeometry(), v: number[] = [], x: number[] = []; for (let k = 0; k <= STEPS; k++) { v.push(-1, k / STEPS, 0, 1, k / STEPS, 0); if (k) x.push(k * 2 - 2, k * 2 - 1, k * 2, k * 2, k * 2 - 1, k * 2 + 1); } j.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); j.setIndex(x); for (const n of ['a', 'b']) j.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage)); j.instanceCount = 0;
    this.jets = new THREE.Mesh(j, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U }, vertexShader: JET_V, fragmentShader: JET_F })); this.jets.frustumCulled = false; this.jets.renderOrder = 6; this.en.scene.add(this.jets);
  }
  update() {
    const p = this.en.rig.pose, show = !!this.file && this.on() && p.dist < REACH * 1.3 && !!this.en.city.heightData; if (this.pools) this.pools.visible = show; if (this.jets) this.jets.visible = show && this.on01.value > 0; if (!this.pools && this.file && this.on() && this.en.city.heightData) this.make(); if (!show || !this.pools) return;
    const on = runs(this.md()); if (Math.hypot(p.x - this.at0.x, p.z - this.at0.z) < 60 && on === this.at0.on) return; this.at0 = { x: p.x, z: p.z, on }; this.on01.value = on ? 1 : 0; this.jets!.visible = on; if (!on) return;
    const near = this.file!.rows.map((r) => [Math.hypot(r[2] / 10 - p.x, r[3] / 10 - p.z), r] as const).filter(([d]) => d < REACH).sort((a, b) => a[0] - b[0]), g = this.jets!.geometry as THREE.InstancedBufferGeometry, a = g.getAttribute('a') as THREE.InstancedBufferAttribute, b = g.getAttribute('b') as THREE.InstancedBufferAttribute; let n = 0;
    for (const [, r] of near) { const x = r[2] / 10, z = r[3] / 10, y = this.en.city.height(x, z) + (r[1] === BASIN || r[1] === SMALL ? RIM - 0.15 : 0.05); for (const [jx, jz, way, far, high, wide] of jetsOf(r)) { if (n >= MOST) break; a.setXYZW(n, x + jx, y, z + jz, way); b.setXYZW(n, far, high, wide, n * 0.137); n++; } }
    g.instanceCount = n; a.needsUpdate = b.needsUpdate = true;
  }
}
