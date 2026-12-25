import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import type { City } from '../../../shared/city.ts';

/**
 * Tall lattice towers a city names (city.json "towers"): square, straight-sided, standing on their own four legs, with an antenna on top.
 * Buildings come from footprints, and a tower like this has none, so without this the tallest thing in a city can be missing. Every member
 * is a line that keeps its true width near by and never gets thinner than about a pixel, so the tower neither shimmers nor vanishes far off.
 * After dark come the floodlight on it, in the city's colours, its steady work lights, and the warning beacons, which all flash together.
 */
export type TowerSet = NonNullable<City['towers']>[number];
export const FACE = 0, LEG = 1, ANTENNA = 2, INNER = 3, /** a slim one beside it, which the floodlights miss */ MAST = 4;
export interface Member { a: [number, number, number]; b: [number, number, number]; w: number; k: number }

/** Half the width of the tower at a height. */
export const half = (t: TowerSet, h: number) => Math.max(t.top ?? 2, t.base * (1 - h / (t.taper ?? t.height - t.antenna))) / 2;

/** The steel, in metres east, up and south of the middle of the foot. */
export function members(t: TowerSet): Member[] {
  const out: Member[] = [], body = t.height - t.antenna, C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], add = (a: number[], b: number[], w: number, k: number) => out.push({ a: a as Member['a'], b: b as Member['b'], w, k });
  const at = (i: number, h: number) => { const r = half(t, h); return [C[i % 4][0] * r, h, C[i % 4][1] * r]; }, mid = (a: number[], b: number[]) => a.map((v, i) => (v + b[i]) / 2);
  const decks = [...(t.platforms ?? []), body].sort((a, b) => a - b), hs = [0];
  for (const d of decks) { const from = hs[hs.length - 1], n = Math.max(1, Math.round((d - from) / Math.min(14, Math.max(4.5, half(t, (d + from) / 2) * 1.6)))); for (let i = 1; i <= n; i++) hs.push(from + ((d - from) * i) / n); }
  for (let j = 1; j < hs.length; j++) {
    const lo = hs[j - 1], hi = hs[j], deck = decks.includes(hi), thin = 0.16 + half(t, hi) * 0.018;
    for (let i = 0; i < 4; i++) {
      const a = at(i, lo), b = at(i + 1, lo), c = at(i, hi), d = at(i + 1, hi); add(a, c, 0.45 + half(t, lo) * 0.045, LEG); add(c, d, deck ? thin * 2.6 : thin * 1.3, FACE);
      if (j === 1) { const m = mid(c, d); add(a, m, thin * 1.6, FACE); add(b, m, thin * 1.6, FACE); } /* open at the foot */ else { add(a, d, thin, FACE); add(b, c, thin, FACE); if (half(t, lo) > 5) add(mid(a, c), mid(b, d), thin * 0.8, FACE); }
      if (deck && half(t, hi) > 2) { add(c, mid(c, at(i + 2, hi)), thin, INNER); const u = hi + 1.3; add([c[0], u, c[2]], [d[0], u, d[2]], 0.1, FACE); }
    }
  }
  const top = decks.filter((d) => half(t, d) > 1.6).pop() ?? body; for (const [x, z] of C) add([x * 1.1, 0, z * 1.1], [x * 1.1, top, z * 1.1], 0.18, INNER); for (let h = 6; h < top; h += 6) for (let i = 0; i < 4; i++) add([C[i][0] * 1.1, h, C[i][1] * 1.1], [C[(i + 1) % 4][0] * 1.1, h, C[(i + 1) % 4][1] * 1.1], 0.12, INNER);
  add([0, body, 0], [0, body + t.antenna * 0.72, 0], 0.7, ANTENNA); add([0, body + t.antenna * 0.72, 0], [0, t.height, 0], 0.32, ANTENNA);
  for (let i = 0; i < 9; i++) { const h = body + t.antenna * (0.08 + i * 0.075), r = 0.95; add([-r, h, 0], [r, h, 0], 0.2, ANTENNA); add([0, h, -r], [0, h, r], 0.2, ANTENNA); }
  for (const [e, n, h] of t.masts ?? []) { for (const [x, z] of C) add([e + x * 0.5, 0, -n + z * 0.5], [e + x * 0.5, h * 0.94, -n + z * 0.5], 0.14, MAST); for (let y = 0; y < h * 0.94; y += 2.4) add([e - 0.5, y, -n - 0.5], [e + 0.5, y + 1.2, -n + 0.5], 0.09, MAST); add([e, h * 0.94, -n], [e, h, -n], 0.12, MAST); }
  return out;
}
/** The warning beacons: one on the tip, and at each lower level one on each of two opposite corners, so that one can be seen from any side. */
export function beacons(t: TowerSet): [number, number, number][] { return [[0, t.height + 0.4, 0], ...(t.beacons?.levels ?? []).flatMap((h, i): [number, number, number][] => { const r = half(t, h) + 0.7, s = i % 2 ? -1 : 1; return [[r, h, r * s], [-r, h, -r * s]]; })]; }
/** How bright a beacon is, 0 to 1, `s` seconds on: quickly up, a moment at full, and down again as a lamp cools. */
export function flash(s: number, perMinute: number): number { const u = (((s * perMinute) / 60) % 1 + 1) % 1, S = (a: number, b: number) => { const v = Math.min(1, Math.max(0, (u - a) / (b - a))); return v * v * (3 - 2 * v); }; return S(0, 0.08) * (1 - S(0.4, 0.58)); }

const rgb = (s: string) => new THREE.Color().setStyle(s, THREE.LinearSRGBColorSpace);
export class Towers {
  group = new THREE.Group(); hover: string | null = null; selected: string | null = null; private built = false; private own: { t: TowerSet; x: number; y: number; z: number; steel: THREE.ShaderMaterial; light: THREE.ShaderMaterial }[] = []; private calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  constructor(private en: Engine, private set: TowerSet[]) { en.scene.add(this.group); }
  private build() {
    this.built = true;
    for (const t of this.set) {
      const x = toX(t.lon), z = toZ(t.lat), y = Math.max(0, this.en.city.height(x, z)), A: number[] = [], B: number[] = [], L: number[] = [], I: number[] = [], M = members(t); let n = 0;
      for (const m of M) { for (const [end, side] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { A.push(...m.a); B.push(...m.b); L.push(end, side, m.w, m.k); } I.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); n += 4; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('to', new THREE.Float32BufferAttribute(B, 3)); g.setAttribute('look', new THREE.Float32BufferAttribute(L, 4)); g.setIndex(I);
      const wash = t.wash, steel = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...U, paint: { value: rgb(t.paint) }, cF: { value: rgb(wash?.face ?? '#000') }, cL: { value: rgb(wash?.leg ?? wash?.face ?? '#000') }, cA: { value: rgb(wash?.antenna ?? wash?.face ?? '#000') }, sel: { value: 0 } },
        vertexShader: COMMON_VERT + `attribute vec3 to; attribute vec4 look; uniform vec2 uRes; uniform float uLamps; varying vec3 vW; varying float vA,vK;
          void main(){ vec4 a=projectionMatrix*modelViewMatrix*vec4(position,1.), b=projectionMatrix*modelViewMatrix*vec4(to,1.); const float N=.5; vec3 e=look.x<.5?position:to;
            if(a.w<N&&b.w<N){ gl_Position=vec4(2.,2.,2.,1.); return; } if(a.w<N) a=mix(a,b,(N-a.w)/(b.w-a.w)); else if(b.w<N) b=mix(b,a,(N-b.w)/(a.w-b.w));
            vec4 p=look.x<.5?a:b; vec2 d=(b.xy/b.w-a.xy/a.w)*uRes; d=length(d)<.001?vec2(0.,1.):normalize(d); float px=look.z*projectionMatrix[1][1]*uRes.y*.5/p.w, w=max(px,1.3);
            vA=max(min(1.,px/1.3),look.w==1.?.9:look.w==2.?.9:look.w==3.?.12:look.w==4.?.3:mix(.42,.3,uLamps)); vK=look.w; vW=(modelMatrix*vec4(e,1.)).xyz; p.xy+=vec2(-d.y,d.x)*look.y*w/uRes*p.w; gl_Position=p; }`,
        fragmentShader: COMMON_FRAG + `uniform vec3 paint,cF,cL,cA; uniform float sel; varying vec3 vW; varying float vA,vK;
          void main(){ vec3 lamp=vK==1.?cL:vK==2.?cA:vK==3.?cF*.55:vK==4.?vec3(0.):cF; vec3 c=(vK==2.?vec3(.42,.36,.36):paint)*(uSunCol*(.16+.3*max(uSunDir.y,0.))*cloudShadow(vW)+uSkyCol*.8); c=fog(c,vW,cameraPosition); c+=lamp*uLamps*.55; c*=1.+sel*.7; gl_FragColor=vec4(c,vA); }` });
      const s = new THREE.Mesh(g, steel); s.position.set(x, y, z); s.frustumCulled = false; s.renderOrder = 45; this.group.add(s);
      // beacons and the steady white lights people work by
      const P: number[] = [], K: number[] = []; if (t.beacons) for (const b of beacons(t)) { P.push(...b); K.push(0); } for (const h of t.lamps ?? []) for (const [i, j] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const r = half(t, h); P.push(i * r, h - 0.5, j * r); K.push(1); }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); lg.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1));
      const light = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, on: { value: 0 } }, vertexShader: 'attribute float kind; uniform vec2 uRes; varying float vK; void main(){ vK=kind; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); float s=projectionMatrix[1][1]*uRes.y*.5/gl_Position.w; gl_PointSize=kind<.5?clamp(26.*s,16.,150.):clamp(5.*s,2.,40.); }', fragmentShader: 'precision highp float; uniform float uLamps,on; varying float vK; void main(){ float d=length(gl_PointCoord*2.-1.); if(d>1.) discard; float core=exp(-d*d*42.), halo=pow(1.-d,2.6); vec3 c=vK<.5?(vec3(1.,.05,.03)*(halo*.9+core*3.)+vec3(1.,.55,.45)*exp(-d*d*150.)*2.)*on:vec3(1.,.86,.62)*(halo*.25+core*.9); gl_FragColor=vec4(c*uLamps,1.); }' });
      const l = new THREE.Points(lg, light); l.position.set(x, y, z); l.frustumCulled = false; l.renderOrder = 48; this.group.add(l); this.own.push({ t, x, y, z, steel, light });
    }
  }
  update() {
    if (!this.built) { if (!this.en.city.heightData) return; this.build(); }
    for (const o of this.own) { o.light.uniforms.on.value = this.calm ? 0.6 : flash(U.uTime.value, o.t.beacons?.perMinute ?? 30); o.steel.uniforms.sel.value = o.t.name === this.selected ? 1 : o.t.name === this.hover ? 0.5 : 0; }
  }
  find(name: string) { return this.own.find((o) => o.t.name === name) ?? null; }
  /** the tower under a point on the screen: its outline from foot to tip, with a little to spare */
  pick(px: number, py: number, w: number, h: number, spare = 6): string | null {
    const v = new THREE.Vector3(), cam = this.en.rig.cam;
    for (const o of this.own) { let was: [number, number, number] | null = null; for (let i = 0; i <= 12; i++) { const y = (o.t.height * i) / 12; v.set(o.x, o.y + y, o.z).project(cam); if (v.z > 1) { was = null; continue; } const now: [number, number, number] = [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h, 0], away = Math.hypot(cam.position.x - o.x, cam.position.y - o.y - y, cam.position.z - o.z); now[2] = (half(o.t, Math.min(y, o.t.height - o.t.antenna)) * cam.projectionMatrix.elements[5] * h * 0.5) / away;
      if (was) { const dx = now[0] - was[0], dy = now[1] - was[1], u = Math.min(1, Math.max(0, ((px - was[0]) * dx + (py - was[1]) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(px - was[0] - dx * u, py - was[1] - dy * u) < was[2] + (now[2] - was[2]) * u + spare) return o.t.name; } was = now; } }
    return null;
  }
}
