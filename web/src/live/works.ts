import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';

/**
 * The tanks and basins of water and sewage works, open to the sky: round settling tanks with a bridge that creeps around, basins with walls of
 * concrete, and lagoons with sloping banks. Outlines from OpenStreetMap, by tools/bake/works.py; how high the walls stand and what the water
 * looks like are the usual, not measured.
 */
export type Work = [kind: number, ...ring: number[]]; // 0 basin, 1 round tank, 2 lagoon; then x, z, x, z, .. in metres
export interface WorksFile { asOf: string; works: Work[] }
export interface Built { /** place */ p: number[]; /** what it is: 0 concrete, 1 water, 2 bank, 3 steel, 4 water that air is blown through */ k: number[]; n: number[]; i: number[] }
const WALL = 0.35, CURB = 1.1, LOW = 0.7;

const holds = (q: [number, number][], x: number, z: number) => { let odd = false; for (let i = 0, j = q.length - 1; i < q.length; j = i++) if (q[i][1] > z !== q[j][1] > z && x < ((q[j][0] - q[i][0]) * (z - q[i][1])) / (q[j][1] - q[i][1]) + q[i][0]) odd = !odd; return odd; };
/** Circles that cover one of them, where no tree can stand: a survey from the air takes pumps and railings for trees. */
export function cover(w: Work): [number, number, number][] {
  const q: [number, number][] = []; for (let i = 1; i + 1 < w.length; i += 2) q.push([w[i] as number, w[i + 1] as number]); const xs = q.map((p) => p[0]), zs = q.map((p) => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  if (w[0] === 1) return [[(x0 + x1) / 2, (z0 + z1) / 2, (x1 - x0) / 2 + 1]]; const out: [number, number, number][] = [], nx = Math.max(1, Math.ceil((x1 - x0) / 7)), nz = Math.max(1, Math.ceil((z1 - z0) / 7));
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) { const x = x0 + ((i + 0.5) * (x1 - x0)) / nx, z = z0 + ((j + 0.5) * (z1 - z0)) / nz; if (holds(q, x, z)) out.push([x, z, 5]); } return out;
}
/** One of them in metres, on level ground at `y`, its bridge at `turn`. */
export function shape(w: Work, y: number, turn = 0): Built {
  const out: Built = { p: [], k: [], n: [], i: [] }, kind = w[0], q: [number, number][] = []; for (let i = 1; i + 1 < w.length; i += 2) q.push([w[i] as number, w[i + 1] as number]); if (q.length > 1 && q[0][0] === q[q.length - 1][0] && q[0][1] === q[q.length - 1][1]) q.pop(); if (q.length < 3) return out;
  let area = 0; q.forEach(([a, b], i) => { const [c, d] = q[(i + 1) % q.length]; area += a * d - c * b; }); if (area < 0) q.reverse(); const N = q.length;
  const inner = (by: number) => q.map((b, i): [number, number] => { const a = q[(i + N - 1) % N], c = q[(i + 1) % N], n = (s: number[], e: number[]) => { const l = Math.hypot(e[0] - s[0], e[1] - s[1]) || 1; return [-(e[1] - s[1]) / l, (e[0] - s[0]) / l]; }, u = n(a, b), v = n(b, c), m = 1 + u[0] * v[0] + u[1] * v[1], f = by / Math.max(0.4, m); return [b[0] + (u[0] + v[0]) * f, b[1] + (u[1] + v[1]) * f]; });
  const quad = (a: number[], b: number[], c: number[], d: number[], k: number) => { const n = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).cross(new THREE.Vector3(d[0] - a[0], d[1] - a[1], d[2] - a[2])).normalize(), at = out.p.length / 3; if (n.y < 0) n.negate(); for (const v of [a, b, c, d]) { out.p.push(...v); out.n.push(n.x, n.y, n.z); out.k.push(k); } out.i.push(at, at + 1, at + 2, at, at + 2, at + 3); };
  const band = (a: [number, number][], ya: number, b: [number, number][], yb: number, k: number) => { for (let i = 0; i < N; i++) { const j = (i + 1) % N; quad([a[i][0], ya, a[i][1]], [a[j][0], ya, a[j][1]], [b[j][0], yb, b[j][1]], [b[i][0], yb, b[i][1]], k); } };
  const fill = (r: [number, number][], h: number, k: number) => { const at = out.p.length / 3; for (const [x, z] of r) { out.p.push(x, h, z); out.n.push(0, 1, 0); out.k.push(k); } for (const t of THREE.ShapeUtils.triangulateShape(r.map(([x, z]) => new THREE.Vector2(x, z)), [])) out.i.push(...t.map((v) => at + v)); };
  if (kind === 2) { const e = inner(-2.5), c = inner(1.5), f = inner(4.5); band(e, y - 0.6, q, y + 0.8, 2); band(q, y + 0.8, c, y + 0.8, 2); band(c, y + 0.8, f, y + 0.1, 2); fill(f, y + 0.25, 1); return out; }
  const c = inner(WALL); band(q, y - 1.5, q, y + CURB, 0); band(q, y + CURB, c, y + CURB, 0); band(c, y + CURB, c, y + LOW - 0.3, 0);
  const x0 = q.reduce((s, v) => s + v[0], 0) / N, z0 = q.reduce((s, v) => s + v[1], 0) / N, size = Math.abs(area) / 2;
  const deck = (a: number[], b: number[], wide: number, h: number, k: number) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, u = (-(b[1] - a[1]) / l) * wide * 0.5, v = ((b[0] - a[0]) / l) * wide * 0.5; quad([a[0] + u, h, a[1] + v], [b[0] + u, h, b[1] + v], [b[0] - u, h, b[1] - v], [a[0] - u, h, a[1] - v], k); for (const s of [1, -1]) quad([a[0] + u * s, h - 0.35, a[1] + v * s], [b[0] + u * s, h - 0.35, b[1] + v * s], [b[0] + u * s, h, b[1] + v * s], [a[0] + u * s, h, a[1] + v * s], k); };
  if (kind === 1) {
    const r = Math.sqrt(size / Math.PI), ring = (s: number): [number, number][] => Array.from({ length: 24 }, (_, i) => [x0 + Math.cos((i / 24) * 2 * Math.PI) * s, z0 + Math.sin((i / 24) * 2 * Math.PI) * s]); fill(c, y + LOW, 1);
    const m = N; const hub = ring(Math.max(0.7, r * 0.1)); { const a = hub.length; for (let i = 0; i < a; i++) { const j = (i + 1) % a; quad([hub[i][0], y + LOW - 0.2, hub[i][1]], [hub[j][0], y + LOW - 0.2, hub[j][1]], [hub[j][0], y + CURB + 0.5, hub[j][1]], [hub[i][0], y + CURB + 0.5, hub[i][1]], 0); } } fill(hub, y + CURB + 0.5, 0); void m;
    deck([x0, z0], [x0 + Math.cos(turn) * (r - 0.1), z0 + Math.sin(turn) * (r - 0.1)], 1.1, y + CURB + 0.55, 3); return out;
  }
  fill(c, y + LOW, size > 250 ? 4 : 1);
  // walls that part a long basin into lanes, with a walk across its middle
  const o = q.reduce((best, a, i) => { const b = q[(i + 1) % N], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l > best[0] ? [l, (b[0] - a[0]) / l, (b[1] - a[1]) / l] : best; }, [0, 1, 0]), along = q.map(([x, z]) => (x - x0) * o[1] + (z - z0) * o[2]), across = q.map(([x, z]) => (z - z0) * o[1] - (x - x0) * o[2]), a0 = Math.min(...along) + WALL, a1 = Math.max(...along) - WALL, b0 = Math.min(...across), b1 = Math.max(...across), at = (s: number, t: number) => [x0 + o[1] * s - o[2] * t, z0 + o[2] * s + o[1] * t];
  const laid = (a: number[], b: number[], wide: number, h: number, k: number) => { const S = 60, t = Array.from({ length: S + 1 }, (_, i) => i / S).filter((s) => holds(q, a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s)); if (t.length < 6) return; const p = (s: number) => [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]; deck(p(t[0]), p(t[t.length - 1]), wide, h, k); }; // only as far as the basin goes
  if (size > 0.88 * (a1 - a0) * (b1 - b0)) { const lanes = Math.min(8, Math.round((b1 - b0) / 7)); for (let i = 1; i < lanes; i++) { const t = b0 + ((b1 - b0) * i) / lanes; laid(at(a0, t), at(a1, t), 0.3, y + CURB - 0.05, 0); } if (a1 - a0 > 14) laid(at((a0 + a1) / 2, b0), at((a0 + a1) / 2, b1), 1, y + CURB + 0.1, 3); }
  return out;
}

const VERT = COMMON_VERT + 'attribute float kind; varying vec3 vW,vN; varying float vK; void main(){ vK=kind; vN=normal; vec4 w=modelMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }';
const FRAG = COMMON_FRAG + /* glsl */ `varying vec3 vW,vN; varying float vK;
void main(){ REFLCLIP
  int k=int(vK+.5); vec3 n=normalize(vN), a; float px=max(length(dFdx(vW)),length(dFdy(vW))), s=noise(vW.xz*.05)*.6+noise(vW.xz*.31)*.4;
  if(k==0) a=mix(vec3(.42,.41,.38),vec3(.53,.52,.48),s)*(n.y<.5?.86+.14*noise(vec2(vW.x+vW.z,vW.y*.3)):1.);
  else if(k==2) a=mix(vec3(.40,.38,.33),vec3(.50,.48,.43),s);
  else if(k==3) a=vec3(.36,.37,.37);
  else { a=mix(vec3(.040,.052,.045),vec3(.075,.078,.058),s); if(k==4){ float f=noise(vW.xz*.045+vec2(uTime*.002,-uTime*.0015))*.5+mix(.5,noise(vW.xz*2.1+vec2(-uTime*.04,uTime*.026)),1.-smoothstep(.15,.9,px))*.5; a=mix(vec3(.105,.090,.066),vec3(.205,.175,.130),smoothstep(.25,.75,f)); } }
  bool water=k==1||k==4; if(n.y>.5) a=mix(a,vec3(.80,.83,.88),uSnow*(water?.08:.85)); vec3 c=lit(a,n,vW,1.);
  if(water){ vec3 v=normalize(cameraPosition-vW), w=normalize(vec3((noise(vW.xz*.7+uTime*.03)-.5)*.10,1.,(noise(vW.zx*.7-uTime*.026)-.5)*.10)); float f=.03+.97*pow(1.-max(dot(v,w),0.),5.); c+=sky(reflect(-v,w))*f*(k==4?.35:.8); }
  if(uXray>.01) c=mix(c,c*.3+vec3(.008,.016,.026),uXray); gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }`;
/** Metres: works are built as the view comes this near, a square of the map at a time. */
const CELL = 2000, FAR = 9000;
export class Works {
  private cells = new Map<string, { list: Work[]; mesh?: THREE.Mesh }>(); private mat: THREE.ShaderMaterial | null = null; private depth: THREE.ShaderMaterial | null = null;
  constructor(private en: Engine) {}
  load(d: WorksFile) { for (const w of d.works) { const k = `${Math.floor((w[1] as number) / CELL)}_${Math.floor((w[2] as number) / CELL)}`, c = this.cells.get(k) ?? { list: [] }; c.list.push(w); this.cells.set(k, c); } }
  update() {
    if (!this.cells.size || !this.en.city.heightData) return; const p = this.en.rig.pose; let one = false;
    for (const [k, c] of this.cells) {
      const [i, j] = k.split('_').map(Number), near = Math.hypot((i + 0.5) * CELL - p.x, (j + 0.5) * CELL - p.z) < FAR + p.dist * 0.5 && p.dist < 16000; if (c.mesh) { if (c.mesh.visible !== near) { c.mesh.visible = near; this.en.sDirty = true; } } else if (near && !one) { one = true; this.build(c); }
    }
  }
  private build(c: { list: Work[]; mesh?: THREE.Mesh }) {
    const P: number[] = [], K: number[] = [], N: number[] = [], I: number[] = [];
    c.list.forEach((w, n) => { let y = -Infinity; for (let i = 1; i + 1 < w.length; i += 2) y = Math.max(y, this.en.city.height(w[i] as number, w[i + 1] as number)); const s = shape(w, y, n * 2.4), at = P.length / 3; for (const v of s.p) P.push(v); for (const v of s.k) K.push(v); for (const v of s.n) N.push(v); for (const v of s.i) I.push(at + v); });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1)); g.setIndex(I); g.computeBoundingSphere();
    this.mat ??= new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide }); this.depth ??= new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }' });
    const m = new THREE.Mesh(g, this.mat); m.userData.depth = this.depth; m.matrixAutoUpdate = false; c.mesh = m; this.en.scene.add(m); this.en.casters.push(m); this.en.sDirty = true;
  }
}
