import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';

/**
 * Traffic signals, stop, yield and speed limit signs, from the file tools/bake/signs.py makes. Each says whether it is mapped or only expected where it stands.
 * Only those near the view are built. The metal and the signs are dull and take the light there is; of a signal, only the lamp that is on shines. Signs grow a
 * little with distance, like the other small things on the map, and a signal's lamp never gets smaller than a few pixels. When a signal is green is made up:
 * every place keeps its own time, and its two streets are never green together.
 */
export const SIGNAL = 0, STOP = 1, YIELD = 2, LIMIT = 3, /** not in the file: a railroad crossing, where one waits while a train is there (live/crossbucks.ts) */ RAIL = 4;
export interface Sign { x: number; z: number; /** the way its drivers are going, radians, 0 north, clockwise */ head: number; kind: number; /** not mapped, only expected here */ guess: boolean; value: number; /** of a railroad crossing: is it closed? */ shut?: () => boolean }
export interface SignFile { day: string; n: number; at(i: number): Sign }
export function readSigns(b: ArrayBuffer): SignFile {
  const v = new DataView(b); if (v.getUint32(0, false) !== 0x4c425331) throw new Error('not a file of signs'); const d = String(v.getUint32(4, true)), n = v.getUint32(8, true); if (b.byteLength !== 12 + n * 8) throw new Error('a file of signs cut short');
  return { day: `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6)}`, n, at(i) { const lo = v.getUint32(12 + i * 8, true), hi = v.getUint32(16 + i * 8, true); return { x: ((lo & 0x7ffff) - 262144) / 4, z: (((lo >>> 19) | ((hi & 63) << 13)) - 262144) / 4, head: (((hi >>> 6) & 255) / 256) * Math.PI * 2, kind: (hi >>> 14) & 7, guess: !!((hi >>> 17) & 1), value: (hi >>> 18) & 255 }; } };
}
/** What a signal's value says: which of the two streets it is for, its place's own number, and how many heads hang over the lanes. */
export const signalOf = (value: number) => ({ across: value & 1, own: (value >> 1) & 31, heads: ((value >> 6) & 3) + 1 });
/** 0 red, 1 yellow, 2 green, at a time in seconds. The cycle is 60, 75 or 90 seconds, which all fit into the hour the engine's clock starts over after. */
export function lampOn(value: number, time: number): 0 | 1 | 2 {
  const { across, own } = signalOf(value), all = 60 + 15 * (own % 3), t = (time + own * 7.3) % all, half = Math.floor(all * 0.55);
  if (across) return t < half ? 0 : t < all - 6 ? 2 : t < all - 2 ? 1 : 0; return t < half - 6 ? 2 : t < half - 2 ? 1 : 0;
}
/** The signal that the drivers on the street between two curbs go by: the nearest one that faces along it. */
export function lightOver(a: [number, number], b: [number, number], signs: Iterable<Sign>): Sign | null {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2; let best: Sign | null = null, near = 20 + L / 2;
  for (const s of signs) { if (s.kind !== SIGNAL || Math.abs((Math.sin(s.head) * (b[0] - a[0]) - Math.cos(s.head) * (b[1] - a[1])) / L) > 0.5) continue; const d = Math.hypot(s.x - x, s.z - z); if (d < near) { near = d; best = s; } } return best;
}
/** May one walk over in front of those drivers? While their lamp is red, and stays so until one is over, or for 15 seconds, which is as much as every signal has to spare. */
export const walkOn = (value: number, time: number, metres: number) => [0, 0.5, 1].every((k) => lampOn(value, time + k * Math.min(15, metres / 1.4)) === 0);
const LAMP = `float lampOn(float v,float time){ float across=mod(v,2.), own=mod(floor(v/2.),32.), all=60.+15.*mod(own,3.), t=mod(time+own*7.3,all), h=floor(all*.55);
  if(across>.5) return t<h?0.:t<all-6.?2.:t<all-2.?1.:0.; return t<h-6.?2.:t<h-2.?1.:0.; }
vec3 lampCol(float s){ return s<.5?vec3(1.,.07,.03):s<1.5?vec3(1.,.58,.05):vec3(.08,1.,.52); }`;
/** Draw this many. three.js remembers how many the first buffers held and never draws more, so it has to forget that when they are replaced. */
export function resize(g: THREE.InstancedBufferGeometry, n: number) { g.instanceCount = n; delete (g as { _maxInstanceCount?: number })._maxInstanceCount; }
/** How many times its real size a sign is drawn, by how far off the view is: true to scale on the street, and never more than twice, or it stands as tall as the houses. */
export const growth = (dist: number) => Math.min(2, Math.max(1, dist / 250));
/** How far from the pole a head hangs, first the one nearest to it. */
export const armAt = (k: number) => 3.9 + 3.3 * k;

const COLS = 5, ROWS = 4, cell = (s: Sign) => (s.kind === STOP ? 0 : s.kind === YIELD ? 1 : Math.min(19, 1 + Math.round(s.value / 5)));
function atlas(): THREE.Texture {
  const N = 128, c = document.createElement('canvas'); c.width = COLS * N; c.height = ROWS * N; const g = c.getContext('2d')!; g.textAlign = 'center'; g.textBaseline = 'middle';
  const poly = (x: number, y: number, r: number, n: number, turn: number) => { g.beginPath(); for (let k = 0; k < n; k++) g.lineTo(x + r * Math.cos(turn + (k * 2 * Math.PI) / n), y + r * Math.sin(turn + (k * 2 * Math.PI) / n)); g.closePath(); g.fill(); };
  for (let k = 0; k < COLS * ROWS; k++) {
    const x = (k % COLS) * N + N / 2, y = Math.floor(k / COLS) * N + N / 2;
    if (k === 0) { g.fillStyle = '#e4e2dc'; poly(x, y, 62, 8, Math.PI / 8); g.fillStyle = '#94202a'; poly(x, y, 57, 8, Math.PI / 8); g.fillStyle = '#e4e2dc'; g.font = '700 40px Arial, sans-serif'; g.fillText('STOP', x, y + 2, 98); }
    else if (k === 1) { g.fillStyle = '#94202a'; poly(x, y - 14, 66, 3, Math.PI / 2); g.fillStyle = '#e4e2dc'; poly(x, y - 14, 38, 3, Math.PI / 2); g.fillStyle = '#94202a'; g.font = '700 15px Arial, sans-serif'; g.fillText('YIELD', x, y - 20); }
    else { g.fillStyle = '#26282a'; g.fillRect(x - 50, y - 62, 100, 124); g.fillStyle = '#e4e2dc'; g.fillRect(x - 47, y - 59, 94, 118); g.fillStyle = '#26282a'; g.font = '700 23px Arial, sans-serif'; g.fillText('SPEED', x, y - 42, 84); g.fillText('LIMIT', x, y - 19, 84); g.font = '700 62px Arial, sans-serif'; g.fillText(String((k - 1) * 5), x, y + 28, 84); }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** boxes as [middle, half size], each with a number for its part */
function boxes(l: [number[], number[], number][]): THREE.InstancedBufferGeometry {
  const P: number[] = [], N: number[] = [], W: number[] = [], I: number[] = [];
  for (const [m, h, part] of l) for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, c = (a + 2) % 3, from = P.length / 3; for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0], n = [0, 0, 0]; n[a] = s; p[a] = m[a] + s * h[a]; p[b] = m[b] + u * h[b]; p[c] = m[c] + v * h[c]; P.push(...p); N.push(...n); W.push(part); } I.push(from, from + 1, from + 2, from, from + 2, from + 3); }
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(W, 1)); g.setIndex(I); g.instanceCount = 0; return g;
}
const TURN = 'float s=sin(face.x), c=cos(face.x);'; // x to the drivers' right, z back towards them
const GRID = 250;

export class Signs {
  hover = -1; selected = -1; file: SignFile | null = null; private all: Sign[] = []; private cells = new Map<number, number[]>(); private meshes: { plates: THREE.Mesh; masts: THREE.Mesh; lamps: THREE.Points } | null = null; private built = ''; near: number[] = [];
  private big = { value: 1 }; private pick2 = { value: new THREE.Vector2(-1, -1) }; private fade = { value: 1 };
  constructor(private en: Engine, private on: () => boolean, private url: string) {}
  private asked = false;
  private load() {
    if (this.asked) return; this.asked = true; // the first time someone is close enough to see any
    void fetch(this.url, { priority: 'low' }).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(String(r.status))))).then(async (b) => { const f = readSigns(b), all: Sign[] = [], cells = new Map<number, number[]>(); let since = performance.now(); for (let i = 0; i < f.n; i++) { if (!(i & 127) && performance.now() - since > 3) { /* all of a city's at once held up the picture for 33 ms */ await new Promise((r) => setTimeout(r, 8)); since = performance.now(); } const s = f.at(i), k = this.key(s.x, s.z), l = cells.get(k); all.push(s); if (l) l.push(i); else cells.set(k, [i]); } this.all = all; this.cells = cells; this.file = f; }).catch(() => { setTimeout(() => (this.asked = false), 60000); });
  }
  private key = (x: number, z: number) => Math.floor(x / GRID) * 4096 + Math.floor(z / GRID);
  sign(i: number) { return this.all[i] ?? null; }
  /** Those round a spot, or null as long as the file is not there. */
  around(x: number, z: number, r: number): Sign[] | null { if (!this.file) return null; const out: Sign[] = []; for (let i = Math.floor((x - r) / GRID); i <= Math.floor((x + r) / GRID); i++) for (let j = Math.floor((z - r) / GRID); j <= Math.floor((z + r) / GRID); j++) for (const k of this.cells.get(i * 4096 + j) ?? []) { const s = this.all[k]; if (Math.hypot(s.x - x, s.z - z) < r) out.push(s); } return out; }
  private make() {
    const uniforms = { ...U, uBig: this.big, uSel: this.pick2 }, box = boxes([[[0, 0.5, 0], [0.5, 0.5, 0.5], 0], [[0, 0, 0], [0.5, 0.5, 0], 1]]);
    const plate = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...uniforms, uMap: { value: atlas() } },
      vertexShader: COMMON_VERT + `attribute vec3 at; attribute vec4 face; attribute float part; uniform float uBig; uniform vec2 uSel; varying vec3 vW,vN; varying vec2 vU; varying float vP,vO; void main(){ ${TURN} vP=part; vec3 p=position; float size=(face.y<1.5?.9:.95)*uBig, foot=2.1+size*.5;
        if(part<.5) p=vec3(p.x*.07*uBig,p.y*foot,p.z*.07*uBig-.05*uBig); else p=vec3(p.x*size,p.y*size+foot,p.z); vU=vec2((mod(face.y,${COLS}.)+position.x+.5)/${COLS}.,1.-(floor(face.y/${COLS}.)+.5-position.y)/${ROWS}.);
        vec3 q=at+vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c); vN=vec3(-s,0.,c); if(part<.5) vN=vec3(normal.x*c-normal.z*s,normal.y,normal.x*s+normal.z*c); vO=abs(face.z-uSel.x)<.5?1.:abs(face.z-uSel.y)<.5?.5:0.; vW=q; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: COMMON_FRAG + `uniform sampler2D uMap; varying vec3 vW,vN; varying vec2 vU; varying float vP,vO; void main(){ REFLCLIP vec3 a=vec3(.34,.35,.35), n=normalize(vN); if(vP>.5){ vec4 t=texture2D(uMap,vU); if(t.a<.5) discard; if(gl_FrontFacing==(dot(cross(dFdx(vW),dFdy(vW)),n)>0.)&&dot(cameraPosition-vW,n)>0.||dot(cameraPosition-vW,n)>0.) a=t.rgb; else { a=vec3(.42,.43,.44); n=-n; } }
        vec3 c=lit(a,n,vW,1.); c=mix(c,c*1.4+vec3(.06,.05,.03),vO); gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }` });
    const plates = new THREE.Mesh(box, plate);
    // the pole, the arm over the lanes, up to four heads on it and one on the pole; a head is a dark box with a wider plate behind it
    const H = 6.9, parts: [number[], number[], number][] = [[[0, H / 2, 0], [0.13, H / 2, 0.13], 0], [[-0.5, 6.15, 0], [0.5, 0.075, 0.075], 1]]; for (let k = 0; k < 5; k++) parts.push([[0, 0, 0.2], [0.2, 0.56, 0.12], 2 + k], [[0, 0, 0.07], [0.33, 0.7, 0.015], 10 + k]);
    const mast = new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide,
      vertexShader: COMMON_VERT + `attribute vec3 at; attribute vec4 face; attribute float part; uniform float uBig; uniform vec2 uSel; varying vec3 vW,vN,vL; varying float vP,vV,vO; void main(){ ${TURN} float heads=floor(face.y/64.)+1., k=part>9.5?part-10.:part-2.; vec3 p=position; vP=part; vV=face.y; vL=p;
        if(part>.5&&part<1.5) p.x*=${armAt(0).toFixed(2)}+3.3*(heads-1.)+.6; else if(part>1.5){ if(k>3.5) p=p*min(uBig,2.6)+vec3(0.,3.3,.1); else if(k<heads) p=p*min(uBig,2.4)+vec3(-${armAt(0).toFixed(2)}-3.3*k,5.95,.05); else p=vec3(0.); }
        vec3 q=at+vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c); vN=vec3(normal.x*c-normal.z*s,normal.y,normal.x*s+normal.z*c); vO=abs(face.z-uSel.x)<.5?1.:abs(face.z-uSel.y)<.5?.5:0.; vW=q; gl_Position=projectionMatrix*viewMatrix*vec4(q,1.); }`,
      fragmentShader: COMMON_FRAG + LAMP + `varying vec3 vW,vN,vL; varying float vP,vV,vO; void main(){ REFLCLIP vec3 n=normalize(vN), a=vP<1.5?vec3(.36,.37,.37)*(.94+.12*noise(vW.xy*.7)):vec3(.035,.037,.04), e=vec3(0.);
        if(vP>1.5&&vP<9.5&&vL.z>.31){ for(int j=0;j<3;j++){ float r=length(vL.xy-vec2(0.,.35-.35*float(j))), in1=1.-smoothstep(.135,.155,r); vec3 col=lampCol(float(j)); float on=abs(lampOn(vV,uTime)-float(j))<.5?1.:0.; a=mix(a,col*.05+.02,in1); e+=col*in1*on*(1.6+1.6*uLamps); } }
        vec3 c=lit(a,n,vW,1.); c=mix(c,c*1.4+vec3(.06,.05,.03),vO)+e; gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }` });
    const masts = new THREE.Mesh(boxes(parts), mast);
    // from further off, the lamp that is on, seen from the side it faces
    const lamp = new THREE.ShaderMaterial({ uniforms: { ...U, uFade: this.fade }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: COMMON_VERT + LAMP + `attribute vec4 face; uniform float uPx,uLamps,uFade; varying vec3 vC; void main(){ ${TURN} float on=lampOn(face.y,uTime); vec3 q=position+vec3(-s*.4,(1.-on)*-.35+.35*0.,c*.4); vec4 v=viewMatrix*vec4(q,1.); gl_Position=projectionMatrix*v; float front=dot(normalize(cameraPosition-q),vec3(-s,0.,c)); vC=lampCol(on)*smoothstep(-.02,.12,front)*uFade*mix(.55,1.,uLamps); float near=projectionMatrix[1][1]*900./-v.z*mix(.35,.55,uLamps); vC*=1.-smoothstep(7.,16.,near); gl_PointSize=max(mix(6.,9.,uLamps),near); }`,
      fragmentShader: `precision highp float; varying vec3 vC; void main(){ float d=length(gl_PointCoord-.5)*2.; if(d>1.) discard; gl_FragColor=vec4(vC*(exp(-d*d*5.)-.0067)*1.5,1.); }` });
    const lamps = new THREE.Points(new THREE.BufferGeometry(), lamp); lamps.renderOrder = 9; plates.renderOrder = masts.renderOrder = 8;
    for (const o of [plates, masts, lamps]) { o.frustumCulled = false; this.en.scene.add(o); } this.meshes = { plates, masts, lamps };
  }
  private fill(x: number, z: number, far: number, small: number) {
    const m = this.meshes!, put = (g: THREE.BufferGeometry, A: number[], F: number[], inst: boolean, name: string) => { const K = inst ? THREE.InstancedBufferAttribute : THREE.BufferAttribute; g.setAttribute(name, new K(new Float32Array(A), 3)); g.setAttribute('face', new K(new Float32Array(F), 4)); if (inst) resize(g as THREE.InstancedBufferGeometry, F.length / 4); else g.setDrawRange(0, F.length / 4); };
    const PA: number[] = [], PF: number[] = [], MA: number[] = [], MF: number[] = [], LA: number[] = [], LF: number[] = []; this.near = [];
    for (let i = Math.floor((x - far) / GRID); i <= Math.floor((x + far) / GRID); i++) for (let j = Math.floor((z - far) / GRID); j <= Math.floor((z + far) / GRID); j++) for (const k of this.cells.get(i * 4096 + j) ?? []) {
      const s = this.all[k], away = Math.hypot(s.x - x, s.z - z); if (away > far || (s.kind !== SIGNAL && away > small)) continue; const y = Math.max(0, this.en.city.height(s.x, s.z)); if (away < small) this.near.push(k);
      if (s.kind !== SIGNAL) { PA.push(s.x, y - 0.1, s.z); PF.push(s.head, cell(s), k, 0); continue; }
      if (away < Math.max(small, 900)) { MA.push(s.x, y - 0.1, s.z); MF.push(s.head, s.value, k, 0); } LA.push(s.x - Math.cos(s.head) * armAt(0), y + 5.95, s.z - Math.sin(s.head) * armAt(0)); LF.push(s.head, s.value, k, 0);
    }
    put(m.plates.geometry, PA, PF, true, 'at'); put(m.masts.geometry, MA, MF, true, 'at'); put(m.lamps.geometry, LA, LF, false, 'position');
  }
  update() {
    const p = this.en.rig.pose, show = this.on() && p.dist < 3200 * this.en.city.more; if (show) this.load(); if (!show || !this.file || !this.en.city.heightData) { if (this.meshes) for (const o of Object.values(this.meshes)) o.visible = false; this.near = []; this.built = ''; return; }
    if (!this.meshes) this.make(); const m = this.meshes!, more = this.en.city.more, far = Math.min(3600 * more, 500 + p.dist * 1.5), small = p.dist > 1300 * more ? 0 : Math.min(1300 * more, 350 + p.dist * 1.2), step = Math.max(40, p.dist * 0.12), at = [Math.round(p.x / step), Math.round(p.z / step), Math.round(Math.log(p.dist) * 6), Math.round(this.en.city.height(p.x, p.z))].join();
    if (at !== this.built) { this.built = at; this.fill(p.x, p.z, far, small); }
    this.big.value = growth(p.dist); this.fade.value = 1 - Math.min(1, Math.max(0, (p.dist - 2200 * more) / (1000 * more))); this.pick2.value.set(this.selected, this.hover); m.plates.visible = m.masts.visible = p.dist < 1300 * more; m.lamps.visible = true;
  }
  /** the sign under a point on the screen, or -1 */
  pick(px: number, py: number, w: number, h: number, spare = 5): number {
    if (!this.meshes?.plates.visible || this.en.rig.pose.dist > 700) return -1; const v = new THREE.Vector3(), cam = this.en.rig.cam, f = cam.projectionMatrix.elements[5] * h * 0.5; let best = -1, near = Infinity;
    for (const k of this.near) { const s = this.all[k], y = Math.max(0, this.en.city.height(s.x, s.z)), l: number[][] = s.kind === SIGNAL ? [[0, 3.3], [0, 5.5], ...Array.from({ length: signalOf(s.value).heads }, (_, i) => [armAt(i), 5.95])] : [[0, 2.1 + 0.45 * this.big.value], [0, 1.2]];
      for (const [out, up] of l) { v.set(s.x - Math.cos(s.head) * out, y + up, s.z - Math.sin(s.head) * out); const away = v.distanceTo(cam.position); if (away > near) continue; v.project(cam); if (v.z > 1) continue; if (Math.hypot(px - ((v.x + 1) / 2) * w, py - ((1 - v.y) / 2) * h) < (0.5 * (s.kind === SIGNAL ? Math.min(2.4, this.big.value) * 1.4 : this.big.value) * f) / away + spare) { best = k; near = away; break; } } }
    return best;
  }
}
/** The name on a sign's card. */
export const signName = (s: Sign) => (s.kind === SIGNAL ? 'Traffic signal' : s.kind === STOP ? 'Stop sign' : s.kind === YIELD ? 'Yield sign' : `Speed limit ${s.value}`);
export function signRows(s: Sign): [string, string][] {
  const way = ['Northbound', 'Northeast-bound', 'Eastbound', 'Southeast-bound', 'Southbound', 'Southwest-bound', 'Westbound', 'Northwest-bound'][Math.round(s.head / (Math.PI / 4)) % 8];
  return [['For', `${way} drivers`], ['Where from', s.kind === LIMIT && s.guess ? 'The limit is mapped in OpenStreetMap. Where its sign stands is assumed' : s.guess ? 'Assumed from the streets that meet here. Not mapped' : 'OpenStreetMap'], ...(s.kind === SIGNAL ? [['Timing', 'Simulated'] as [string, string], ['Pole', 'Its place and shape are assumed'] as [string, string]] : [])];
}
