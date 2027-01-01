import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { lean } from '../engine/lean.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import type { City } from '../../../shared/city.ts';

/**
 * Tall lattice towers a city names (city.json "towers", and any number more from a file, "moreTowers"): square and straight-sided, standing on their own four legs or, if slim, held up by guy wires, with an antenna on top.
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
/** What a tower goes by: names need not be its own. */
export const key = (t: TowerSet) => t.id ?? t.name;
/** The paint at a height: one colour, or the bands of equal height that warn pilots by day, the first colour at the foot and at the top. */
export const paintAt = (t: TowerSet, h: number) => (t.bands && Math.floor(Math.min(0.9999, Math.max(0, h / t.height)) * t.bands[0]) % 2 ? t.bands[1] : t.paint);

/** The steel, in metres east, up and south of the middle of the foot. */
export function members(t: TowerSet): Member[] {
  if (t.bare) return []; const out: Member[] = [], body = t.height - t.antenna, C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], add = (a: number[], b: number[], w: number, k: number) => out.push({ a: a as Member['a'], b: b as Member['b'], w, k });
  const at = (i: number, h: number) => { const r = half(t, h); return [C[i % 4][0] * r, h, C[i % 4][1] * r]; }, mid = (a: number[], b: number[]) => a.map((v, i) => (v + b[i]) / 2);
  const decks = [...(t.platforms ?? []), body].sort((a, b) => a - b), hs = [0];
  for (const d of decks) { const from = hs[hs.length - 1], n = Math.max(1, Math.round((d - from) / Math.min(t.bands ? t.height / t.bands[0] / 2 : 14, 14, Math.max(4.5, half(t, (d + from) / 2) * 1.6)))); for (let i = 1; i <= n; i++) hs.push(from + ((d - from) * i) / n); }
  for (let j = 1; j < hs.length; j++) {
    const lo = hs[j - 1], hi = hs[j], deck = decks.includes(hi), thin = 0.1 + half(t, hi) * 0.009;
    for (let i = 0; i < 4; i++) {
      const a = at(i, lo), b = at(i + 1, lo), c = at(i, hi), d = at(i + 1, hi); add(a, c, 0.28 + half(t, lo) * 0.024, LEG); add(c, d, deck ? thin * 2.2 : thin * 1.3, FACE); if (half(t, hi) > 3) add(mid(c, d), mid(d, at(i + 2, hi)), thin * 0.8, INNER);
      if (j === 1) { const m = mid(c, d); add(a, m, thin * 1.6, FACE); add(b, m, thin * 1.6, FACE); } /* open at the foot */ else { add(a, d, thin, FACE); add(b, c, thin, FACE); if (half(t, lo) > 5) { add(mid(a, c), mid(b, d), thin * 0.8, FACE); add(mid(a, c), mid(a, b), thin * 0.7, FACE); add(mid(b, d), mid(a, b), thin * 0.7, FACE); } }
      if (deck && half(t, hi) > 2) { add(c, mid(c, at(i + 2, hi)), thin, INNER); const u = hi + 1.3; add([c[0], u, c[2]], [d[0], u, d[2]], 0.1, FACE); }
    }
  }
  const top = t.base > 5 && !t.arms ? decks.filter((d) => half(t, d) > 1.6).pop() ?? body : 0; if (top) for (const [x, z] of C) add([x * 1.1, 0, z * 1.1], [x * 1.1, top, z * 1.1], 0.18, INNER); for (let h = 6; h < top; h += 6) for (let i = 0; i < 4; i++) add([C[i][0] * 1.1, h, C[i][1] * 1.1], [C[(i + 1) % 4][0] * 1.1, h, C[(i + 1) % 4][1] * 1.1], 0.12, INNER);
  for (const [bearing, r, ups] of t.guys ?? []) for (const h of ups) { const a = (bearing * Math.PI) / 180, e = Math.sin(a), s = -Math.cos(a), q = half(t, h), N = 6, on = (u: number) => [e * (q + (r - q) * u), h * (1 - u) - 4 * u * (1 - u) * h * 0.02, s * (q + (r - q) * u)]; /* they sag a little */ for (let i = 0; i < N; i++) add(on(i / N), on((i + 1) / N), 0.05, WIRE); }
  if (t.crown) { // a frame on top with an antenna at each point of it
    const P = t.crown.map(([e, n]) => [e, body, -n]); t.crown.forEach(([e, n, h], i) => { const c = P[i], d = P[(i + 1) % P.length]; for (const y of [0, 2.4]) { add([0, body + y - 2.4, 0], [c[0], body + y - 2.4, c[2]], 0.3, LEG); add([c[0], body + y - 2.4, c[2]], [d[0], body + y - 2.4, d[2]], 0.24, LEG); } add([0, body - 9, 0], [c[0] * 0.9, body - 2.4, c[2] * 0.9], 0.2, LEG); add([e, body - 2.4, -n], [e, body + (h - body) * 0.8, -n], 0.55, ANTENNA); add([e, body + (h - body) * 0.8, -n], [e, h, -n], 0.28, ANTENNA); });
    return out.concat(extras(t));
  }
  const thick = t.antenna > 15 ? 1 : 0.4; add([0, body, 0], [0, body + t.antenna * 0.72, 0], 0.7 * thick, ANTENNA); add([0, body + t.antenna * 0.72, 0], [0, t.height, 0], 0.32 * thick, ANTENNA);
  if (thick === 1) for (let i = 0; i < 9; i++) { const h = body + t.antenna * (0.08 + i * 0.075), r = 0.95; add([-r, h, 0], [r, h, 0], 0.2, ANTENNA); add([0, h, -r], [0, h, r], 0.2, ANTENNA); }
  return out.concat(extras(t));
}
/** What stands beside it or is bolted on. */
function extras(t: TowerSet): Member[] {
  const out: Member[] = [], C = [[-1, -1], [1, -1], [1, 1], [-1, 1]], add = (a: number[], b: number[], w: number, k: number) => out.push({ a: a as Member['a'], b: b as Member['b'], w, k });
  for (const [h, long] of t.arms ?? []) for (const s of [-1, 1]) { const q = half(t, h); for (const z of [-q, q]) { add([s * q, h, z], [s * long, h, 0], 0.3, LEG); add([s * q, h + 3, z], [s * long, h, 0], 0.22, FACE); } } /* what the cables of a power line hang from */
  for (const [e, n, h] of t.masts ?? []) { for (const [x, z] of C) add([e + x * 0.5, 0, -n + z * 0.5], [e + x * 0.5, h * 0.94, -n + z * 0.5], 0.14, MAST); for (let y = 0; y < h * 0.94; y += 2.4) add([e - 0.5, y, -n - 0.5], [e + 0.5, y + 1.2, -n + 0.5], 0.09, MAST); add([e, h * 0.94, -n], [e, h, -n], 0.12, MAST); }
  for (const [h, i, long] of t.gear ?? []) { const r = half(t, h) + 0.7, x = C[i % 4][0] * r, z = C[i % 4][1] * r; if (long > 4) add([x, h, z], [x, h + long, z], 0.22, GEAR); else for (const o of [-0.9, 0.9]) add([x + o, h, z - o], [x + o, h + long, z - o], 0.55, GEAR); add([x * 0.94, h + 0.4, z * 0.94], [x, h + 0.4, z], 0.12, GEAR); }
  return out;
}
/** How much of the floodlight reaches a height: most just above a deck that has lamps, less further up, never none. */
export function reach(t: TowerSet, h: number): number { const from = [0, ...(t.platforms ?? [])].filter((d) => d <= h + 0.5).pop() ?? 0; return 0.22 + 0.78 * Math.exp(-(h - from) / 20); }
/** The warning beacons: one at the tip, and at each lower level two on opposite corners, or three around for white strobes, so that one can be seen from any side. */
export function beacons(t: TowerSet): [number, number, number][] { if (t.bare) return [...(t.beacons?.levels ?? []), t.height - 1.5].flatMap((h, i) => [0, 1, 2].map((k): [number, number, number] => { const a = ((k + i / 2) * 2 * Math.PI) / 3, r = half(t, h) + 0.6; return [Math.sin(a) * r, h, Math.cos(a) * r]; })); const c = t.crown?.[0]; if (t.beacons?.white) return [[c ? c[0] : 0, t.height - 1, c ? -c[1] : 0], ...t.beacons.levels.flatMap((h) => [0, 1, 2].map((i): [number, number, number] => { const a = (i * 2 * Math.PI) / 3 + 0.5, r = half(t, h) * 1.2 + 0.6; return [Math.sin(a) * r, h, Math.cos(a) * r]; }))]; return [[0, t.height + 0.4, 0], ...(t.beacons?.levels ?? []).flatMap((h, i): [number, number, number][] => { const r = half(t, h) + 0.7, s = i % 2 ? -1 : 1; return [[r, h, r * s], [-r, h, -r * s]]; })]; }
/** How bright a beacon is, 0 to 1, `s` seconds on: quickly up, a moment at full, and down again as a lamp cools. */
export function flash(s: number, perMinute: number): number { const u = (((s * perMinute) / 60) % 1 + 1) % 1, S = (a: number, b: number) => { const v = Math.min(1, Math.max(0, (u - a) / (b - a))); return v * v * (3 - 2 * v); }; return S(0, 0.08) * (1 - S(0.4, 0.58)); }

/** The same for a white strobe, 40 a minute: a wink of about a tenth of a second. */
export function strobe(s: number): number { const u = ((((s * 40) / 60) % 1) + 1) % 1; return u < 0.05 ? 1 : u < 0.13 ? 1 - (u - 0.05) / 0.08 : 0; }
/** Which light a tower's beacons show: white by day and red by night, white always, or red by night alone. */
export const colour = (t: TowerSet, night: boolean): 'white' | 'red' | null => (t.beacons?.white === 'always' || (t.beacons?.white === 'day' && !night) ? 'white' : t.beacons && night ? 'red' : null);

const rgb = (s: string) => new THREE.Color().setStyle(s, THREE.LinearSRGBColorSpace);
/** a point of a tower turned about its middle by so many degrees, clockwise from above */
const turned = (p: number[], deg: number): number[] => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[2] * s, p[1], p[0] * s + p[2] * c]; };
interface Own { t: TowerSet; x: number; y: number; z: number; /** its lights, as a run of points; and how far into the cycle it is, as towers do not flash together */ from: number; to: number; late: number }
export class Towers {
  group = new THREE.Group(); hover: string | null = null; selected: string | null = null; own: Own[] = []; private built = -1; private made: { steel: THREE.ShaderMaterial; glow: THREE.BufferAttribute; kind: Float32Array } | null = null; private calm = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  constructor(private en: Engine, private set: TowerSet[], private on: () => boolean = () => true) { en.scene.add(this.group); }
  /** Some more, from a file. */
  add(more: TowerSet[]) { this.set = [...this.set, ...more]; }
  get list(): readonly TowerSet[] { return this.set; }
  /** Every tower in one shape for the steel and one for the lights, so that a hundred cost no more calls than one. Some bars in a frame: all the thousands of them at once held a phone up for a second. What was there stays until the new ones are ready. */
  private *build(): Generator<void, void, void> {
    const set = this.set, all: Own[] = [], paints = new Map<string, THREE.Color>(), rgbOf = (c: string) => { let v = paints.get(c); if (!v) paints.set(c, (v = rgb(c))); return v; };
    const A: number[] = [], B: number[] = [], L: number[] = [], F: number[] = [], T: number[] = [], M: number[] = [], I: number[] = [], P: number[] = [], K: number[] = []; let n = 0;
    for (const [who, t] of set.entries()) {
      const x = toX(t.lon), z = toZ(t.lat), y = Math.max(0, this.en.city.height(x, z)), flood = rgbOf(t.flood ?? '#000'), turn = t.turn ?? 0, put = (p: number[]) => { const q = turn ? turned(p, turn) : p; return [q[0] + x, q[1] + y, q[2] + z]; };
      let k = 0; for (const m of members(t)) { const catches = 0.45 + 0.9 * (Math.abs(Math.sin(k * 12.9898) * 43758.5453) % 1), /* some bars face the lamps and some do not */ a = put(m.a), b = put(m.b), c = rgbOf(paintAt(t, (m.a[1] + m.b[1]) / 2)); k += 4; for (const [end, side] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { A.push(a[0], a[1], a[2]); B.push(b[0], b[1], b[2]); L.push(end, side, m.w, m.k); const f = reach(t, end ? m.b[1] : m.a[1]) * catches; F.push(flood.r, flood.g, flood.b, f); T.push(c.r, c.g, c.b); M.push(x, z, t.base <= 5 ? 1 : 0, who); } I.push(n, n + 1, n + 2, n + 2, n + 1, n + 3); n += 4; if (!(k & 127)) yield; }
      // beacons, the small red lamps part way up, and the steady white lights people work by
      const from = K.length, lamp = (p: number[], kind: number) => { P.push(...put(p)); K.push(kind); };
      if (t.beacons) { for (const b of beacons(t)) lamp(b, 0); for (const h of t.beacons.side ?? []) for (const s of [-1, 1]) { const q = half(t, h) + 0.3; lamp([s * q, h, s * q], 2); } }
      for (const h of t.lamps ?? []) for (const [i, j] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) { const q = half(t, h); lamp([i * q, h - 0.5, j * q], 1); }
      all.push({ t, x, y, z, from, to: K.length, late: who ? (who * 0.618) % 1 : 0 });
    }
    const clear = () => { this.built = set.length; this.own = all; this.made = null; for (const o of [...this.group.children] as (THREE.Mesh | THREE.Points)[]) { o.geometry.dispose(); (o.material as THREE.Material).dispose(); this.group.remove(o); } }; if (!n) { clear(); return; }
    const g = new THREE.BufferGeometry(), put = (g: THREE.BufferGeometry, name: string, v: number[], size: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(v, size)); yield; for (const [name, v, size] of [['position', A, 3], ['to', B, 3], ['look', L, 4], ['lit', F, 4], ['tint', T, 3], ['mid', M, 4]] as const) { put(g, name, v, size); yield; } g.setIndex(I); yield; lean(g); yield; clear();
    const steel = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...U, sel: { value: new THREE.Vector2(-1, -1) } },
      vertexShader: COMMON_VERT + `attribute vec3 to,tint; attribute vec4 look,lit,mid; uniform vec2 uRes,sel; varying vec3 vW,vP,vF; varying float vA,vK,vS,vL,vN,vO;
        void main(){ vec4 a=projectionMatrix*modelViewMatrix*vec4(position,1.), b=projectionMatrix*modelViewMatrix*vec4(to,1.); const float N=.5; vec3 e=look.x<.5?position:to;
          if(a.w<N&&b.w<N){ gl_Position=vec4(2.,2.,2.,1.); return; } if(a.w<N) a=mix(a,b,(N-a.w)/(b.w-a.w)); else if(b.w<N) b=mix(b,a,(N-b.w)/(a.w-b.w));
          vec4 p=look.x<.5?a:b; vec2 d=(b.xy/b.w-a.xy/a.w)*uRes; d=length(d)<.001?vec2(0.,1.):normalize(d); float px=look.z*projectionMatrix[1][1]*uRes.y*.5/p.w, w=max(px,1.15);
          vA=max(min(1.,px/1.15),look.w==1.?.95:look.w==2.?.9:look.w==3.?.1:look.w==0.?.34:look.w==6.?.16:.3); if(mid.z>.5) vA*=mix(1.,.45,smoothstep(9000.,30000.,p.w)); vK=look.w; vS=look.y; vL=lit.w; vF=lit.rgb; vP=tint; vW=(modelMatrix*vec4(e,1.)).xyz; vO=abs(mid.w-sel.x)<.5?1.:abs(mid.w-sel.y)<.5?.5:0.;
          vec2 out2=(position.xz+to.xz)*.5-mid.xy, eye=normalize(cameraPosition.xz-mid.xy); vN=look.w==2.||look.w>3.5||mid.z>.5?1.:mix(.42,1.,smoothstep(-.5,.5,dot(out2/max(length(out2),.01),eye))); /* the far side, seen through the near one */
          p.xy+=vec2(-d.y,d.x)*look.y*w/uRes*p.w; gl_Position=p; }`,
      fragmentShader: COMMON_FRAG + `varying vec3 vW,vP,vF; varying float vA,vK,vS,vL,vN,vO;
        void main(){ float rust=.78+.44*noise(vW.xz*.7+vW.y*.45); vec3 own=vK==5.?vec3(.46,.47,.48):vK==6.?vec3(.24,.25,.26):vK==2.?vec3(.26,.2,.19):vP*rust; float round_=.5+.5*sqrt(max(0.,1.-vS*vS)); own*=round_*vN;
          vec3 c=own*(uSunCol*(.12+.26*max(uSunDir.y,0.))*(.7+.5*fract(vL*7.))*cloudShadow(vW)+uSkyCol*.7); if(vK!=4.) c+=own*vF*uLamps*vL*mix(1.7,.95,vA); c=fog(c,vW,cameraPosition); c*=1.+vO*.5; gl_FragColor=vec4(c,vA); }` });
    const s = new THREE.Mesh(g, steel); s.frustumCulled = false; s.renderOrder = 45; this.group.add(s);
    // The focus and shading read how far off each point is, and a bar thinner than a pixel is only sometimes there to read. So the same bars once more, a little wider and unseen, for the distance alone.
    const far = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, colorWrite: false, uniforms: steel.uniforms, vertexShader: steel.vertexShader.replace('w=max(px,1.15)', 'w=look.w==6.?0.:max(px,1.15)+1.6'), fragmentShader: 'void main(){ gl_FragColor=vec4(0.); }' });
    const f = new THREE.Mesh(g, far); f.frustumCulled = false; f.renderOrder = 49; /* after the lights, so as not to cut into them */ this.group.add(f);
    // Near by a light has a least size, so that it can be seen from across town; further off that shrinks, and by day it goes, or a whole county of them would sparkle over the map.
    const lg = new THREE.BufferGeometry(); put(lg, 'position', P, 3); put(lg, 'kind', K, 1); const glow = new THREE.Float32BufferAttribute(new Float32Array(K.length * 2), 2); glow.setUsage(THREE.DynamicDrawUsage); lg.setAttribute('glow', glow);
    const light = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: `attribute float kind; attribute vec2 glow; uniform vec2 uRes; uniform float uLamps; varying float vK,vOn,vWhite; void main(){ vK=kind; vWhite=glow.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); float w=gl_Position.w, s=projectionMatrix[1][1]*uRes.y*.5/w, near=clamp(7000./w,.3,1.); vOn=glow.x*mix(near*(1.-smoothstep(9000.,16000.,w)),sqrt(near),uLamps);
        gl_PointSize=kind==1.?clamp(5.*s,2.,40.):kind==2.?clamp(9.*s,7.*near,50.):vWhite>.5?clamp(mix(16.,24.,uLamps)*s,13.*near,130.):clamp(26.*s,16.*near,150.); if(kind!=1.&&vOn<.004) gl_Position=vec4(2.,2.,2.,1.); }`,
      fragmentShader: 'precision highp float; uniform float uLamps; varying float vK,vOn,vWhite; void main(){ float d=length(gl_PointCoord*2.-1.); if(d>1.) discard; float core=exp(-d*d*42.), halo=pow(1.-d,2.6); if(vK!=1.&&vWhite>.5){ gl_FragColor=vec4(vec3(.93,.97,1.)*(halo*mix(.5,.8,uLamps)+core*mix(4.5,3.,uLamps))*vOn,1.); return; } vec3 c=vK!=1.?(vec3(1.,.05,.03)*(halo*.9+core*3.)+vec3(1.,.55,.45)*exp(-d*d*150.)*2.)*vOn*(vK==2.?.6:1.):vec3(1.,.86,.62)*(halo*.25+core*.9); gl_FragColor=vec4(c*uLamps,1.); }' });
    const l = new THREE.Points(lg, light); l.frustumCulled = false; l.renderOrder = 48; this.group.add(l); this.made = { steel, glow, kind: new Float32Array(K) };
  }
  private work: Generator<void, void, void> | null = null;
  update() {
    if (this.built !== this.set.length && this.en.city.heightData && (this.work || this.en.turn())) { this.work ??= this.build(); const until = performance.now() + Math.max(2, Math.min(250, this.en.frameMs) * 0.12); do if (this.work.next().done) { this.work = null; break; } while (performance.now() < until); }
    this.group.visible = this.on(); const m = this.made; if (!m || !this.group.visible) return; const night = U.uLamps.value > 0.5, g = m.glow.array as Float32Array, s = U.uTime.value as number, who = (id: string | null) => (id === null ? -1 : this.own.findIndex((o) => key(o.t) === id));
    for (const o of this.own) { const c = colour(o.t, night), on = !c ? 0 : this.calm ? 0.4 : c === 'white' ? strobe(s + o.late * 1.5) : flash(s + o.late * 2, o.t.beacons!.perMinute); for (let i = o.from; i < o.to; i++) { g[i * 2] = m.kind[i] === 2 && c !== 'red' ? 0 : on; g[i * 2 + 1] = c === 'white' ? 1 : 0; } }
    m.glow.needsUpdate = true; (m.steel.uniforms.sel.value as THREE.Vector2).set(who(this.selected), who(this.hover));
  }
  find(id: string) { return this.own.find((o) => key(o.t) === id) ?? null; }
  /** the tower under a point on the screen: its outline from foot to tip, with a little to spare */
  pick(px: number, py: number, w: number, h: number, spare = 6): string | null {
    if (!this.group.visible) return null; const v = new THREE.Vector3(), cam = this.en.rig.cam;
    for (const o of this.own) { if (o.t.bare || (o.t.height * cam.projectionMatrix.elements[5] * h * 0.5) / Math.hypot(cam.position.x - o.x, cam.position.y - o.y, cam.position.z - o.z) < 24) continue; /* too small to mean */ let was: [number, number, number] | null = null; for (let i = 0; i <= 12; i++) { const y = (o.t.height * i) / 12; v.set(o.x, o.y + y, o.z).project(cam); if (v.z > 1) { was = null; continue; } const now: [number, number, number] = [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h, 0], away = Math.hypot(cam.position.x - o.x, cam.position.y - o.y - y, cam.position.z - o.z); now[2] = (half(o.t, Math.min(y, o.t.height - o.t.antenna)) * cam.projectionMatrix.elements[5] * h * 0.5) / away;
      if (was) { const dx = now[0] - was[0], dy = now[1] - was[1], u = Math.min(1, Math.max(0, ((px - was[0]) * dx + (py - was[1]) * dy) / (dx * dx + dy * dy || 1))); if (Math.hypot(px - was[0] - dx * u, py - was[1] - dy * u) < was[2] + (now[2] - was[2]) * u + spare) return key(o.t); } was = now; } }
    return null;
  }
}
