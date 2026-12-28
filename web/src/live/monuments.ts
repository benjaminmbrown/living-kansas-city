import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { toX, toZ } from '../../../shared/geo.ts';

/**
 * Monuments of stone, which a tower with windows is wrong for: fluted shafts and plain halls, from a small file that a person writes ("monuments" in city.json). Measures are a
 * survey's, all heights over `foot`, metres above the sea. Lamps at the foot light them at night; a shaft with `steam` has a lit plume on top then. The map's own buildings make way.
 */
export interface Shaft { at: [number, number]; height: number; /** half the width at the foot and under the crown */ foot: number; top: number; /** rounded ribs around it, with deep flutes between */ lobes: number; steam?: 1 }
export interface Hall { ring: [number, number][]; top: number }
export interface Monument { name: string; foot: number; stone: string; shafts: Shaft[]; halls: Hall[] }
export interface MonumentsFile { asOf: string; from: string; places: Monument[] }
const DEEP = 9; // how far down walls go, as the ground around is coarser than the survey

/** How far out a shaft's face is, in parts of its width, `e` around it: wide ribs, the first to the east, narrow flutes between them, and flat bands at the foot and the crown. */
export function rib(e: number, lobes: number, up: number) {
  const t = 1 - Math.abs(((((e / (Math.PI * 2)) * lobes) % 1) + 1) % 1 - 0.5) * 2, flute = Math.max(0, (t - 0.56) / 0.44), band = Math.min(1, Math.max(0, (up - 0.05) / 0.06)) * Math.min(1, Math.max(0, (0.955 - up) / 0.02)); return 1 - 0.36 * Math.sqrt(1 - (1 - flute) ** 2) * band;
}
export interface Made { p: number[]; h: number[]; /** how open to the light, less down in a flute */ s: number[]; i: number[] }
export function shaft(s: Shaft, foot: number): Made {
  const o: Made = { p: [], h: [], s: [], i: [] }, x = toX(s.at[0]), z = toZ(s.at[1]), N = s.lobes * 24, crown = 0.955, rows: [number, number][] = [[-DEEP / s.height, 1.02], [0.02, 1.02], [0.021, 1], [0.05, 1], [0.08, 1], [0.11, 1], [0.3, 1], [0.5, 1], [0.7, 1], [0.86, 1], [0.935, 1], [crown, 1], [0.956, 0.93], [0.985, 0.9], [0.986, 0.8], [1, 0.76], [1, 0.45], [0.985, 0]];
  rows.forEach(([v, k], j) => { const wide = (s.foot + (s.top - s.foot) * Math.min(1, Math.max(0, v))) * k; for (let q = 0; q <= N; q++) { const e = (q / N) * Math.PI * 2, k0 = rib(e, s.lobes, v), r = wide * k0; o.s.push(1 - (1 - k0) * 1.15); o.p.push(x + Math.cos(e) * r, foot + v * s.height, z + Math.sin(e) * r); o.h.push(v); if (j && q) { const b = j * (N + 1) + q, a = b - N - 1; o.i.push(a - 1, b - 1, a, a, b - 1, b); } } });
  return o;
}
export function hall(l: Hall, foot: number): Made {
  const o: Made = { p: [], h: [], s: [], i: [] }, q = l.ring.map(([lon, lat]) => new THREE.Vector2(toX(lon), toZ(lat))), top = foot + l.top, put = (v: THREE.Vector2, y: number, h: number) => { o.p.push(v.x, y, v.y); o.h.push(h); o.s.push(1); return o.h.length - 1; };
  q.forEach((a, k) => { const b = q[(k + 1) % q.length], n = put(a, foot - DEEP, 0.8); put(b, foot - DEEP, 0.8); put(b, top, 1); put(a, top, 1); o.i.push(n, n + 1, n + 2, n, n + 2, n + 3); });
  const c = q.reduce((s, v) => s.add(v), new THREE.Vector2()).divideScalar(q.length), lid = q.map((v) => put(v, top, 1)), inn = q.map((v) => put(v.clone().lerp(c, 0.05), top, 1)), low = q.map((v) => put(v.clone().lerp(c, 0.05), top - 0.7, 1)); q.forEach((_, k) => { const m = (k + 1) % q.length; o.i.push(lid[k], lid[m], inn[m], lid[k], inn[m], inn[k], inn[k], inn[m], low[m], inn[k], low[m], low[k]); }); for (const [a, b, d] of THREE.ShapeUtils.triangulateShape(q, [])) o.i.push(low[a], low[b], low[d]);
  return o;
}

const FRAG = COMMON_FRAG + `varying vec3 vW,vN; varying float vH,vS; uniform vec3 stone;
void main(){ REFLCLIP vec3 n=normalize(vN); float row=vW.y/1.1, w=fwidth(row), joint=(1.-smoothstep(.02,.06,min(fract(row),1.-fract(row))))*(1.-smoothstep(.15,.5,w)); vec3 a=stone*(.92+.12*noise(vec2(vW.x+vW.z,vW.y)*.5)+.06*noise(vW.xz*.07))*(1.-.16*joint)*vS;
 a=mix(a,vec3(.86,.89,.93),uSnow*smoothstep(.45,.85,n.y)); float side=1.-smoothstep(.3,.8,abs(n.y)); vec3 c=lit(a,n,vW,1.)+a*vec3(1.,.87,.66)*uLamps*side*mix(.9,.22,smoothstep(0.,1.,vH)); c=fog(c,vW,cameraPosition); if(uXray>.01) c=mix(c,c*.3+vec3(.008,.016,.026),uXray); gl_FragColor=vec4(c,1.); }`;
/** Steam: a card that turns to the eye, blown one way and coming apart as it rises. */
const STEAM = COMMON_FRAG + `varying vec2 vP; void main(){ float t=uTime*.55, y=vP.y; vec2 q=vec2(vP.x*2.2+noise(vec2(y*2.4-t,3.))*.5*y,y*2.6-t*1.4); float d=noise(q*1.7)*.6+noise(q*4.1+7.)*.4, wide=.22+.62*y, k=smoothstep(wide,wide*.25,abs(vP.x))*(1.-y)*smoothstep(0.,.08,y); k*=smoothstep(.18,.75,d+.35*(1.-y)); gl_FragColor=vec4(mix(vec3(1.,.45,.14),vec3(1.,.72,.42),y)*k*1.1*uLamps,0.); }`;

export class Monuments {
  constructor(private en: Engine) {}
  load(d: MonumentsFile) {
    for (const m of d.places) {
      const P: number[] = [], H: number[] = [], S: number[] = [], I: number[] = []; for (const o of [...m.shafts.map((s) => shaft(s, m.foot)), ...m.halls.map((l) => hall(l, m.foot))]) { const n = H.length; P.push(...o.p); H.push(...o.h); S.push(...o.s); for (const i of o.i) I.push(n + i); }
      const g = new THREE.BufferGeometry(), c = new THREE.Color(m.stone); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('up01', new THREE.Float32BufferAttribute(H, 1)); g.setAttribute('open', new THREE.Float32BufferAttribute(S, 1)); g.setIndex(I); g.computeVertexNormals(); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, stone: { value: new THREE.Vector3(c.r, c.g, c.b) } }, vertexShader: COMMON_VERT + 'attribute float up01,open; varying vec3 vW,vN; varying float vH,vS; void main(){ vH=up01; vS=open; vN=normal; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: FRAG }));
      mesh.userData.depth = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }' }); this.en.scene.add(mesh); this.en.casters.push(mesh);
      for (const s of m.shafts) if (s.steam) {
        const q = new THREE.PlaneGeometry(2, 1); q.translate(0, 0.5, 0); const o = new THREE.Mesh(q, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, uniforms: { ...U }, vertexShader: COMMON_VERT + 'varying vec2 vP; void main(){ vP=position.xy; vec3 o=(modelMatrix*vec4(0.,0.,0.,1.)).xyz, e=cameraPosition-o; vec2 s=normalize(vec2(e.z,-e.x)+1e-4); vec3 w=o+vec3(s.x,0.,s.y)*position.x*5.5+vec3(0.,position.y*11.,0.); gl_Position=projectionMatrix*viewMatrix*vec4(w,1.); }', fragmentShader: STEAM }));
        o.position.set(toX(s.at[0]), m.foot + s.height - 1, toZ(s.at[1])); o.frustumCulled = false; o.renderOrder = 6; this.en.scene.add(o); this.en.onFrame.push(() => { const p = this.en.rig.pose; o.visible = U.uLamps.value > 0.05 && Math.hypot(p.x - o.position.x, p.z - o.position.z) < 6000; });
      }
    }
    this.en.sDirty = true; const flat = (r: [number, number][]) => r.flatMap(([lon, lat]) => [toX(lon), toZ(lat)]); return d.places.flatMap((m) => [...m.shafts.map((s) => ({ ring: around(s), tall: s.height })), ...m.halls.map((q) => ({ ring: grow(flat(q.ring), 0.6), tall: q.top }))].map((q) => ({ ...q, gone: 1 as const })));
  }
}
/** What the map has where a shaft stands is seldom drawn as exactly, so all that is whole within a few metres of it goes. */
export const around = (s: Shaft) => Array.from({ length: 16 }, (_, k) => { const e = (k / 8) * Math.PI, r = s.foot + 5; return [toX(s.at[0]) + Math.cos(e) * r, toZ(s.at[1]) + Math.sin(e) * r]; }).flat();
/** Whether a ring x, z, x, z, .. has a point in it. */
export function inside(r: number[], x: number, z: number) { let odd = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd; return odd; }
/** A ring a little larger, so that corners on its line are inside. */
export function grow(r: number[], by: number) { const n = r.length / 2, cx = r.reduce((s, v, k) => s + (k % 2 ? 0 : v), 0) / n, cz = r.reduce((s, v, k) => s + (k % 2 ? v : 0), 0) / n; return r.map((v, k) => { const c = k % 2 ? cz : cx, l = Math.hypot(r[k - (k % 2)] - cx, r[k - (k % 2) + 1] - cz) || 1; return v + ((v - c) / l) * by; }); }
