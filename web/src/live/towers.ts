import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import type { City } from '../../../shared/city.ts';

/**
 * Tall lattice towers a city names (city.json "towers"): square and straight-sided, standing on their own four legs or, if slim, held up by guy wires, with an antenna on top.
 * Buildings come from footprints, and a tower like this has none, so without this the tallest thing in a city can be missing. Every member
 * is a line that keeps its true width near by and never gets thinner than about a pixel, so the tower neither shimmers nor vanishes far off.
 * It is painted steel first: the light on it comes from the sky by day and from lamps on its decks by night, which light what is just above
 * them most, and no bar shines by itself. Then its steady work lights, and the warning beacons, which all flash together.
 */
export type TowerSet = NonNullable<City['towers']>[number];
export const FACE = 0, LEG = 1, ANTENNA = 2, INNER = 3, /** a slim one beside it, which the floodlights miss */ MAST = 4, /** dishes, panels and whips, in their own grey */ GEAR = 5, /** a guy wire */ WIRE = 6;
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
    const lo = hs[j - 1], hi = hs[j], deck = decks.includes(hi), thin = 0.1 + half(t, hi) * 0.009;
    for (let i = 0; i < 4; i++) {
      const a = at(i, lo), b = at(i + 1, lo), c = at(i, hi), d = at(i + 1, hi); add(a, c, 0.28 + half(t, lo) * 0.024, LEG); add(c, d, deck ? thin * 2.2 : thin * 1.3, FACE); if (half(t, hi) > 3) add(mid(c, d), mid(d, at(i + 2, hi)), thin * 0.8, INNER);
      if (j === 1) { const m = mid(c, d); add(a, m, thin * 1.6, FACE); add(b, m, thin * 1.6, FACE); } /* open at the foot */ else { add(a, d, thin, FACE); add(b, c, thin, FACE); if (half(t, lo) > 5) { add(mid(a, c), mid(b, d), thin * 0.8, FACE); add(mid(a, c), mid(a, b), thin * 0.7, FACE); add(mid(b, d), mid(a, b), thin * 0.7, FACE); } }
      if (deck && half(t, hi) > 2) { add(c, mid(c, at(i + 2, hi)), thin, INNER); const u = hi + 1.3; add([c[0], u, c[2]], [d[0], u, d[2]], 0.1, FACE); }
    }
  }
  const top = decks.filter((d) => half(t, d) > 1.6).pop() ?? body; for (const [x, z] of C) add([x * 1.1, 0, z * 1.1], [x * 1.1, top, z * 1.1], 0.18, INNER); for (let h = 6; h < top; h += 6) for (let i = 0; i < 4; i++) add([C[i][0] * 1.1, h, C[i][1] * 1.1], [C[(i + 1) % 4][0] * 1.1, h, C[(i + 1) % 4][1] * 1.1], 0.12, INNER);
  for (const [bearing, r, ups] of t.guys ?? []) for (const h of ups) { const a = (bearing * Math.PI) / 180, e = Math.sin(a), s = -Math.cos(a), q = half(t, h), N = 6, on = (u: number) => [e * (q + (r - q) * u), h * (1 - u) - 4 * u * (1 - u) * h * 0.02, s * (q + (r - q) * u)]; /* they sag a little */ for (let i = 0; i < N; i++) add(on(i / N), on((i + 1) / N), 0.05, WIRE); }
  if (t.crown) { // a frame on top with an antenna at each point of it
    const P = t.crown.map(([e, n]) => [e, body, -n]); t.crown.forEach(([e, n, h], i) => { const c = P[i], d = P[(i + 1) % P.length]; for (const y of [0, 2.4]) { add([0, body + y - 2.4, 0], [c[0], body + y - 2.4, c[2]], 0.3, LEG); add([c[0], body + y - 2.4, c[2]], [d[0], body + y - 2.4, d[2]], 0.24, LEG); } add([0, body - 9, 0], [c[0] * 0.9, body - 2.4, c[2] * 0.9], 0.2, LEG); add([e, body - 2.4, -n], [e, body + (h - body) * 0.8, -n], 0.55, ANTENNA); add([e, body + (h - body) * 0.8, -n], [e, h, -n], 0.28, ANTENNA); });
    return out.concat(extras(t));
  }
  add([0, body, 0], [0, body + t.antenna * 0.72, 0], 0.7, ANTENNA); add([0, body + t.antenna * 0.72, 0], [0, t.height, 0], 0.32, ANTENNA);
  for (let i = 0; i < 9; i++) { const h = body + t.antenna * (0.08 + i * 0.075), r = 0.95; add([-r, h, 0], [r, h, 0], 0.2, ANTENNA); add([0, h, -r], [0, h, r], 0.2, ANTENNA); }
  return out.concat(extras(t));
}
/** What stands beside it or is bolted on. */
function extras(t: TowerSet): Member[] {
  const out: Member[] = [], C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], add = (a: number[], b: number[], w: number, k: number) => out.push({ a: a as Member['a'], b: b as Member['b'], w, k });
  for (const [e, n, h] of t.masts ?? []) { for (const [x, z] of C) add([e + x * 0.5, 0, -n + z * 0.5], [e + x * 0.5, h * 0.94, -n + z * 0.5], 0.14, MAST); for (let y = 0; y < h * 0.94; y += 2.4) add([e - 0.5, y, -n - 0.5], [e + 0.5, y + 1.2, -n + 0.5], 0.09, MAST); add([e, h * 0.94, -n], [e, h, -n], 0.12, MAST); }
  for (const [h, i, long] of t.gear ?? []) { const r = half(t, h) + 0.7, x = C[i % 4][0] * r, z = C[i % 4][1] * r; if (long > 4) add([x, h, z], [x, h + long, z], 0.22, GEAR); else for (const o of [-0.9, 0.9]) add([x + o, h, z - o], [x + o, h + long, z - o], 0.55, GEAR); add([x * 0.94, h + 0.4, z * 0.94], [x, h + 0.4, z], 0.12, GEAR); }
  return out;
}
/** How much of the floodlight reaches a height: most just above a deck that has lamps, less further up, never none. */
export function reach(t: TowerSet, h: number): number { const from = [0, ...(t.platforms ?? [])].filter((d) => d <= h + 0.5).pop() ?? 0; return 0.22 + 0.78 * Math.exp(-(h - from) / 20); }
/** The warning beacons: one at the tip, and at each lower level two on opposite corners, or three around for white strobes, so that one can be seen from any side. */
export function beacons(t: TowerSet): [number, number, number][] { const c = t.crown?.[0]; if (t.beacons?.white) return [[c ? c[0] : 0, t.height - 1, c ? -c[1] : 0], ...t.beacons.levels.flatMap((h) => [0, 1, 2].map((i): [number, number, number] => { const a = (i * 2 * Math.PI) / 3 + 0.5, r = half(t, h) * 1.2 + 0.6; return [Math.sin(a) * r, h, Math.cos(a) * r]; }))]; return [[0, t.height + 0.4, 0], ...(t.beacons?.levels ?? []).flatMap((h, i): [number, number, number][] => { const r = half(t, h) + 0.7, s = i % 2 ? -1 : 1; return [[r, h, r * s], [-r, h, -r * s]]; })]; }
/** How bright a beacon is, 0 to 1, `s` seconds on: quickly up, a moment at full, and down again as a lamp cools. */
export function flash(s: number, perMinute: number): number { const u = (((s * perMinute) / 60) % 1 + 1) % 1, S = (a: number, b: number) => { const v = Math.min(1, Math.max(0, (u - a) / (b - a))); return v * v * (3 - 2 * v); }; return S(0, 0.08) * (1 - S(0.4, 0.58)); }

/** The same for a white strobe, 40 a minute: a wink of about a tenth of a second. */
export function strobe(s: number): number { const u = ((((s * 40) / 60) % 1) + 1) % 1; return u < 0.05 ? 1 : u < 0.13 ? 1 - (u - 0.05) / 0.08 : 0; }
/** Which light a tower's beacons show: white by day and red by night, white always, or red by night alone. */
export const colour = (t: TowerSet, night: boolean): 'white' | 'red' | null => (t.beacons?.white === 'always' || (t.beacons?.white === 'day' && !night) ? 'white' : t.beacons && night ? 'red' : null);

const rgb = (s: string) => new THREE.Color().setStyle(s, THREE.LinearSRGBColorSpace);
export class Towers {
  group = new THREE.Group(); hover: string | null = null; selected: string | null = null; private built = false; private own: { t: TowerSet; x: number; y: number; z: number; steel: THREE.ShaderMaterial; light: THREE.ShaderMaterial }[] = []; private calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  constructor(private en: Engine, private set: TowerSet[]) { en.scene.add(this.group); }
  private build() {
    this.built = true;
    for (const t of this.set) {
      const x = toX(t.lon), z = toZ(t.lat), y = Math.max(0, this.en.city.height(x, z)), A: number[] = [], B: number[] = [], L: number[] = [], F: number[] = [], I: number[] = [], M = members(t); let n = 0;
      for (const m of M) { const catches = 0.45 + 0.9 * (Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1); /* some bars face the lamps and some do not */ for (const [end, side] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { A.push(...m.a); B.push(...m.b); L.push(end, side, m.w, m.k); F.push(reach(t, end ? m.b[1] : m.a[1]) * catches); } I.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); n += 4; }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(A, 3)); g.setAttribute('to', new THREE.Float32BufferAttribute(B, 3)); g.setAttribute('look', new THREE.Float32BufferAttribute(L, 4)); g.setAttribute('lit', new THREE.Float32BufferAttribute(F, 1)); g.setIndex(I);
      const steel = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...U, paint: { value: rgb(t.paint) }, flood: { value: rgb(t.flood ?? '#000') }, sel: { value: 0 }, uSlim: { value: t.guys ? 1 : 0 } },
        vertexShader: COMMON_VERT + `attribute vec3 to; attribute vec4 look; attribute float lit; uniform vec2 uRes; uniform float uSlim; varying vec3 vW; varying float vA,vK,vS,vL,vN;
          void main(){ vec4 a=projectionMatrix*modelViewMatrix*vec4(position,1.), b=projectionMatrix*modelViewMatrix*vec4(to,1.); const float N=.5; vec3 e=look.x<.5?position:to;
            if(a.w<N&&b.w<N){ gl_Position=vec4(2.,2.,2.,1.); return; } if(a.w<N) a=mix(a,b,(N-a.w)/(b.w-a.w)); else if(b.w<N) b=mix(b,a,(N-b.w)/(a.w-b.w));
            vec4 p=look.x<.5?a:b; vec2 d=(b.xy/b.w-a.xy/a.w)*uRes; d=length(d)<.001?vec2(0.,1.):normalize(d); float px=look.z*projectionMatrix[1][1]*uRes.y*.5/p.w, w=max(px,1.15);
            vA=max(min(1.,px/1.15),look.w==1.?.95:look.w==2.?.9:look.w==3.?.1:look.w==0.?.34:look.w==6.?.16:.3); vK=look.w; vS=look.y; vL=lit; vW=(modelMatrix*vec4(e,1.)).xyz;
            vec2 out2=(position.xz+to.xz)*.5, eye=normalize(cameraPosition.xz-modelMatrix[3].xz); vN=look.w==2.||look.w>3.5||uSlim>.5?1.:mix(.42,1.,smoothstep(-.5,.5,dot(out2/max(length(out2),.01),eye))); /* the far side, seen through the near one */
            p.xy+=vec2(-d.y,d.x)*look.y*w/uRes*p.w; gl_Position=p; }`,
        fragmentShader: COMMON_FRAG + `uniform vec3 paint,flood; uniform float sel; varying vec3 vW; varying float vA,vK,vS,vL,vN;
          void main(){ float rust=.78+.44*noise(vW.xz*.7+vW.y*.45); vec3 own=vK==5.?vec3(.46,.47,.48):vK==6.?vec3(.24,.25,.26):vK==2.?vec3(.26,.2,.19):paint*rust; float round_=.5+.5*sqrt(max(0.,1.-vS*vS)); own*=round_*vN;
            vec3 c=own*(uSunCol*(.12+.26*max(uSunDir.y,0.))*(.7+.5*fract(vL*7.))*cloudShadow(vW)+uSkyCol*.7); if(vK!=4.) c+=own*flood*uLamps*vL*mix(1.7,.95,vA); c=fog(c,vW,cameraPosition); c*=1.+sel*.5; gl_FragColor=vec4(c,vA); }` });
      const s = new THREE.Mesh(g, steel); s.position.set(x, y, z); s.frustumCulled = false; s.renderOrder = 45; this.group.add(s);
      // The focus and shading read how far off each point is, and a bar thinner than a pixel is only sometimes there to read. So the same bars once more, a little wider and unseen, for the distance alone.
      const far = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, colorWrite: false, uniforms: steel.uniforms, vertexShader: steel.vertexShader.replace('w=max(px,1.15)', 'w=look.w==6.?0.:max(px,1.15)+1.6'), fragmentShader: 'void main(){ gl_FragColor=vec4(0.); }' });
      const f = new THREE.Mesh(g, far); f.position.copy(s.position); f.frustumCulled = false; f.renderOrder = 49; /* after the lights, so as not to cut into them */ this.group.add(f);
      // beacons and the steady white lights people work by
      const P: number[] = [], K: number[] = []; if (t.beacons) for (const b of beacons(t)) { P.push(...b); K.push(0); } for (const h of t.lamps ?? []) for (const [i, j] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const r = half(t, h); P.push(i * r, h - 0.5, j * r); K.push(1); }
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); lg.setAttribute('kind', new THREE.Float32BufferAttribute(K, 1));
      const light = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, on: { value: 0 }, white: { value: 0 } }, vertexShader: 'attribute float kind; uniform vec2 uRes; uniform float white,uLamps; varying float vK; void main(){ vK=kind; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); float s=projectionMatrix[1][1]*uRes.y*.5/gl_Position.w; gl_PointSize=kind<.5?(white>.5?clamp(mix(16.,24.,uLamps)*s,13.,130.):clamp(26.*s,16.,150.)):clamp(5.*s,2.,40.); }', fragmentShader: 'precision highp float; uniform float uLamps,on,white; varying float vK; void main(){ float d=length(gl_PointCoord*2.-1.); if(d>1.) discard; float core=exp(-d*d*42.), halo=pow(1.-d,2.6); if(vK<.5&&white>.5){ gl_FragColor=vec4(vec3(.93,.97,1.)*(halo*mix(.5,.8,uLamps)+core*mix(4.5,3.,uLamps))*on,1.); return; } vec3 c=vK<.5?(vec3(1.,.05,.03)*(halo*.9+core*3.)+vec3(1.,.55,.45)*exp(-d*d*150.)*2.)*on:vec3(1.,.86,.62)*(halo*.25+core*.9); gl_FragColor=vec4(c*uLamps,1.); }' });
      const l = new THREE.Points(lg, light); l.position.set(x, y, z); l.frustumCulled = false; l.renderOrder = 48; this.group.add(l); this.own.push({ t, x, y, z, steel, light });
    }
  }
  update() {
    if (!this.built) { if (!this.en.city.heightData) return; this.build(); }
    for (const o of this.own) { const c = colour(o.t, U.uLamps.value > 0.5); o.light.uniforms.white.value = c === 'white' ? 1 : 0; o.light.uniforms.on.value = !c ? 0 : this.calm ? 0.4 : c === 'white' ? strobe(U.uTime.value) : flash(U.uTime.value, o.t.beacons!.perMinute); o.steel.uniforms.sel.value = o.t.name === this.selected ? 1 : o.t.name === this.hover ? 0.5 : 0; }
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
