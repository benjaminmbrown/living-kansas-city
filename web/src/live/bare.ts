import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';

/** Ground that machines keep bare, as where a landfill is being filled: earth with refuse rolled into it, ragged at its edge. Outlines of [x, z, x, z, ...] in the map's metres, put on the terrain when the camera comes near. */
const CELL = 4, FAR = 5000;
/** Metres from a point to the edge of an outline, less than nothing outside it. */
export function inside(ring: number[], x: number, z: number): number {
  let d = Infinity, within = false; for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const a = ring[j], b = ring[j + 1], c = ring[i], e = ring[i + 1], u = Math.min(1, Math.max(0, ((x - a) * (c - a) + (z - b) * (e - b)) / ((c - a) ** 2 + (e - b) ** 2 || 1))); d = Math.min(d, Math.hypot(x - a - (c - a) * u, z - b - (e - b) * u)); if (b > z !== e > z && x < ((a - c) * (z - e)) / (b - e) + c) within = !within;
  } return within ? d : -d;
}
/** The net of squares over an outline: places, each with its metres from the edge, and the triangles of those that touch it. */
export function net(ring: number[]): { at: [number, number, number][]; idx: number[] } {
  const xs = ring.filter((_, i) => !(i % 2)), zs = ring.filter((_, i) => i % 2), x0 = Math.min(...xs) - CELL, z0 = Math.min(...zs) - CELL, n = Math.ceil((Math.max(...xs) + CELL - x0) / CELL), m = Math.ceil((Math.max(...zs) + CELL - z0) / CELL), at: [number, number, number][] = [], idx: number[] = [];
  for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const x = x0 + i * CELL, z = z0 + j * CELL; at.push([x, z, inside(ring, x, z)]); }
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = i * (m + 1) + j; if (Math.max(at[q][2], at[q + 1][2], at[q + m + 1][2], at[q + m + 2][2]) > 0) idx.push(q, q + 1, q + m + 1, q + 1, q + m + 2, q + m + 1); } return { at, idx };
}
const VERT = COMMON_VERT + /* glsl */ `attribute float edge; varying float vE; varying vec3 vW; void main(){ vE=edge; vW=position; /* a little nearer along the line of sight, so that no hump of the ground comes through */ vec3 e=cameraPosition-position; float d=length(e); gl_Position=projectionMatrix*viewMatrix*vec4(position+e/d*min(.5,d*.002),1.); }`;
const FRAG = COMMON_FRAG + /* glsl */ `varying float vE; varying vec3 vW; void main(){ vec2 p=vW.xz; float big=noise(p*.03), mid=noise(p*.055+3.)*.45+noise(p*.21)*.3+noise(p*.83)*.25, fine=noise(p*2.3)*.6+noise(p*7.1)*.4, px=max(fwidth(p.x),fwidth(p.y));
  float a=smoothstep(0.,7.,vE-8.*big-3.*mid+2.); if(a<.01) discard; vec3 c=mix(vec3(.235,.19,.135),vec3(.165,.135,.10),smoothstep(.2,.8,mid)); c=mix(c,vec3(.20,.185,.17),smoothstep(.35,.8,big*.7+mid*.4)*smoothstep(12.,30.,vE)*.8); vec2 q=vec2(p.x*.82+p.y*.57,p.y*.82-p.x*.57); float rut=noise(vec2(q.x*.05,q.y*1.1))*noise(vec2(q.x*.02+9.,q.y*.12)); c*=1.-.3*smoothstep(.28,.5,rut)*(1.-smoothstep(.5,2.,px)); c*=.88+.24*fine;
  float bits=smoothstep(.74,.8,noise(p*1.35+7.))*smoothstep(8.,26.,vE)*smoothstep(.4,.6,big)*(1.-smoothstep(.25,1.2,px)); c=mix(c,mix(vec3(.50,.49,.46),vec3(.20,.25,.31),step(.5,noise(p*.9+31.))),bits*.75);
  c*=1.-.25*uWet; c=mix(c,vec3(.80,.83,.88),clamp(uSnow*.75,0.,1.)*(.6+.4*mid)); gl_FragColor=vec4(fog(lit(c,vec3(0.,1.,0.),vW,1.),vW,cameraPosition),a); }`;
export class Bare {
  group = new THREE.Group(); private wait: number[][] = []; private mat: THREE.ShaderMaterial | null = null;
  constructor(private en: Engine, private on: () => boolean) { this.group.visible = false; en.scene.add(this.group); }
  load(rings: number[][]) { this.wait = [...rings]; }
  update() {
    const p = this.en.rig.pose; this.group.visible = this.on(); if (!this.group.visible || !this.wait.length || !this.en.city.heightData) return;
    const i = this.wait.findIndex((r) => Math.hypot(r[0] - p.x, r[1] - p.z) < FAR && p.dist < FAR); if (i < 0) return; const { at, idx } = net(this.wait.splice(i, 1)[0]), g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at.flatMap(([x, z]) => [x, this.en.city.height(x, z) + 0.1, z]), 3)); g.setAttribute('edge', new THREE.Float32BufferAttribute(at.map((a) => a[2]), 1)); g.setIndex(idx); g.computeBoundingSphere();
    this.mat ??= new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -60 }); const o = new THREE.Mesh(g, this.mat); o.renderOrder = 4; o.matrixAutoUpdate = false; this.group.add(o);
  }
}
