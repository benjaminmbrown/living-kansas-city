import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { height as tall, LOCALE, METRIC } from '../../../shared/units.ts';

/**
 * Overhead power lines with their towers and poles, from the file tools/bake/power.py makes out of OpenStreetMap. What stands where is mapped; heights were
 * measured or are usual for the voltage, and shapes are worked out, which the card says. Only what is near the view is built, a square kilometre at a time.
 * Everything is a line that keeps its true width near by and never gets thinner than about a pixel, but fades with distance, so that a whole
 * county of wires does not web the map over. Wood, steel and wire are dull: nothing here shines at night.
 */
export const CROSS = 0, SINGLE = 1, FRAME = 2, TALL = 3, GANTRY = 4;
const WOOD = 0, STEEL = 1, ROD = 2, WIRE = 3;
export interface PowerFile { asOf: string | null; ops: string[]; /** supports, five numbers each: x, z, height in decimetres, form, 1 measured + 2 mapped + 4 drawn as a tower */ s: number[]; /** kV or 0, circuits, operator or -1, 1 for a small line, supports in order */ lines: [number, number, number, number, number[]][] }
type P3 = [number, number, number];
/** a bar or a stretch of wire: its ends, width in metres, what it is made of */
export interface Bar { a: P3; b: P3; w: number; k: number }
export interface Shape { bars: Bar[]; /** where wires hang, by circuit: metres across the line (left first) and above the foot */ hang: [number, number][][]; /** the thin wires on top that lightning strikes */ top: [number, number][]; /** half its width */ half: number }

/** What a support looks like, across the line (x), up (y) and along it (z). */
export function support(form: number, h: number, kv: number): Shape {
  const bars: Bar[] = [], add = (a: P3, b: P3, w: number, k: number) => void bars.push({ a, b, w, k }), rod = kv >= 300 ? 2.8 : kv >= 100 ? 1.5 : 0.9;
  /** a string of insulators down from an arm, and where the wire is */
  const drop = (x: number, y: number): [number, number] => { add([x, y, 0], [x, y - rod, 0], 0.16, ROD); return [x, y - rod]; };
  if (form === FRAME) { // two poles, a beam across them, and the three wires side by side
    const big = kv >= 300, leg = big ? 4 : 2.4, out = big ? 8.3 : 4.9, y = h - (big ? 3 : 1.8), k = big ? STEEL : WOOD, w = big ? 0.5 : 0.36;
    for (const s of [-1, 1]) add([s * leg, 0, 0], [s * leg, h, 0], w, k); add([-out, y, 0], [out, y, 0], 0.3, k); add([-leg, y - 1, 0], [leg, y - 1 - leg * 1.7, 0], 0.16, k); add([leg, y - 1, 0], [-leg, y - 1 - leg * 1.7, 0], 0.16, k);
    return { bars, hang: [[drop(-out, y), drop(0, y), drop(out, y)]], top: [[-leg, h], [leg, h]], half: out };
  }
  if (form === TALL) { // three pairs of arms, one circuit on each side
    const step = Math.min(kv >= 300 ? 6.5 : kv >= 100 ? 4 : 2.6, Math.max(1.2, (h - 8) / 3)), out = kv >= 300 ? 6 : kv >= 100 ? 3.3 : 2, hang: [number, number][][] = [[], []];
    add([0, 0, 0], [0, h * 0.5, 0], 1, STEEL); add([0, h * 0.5, 0], [0, h, 0], 0.6, STEEL);
    for (let i = 0; i < 3; i++) { const y = h - 2.2 - i * step, x = out * (i === 1 ? 1.25 : 1); add([-x, y + 0.5, 0], [0, y, 0], 0.3, STEEL); add([0, y, 0], [x, y + 0.5, 0], 0.3, STEEL); hang[0].push(drop(-x, y + 0.5)); hang[1].push(drop(x, y + 0.5)); }
    return { bars, hang, top: [[0, h]], half: out * 1.25 };
  }
  if (form === SINGLE) { // one pole, its wires left, right, left
    const big = kv >= 100, step = big ? 2.7 : 1.7, out = big ? 2.5 : 1.3, k = big ? STEEL : WOOD, l: [number, number][] = [];
    if (big) { add([0, 0, 0], [0, h * 0.5, 0], 0.75, k); add([0, h * 0.5, 0], [0, h, 0], 0.48, k); } else add([0, 0, 0], [0, h, 0], 0.4, k);
    for (let i = 0; i < 3; i++) { const y = h - 1.6 - i * step, x = i === 1 ? out : -out; if (big) { add([0, y, 0], [x, y + 0.4, 0], 0.2, k); l.push(drop(x, y + 0.4)); } else { add([0, y, 0], [x, y, 0], 0.17, ROD); l.push([x, y]); } }
    return { bars, hang: [[l[0], l[2], l[1]]], top: [[0, h]], half: out }; // from left to right, as on the others, so that no wire crosses another on its way
  }
  if (form === GANTRY) { const y = h - 0.4; for (const s of [-1, 1]) add([s * 5, 0, 0], [s * 5, h, 0], 0.5, STEEL); add([-5, y, 0], [5, y, 0], 0.5, STEEL); return { bars, hang: [[[-3.4, y], [0, y], [3.4, y]]], top: [[-5, h], [5, h]], half: 5 }; }
  add([0, 0, 0], [0, h, 0], 0.32, WOOD); add([-1.15, h - 0.5, 0], [1.15, h - 0.5, 0], 0.13, WOOD); // a wood pole: a crossarm, and lower down the wires that go to the houses
  return { bars, hang: [[[-1.1, h - 0.3], [0.35, h - 0.3], [1.1, h - 0.3]]], top: [[0, h - 2.6]], half: 1.15 };
}
/** Which way a line goes at each of its supports, radians, 0 east, turning south: halfway between the way in and the way out. */
export function headings(l: number[], s: number[]): number[] {
  const to = (i: number, j: number) => { const dx = s[l[j] * 5] - s[l[i] * 5], dz = s[l[j] * 5 + 1] - s[l[i] * 5 + 1], d = Math.hypot(dx, dz) || 1; return [dx / d, dz / d]; };
  return l.map((_, i) => { const a = i ? to(i - 1, i) : to(i, i + 1), b = i < l.length - 1 ? to(i, i + 1) : a, x = a[0] + b[0], z = a[1] + b[1]; return Math.hypot(x, z) < 0.05 ? Math.atan2(b[1], b[0]) : Math.atan2(z, x); });
}
/** How far a wire hangs through between two points, less where the ground rises to meet it: `ground` gives its height part of the way along. */
export function sag(d: number, small: boolean, a: number, b: number, ground: (u: number) => number): number {
  let q = Math.min(small ? 2.5 : 16, d * d * (small ? 1.4e-4 : 8e-5)); const clear = small ? 4.5 : 6.5;
  for (let i = 1; i < 8; i++) { const u = i / 8; q = Math.min(q, (a + (b - a) * u - ground(u) - clear) / (4 * u * (1 - u))); } return Math.max(0.15, q);
}
/** Every wire between the supports `i` and `i + 1` of a line, as pairs of points over the ground: [x, height, z]. */
export function wires(f: PowerFile, line: number, i: number, at: (support: number) => { shape: Shape; turn: number; y: number; slot: (line: number) => number }, head: number[]): [P3, P3, boolean][] {
  const [, circuits, , , l] = f.lines[line], out: [P3, P3, boolean][] = [], from = at(l[i]), to = at(l[i + 1]);
  const spot = (n: number, S: ReturnType<typeof at>, way: number, circuit: number, wire: number, top: boolean): P3 => {
    // a support is built facing one way, and a line may pass it the other way about
    const same = Math.cos(way - S.turn) >= 0 ? 1 : -1, many = S.shape.hang.length, own = circuits > 1 ? circuit : many > 1 ? S.slot(line) : 0, side = many > 1 && circuits > 1 && same < 0 ? 1 - (own % 2) : own % many;
    const row = top ? S.shape.top : S.shape.hang[side % many], flat = many < 2 && same < 0, [x, y] = row[Math.max(0, Math.min(row.length - 1, flat ? row.length - 1 - wire : wire))], c = Math.cos(S.turn), s = Math.sin(S.turn); return [f.s[n * 5] - s * x, S.y + y, f.s[n * 5 + 1] + c * x];
  };
  const put = (c: number, w: number, top: boolean) => out.push([spot(l[i], from, head[i], c, w, top), spot(l[i + 1], to, head[i + 1], c, w, top), top]);
  for (let c = 0; c < Math.min(2, circuits); c++) { if (c && from.shape.hang.length < 2 && to.shape.hang.length < 2) break; for (let w = 0; w < 3; w++) put(c, w, false); }
  for (let w = 0; w < Math.max(from.shape.top.length, to.shape.top.length); w++) put(0, w, true); return out;
}
/** The name of a line, by its voltage. */
export const powerName = (f: PowerFile, line: number) => { const [kv, , , small] = f.lines[line]; return kv ? `${kv.toLocaleString(LOCALE)} kV power line` : small ? 'Local power line' : 'Power line'; };
const FORM = ['A wood pole with a crossarm', 'A single pole with short arms', 'Two poles and a beam', 'A pole with three pairs of arms', 'A steel frame'];
export function powerRows(f: PowerFile, line: number, s: number): [string, string][] {
  const [kv, circuits, op, , l] = f.lines[line], flag = f.s[s * 5 + 4]; let m = 0; for (let i = 1; i < l.length; i++) m += Math.hypot(f.s[l[i] * 5] - f.s[l[i - 1] * 5], f.s[l[i] * 5 + 1] - f.s[l[i - 1] * 5 + 1]);
  const far = METRIC ? m / 1000 : m / 1609.34;
  return [['Voltage', kv ? `${(kv * 1000).toLocaleString(LOCALE)} volts` : 'Not recorded'], ...(op >= 0 ? [['Run by', f.ops[op]] as [string, string]] : []), ...(circuits > 1 ? [['Circuits', String(circuits)] as [string, string]] : []),
    ['This stretch', `${far < 10 ? far.toFixed(1) : Math.round(far)} ${METRIC ? 'km' : 'miles'}, ${l.length} towers or poles`],
    ['Nearest support', `About ${tall(f.s[s * 5 + 2] / 10)}, ${flag & 1 ? 'measured by a laser survey' : 'a guess from its neighbors and the voltage'}`],
    ['Shape', `${FORM[f.s[s * 5 + 3]]}. Assumed from the voltage and height`], ['Where from', flag & 2 ? 'OpenStreetMap' : 'The line is from OpenStreetMap. Where this support stands is assumed']];
}

const CELL = 1000, FAR = 6500;
interface Cell { own: number[]; spans: [number, number][] }
export class Power {
  hover = -1; selected = -1; file: PowerFile | null = null; group = new THREE.Group(); private cells = new Map<string, Cell>(); private made = new Map<string, THREE.Mesh[]>(); private heads: number[][] = []; private turn: Float32Array = new Float32Array(); private lead: Int32Array = new Int32Array(); private slots = new Map<number, number[]>(); private asked = false; private mats: THREE.ShaderMaterial[] | null = null; private shapes = new Map<number, Shape>(); private sel = { value: new THREE.Vector2(-1, -1) };
  constructor(private en: Engine, private on: () => boolean, private url: string) { this.group.visible = false; en.scene.add(this.group); }
  private wait: Promise<PowerFile> | null = null;
  /** The file, whether the towers are being drawn or not. */
  whole(): Promise<PowerFile> { return (this.wait ??= fetch(this.url, { priority: 'low' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))).then((d: PowerFile) => { this.read(d); return d; }).catch((e) => { this.wait = null; throw e; })); }
  private load() { if (this.asked) return; this.asked = true; void this.whole().catch(() => { setTimeout(() => (this.asked = false), 60000); }); }
  private read(f: PowerFile) {
    const n = f.s.length / 5; this.turn = new Float32Array(n); this.lead = new Int32Array(n).fill(-1); let I = NaN, J = NaN, last!: Cell; const cell = (s: number) => { const i = Math.floor(f.s[s * 5] / CELL), j = Math.floor(f.s[s * 5 + 1] / CELL); if (i === I && j === J) return last; /* the next one is mostly in the same square */ I = i; J = j; const k = `${i},${j}`, c = this.cells.get(k); if (c) return (last = c); this.cells.set(k, (last = { own: [], spans: [] })); return last; };
    f.lines.forEach(([, , , , l], i) => { const h = headings(l, f.s); this.heads.push(h); l.forEach((s, j) => { if (this.lead[s] < 0) { this.lead[s] = i; const a = h[j]; this.turn[s] = a > Math.PI / 2 ? a - Math.PI : a <= -Math.PI / 2 ? a + Math.PI : a; cell(s).own.push(s); } const q = this.slots.get(s); if (!q) this.slots.set(s, [i]); else if (!q.includes(i)) q.push(i); if (j < l.length - 1) cell(s).spans.push([i, j]); }); }); this.file = f;
  }
  private at = (s: number) => { let shape = this.shapes.get(s); const f = this.file!; if (!shape) this.shapes.set(s, (shape = support(f.s[s * 5 + 3], f.s[s * 5 + 2] / 10, f.lines[this.lead[s]][0]))); return { shape, turn: this.turn[s], y: Math.max(0, this.en.city.height(f.s[s * 5], f.s[s * 5 + 1])), slot: (l: number) => this.slots.get(s)!.indexOf(l) % 2 }; };
  private materials() {
    // kind of thing and whether the line is a small one, then the line's number: what it belongs to when pointed at
    const vertexShader = COMMON_VERT + `attribute vec3 a,b; attribute vec4 look; uniform vec2 uRes,sel; varying vec3 vW; varying float vA,vK,vS,vO; void main(){ vec4 p=projectionMatrix*viewMatrix*vec4(a,1.), q=projectionMatrix*viewMatrix*vec4(b,1.); const float N=.5; if(p.w<N&&q.w<N){ gl_Position=vec4(2.,2.,2.,1.); return; } if(p.w<N) p=mix(p,q,(N-p.w)/(q.w-p.w)); else if(q.w<N) q=mix(q,p,(N-q.w)/(p.w-q.w));
        vec4 v=position.x<.5?p:q; vec2 d=(q.xy/q.w-p.xy/p.w)*uRes; d=length(d)<.001?vec2(0.,1.):normalize(d); float small=step(3.5,look.y), k=look.y-4.*small, px=look.x*projectionMatrix[1][1]*uRes.y*.5/v.w; vO=abs(look.z-sel.x)<.5?1.:abs(look.z-sel.y)<.5?.6:0.;
        float reach=mix(k>2.5?5200.:6500.,k>2.5?900.:1700.,small), gone=1.-smoothstep(reach*.3,reach,v.w), least=k>2.5?.5:k>1.5?.25:.6; vA=max(min(1.,px/1.15)*step(v.w,reach),least*gone); vA=max(vA,vO*.85); if(vA<.012){ gl_Position=vec4(2.,2.,2.,1.); return; }
        float w=max(px,vO>.1?2.:1.15); vK=k; vS=position.y; vW=mix(a,b,position.x); v.xy+=vec2(-d.y,d.x)*position.y*w/uRes*v.w; gl_Position=v; }`;
    const line = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, uniforms: { ...U, sel: this.sel }, vertexShader,
      fragmentShader: COMMON_FRAG + `varying vec3 vW; varying float vA,vK,vS,vO; void main(){ REFLCLIP vec3 own=vK<.5?vec3(.2,.155,.12)*(.75+.5*noise(vec2(vW.x+vW.z,vW.y*.3)*2.)):vK<1.5?vec3(.36,.375,.38):vK<2.5?vec3(.3,.27,.25):vec3(.13,.135,.14); own*=.6+.4*sqrt(max(0.,1.-vS*vS));
        vec3 c=own*(uSunCol*(.14+.3*max(uSunDir.y,0.))*cloudShadow(vW)+uSkyCol*.7); c=fog(c,vW,cameraPosition); c=mix(c,vec3(.95,.55,.12),vO*.8); gl_FragColor=vec4(c,vA); }` });
    // the focus and shading read how far off each point is: poles once more, unseen, for the distance alone
    const deep = new THREE.ShaderMaterial({ side: THREE.DoubleSide, transparent: true, colorWrite: false, uniforms: line.uniforms, vertexShader: vertexShader.replace('if(vA<.012)', 'if(vA<.45||k>1.5)'), fragmentShader: 'void main(){ gl_FragColor=vec4(0.); }' }); return [line, deep];
  }
  private build(key: string) {
    const f = this.file!, c = this.cells.get(key)!, A: number[] = [], B: number[] = [], L: number[] = [], put = (a: P3, b: P3, w: number, k: number, line: number) => { A.push(...a); B.push(...b); L.push(w, k + 4 * f.lines[line][3], line, 0); };
    for (const s of c.own) { if (f.s[s * 5 + 4] & 4) continue; const { shape, turn, y } = this.at(s), co = Math.cos(turn), si = Math.sin(turn), X = f.s[s * 5], Z = f.s[s * 5 + 1], to = (p: P3): P3 => [X - si * p[0] + co * p[2], y + p[1], Z + co * p[0] + si * p[2]]; for (const b of shape.bars) put(to(b.a), to(b.b), b.w, b.k, this.lead[s]); }
    for (const [i, j] of c.spans) { const small = !!f.lines[i][3]; for (const [a, b, top] of wires(f, i, j, this.at, this.heads[i])) { const d = Math.hypot(b[0] - a[0], b[2] - a[2]), n = Math.min(12, Math.max(4, Math.ceil(d / 28))), q = sag(d, small, a[1], b[1], (u) => this.en.city.height(a[0] + (b[0] - a[0]) * u, a[2] + (b[2] - a[2]) * u)) * (top ? 0.8 : 1), on = (u: number): P3 => [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u - 4 * u * (1 - u) * q, a[2] + (b[2] - a[2]) * u]; for (let m = 0; m < n; m++) put(on(m / n), on((m + 1) / n), top && !small ? 0.025 : 0.045, WIRE, i); } }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 0, 1, 0, 1, -1, 0, 1, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3]); for (const [name, v, size] of [['a', A, 3], ['b', B, 3], ['look', L, 4]] as const) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(v), size)); g.instanceCount = L.length / 4;
    this.mats ??= this.materials(); const [x, z] = key.split(',').map(Number); g.boundingSphere = new THREE.Sphere(new THREE.Vector3((x + 0.5) * CELL, 250, (z + 0.5) * CELL), 1500);
    const ms = this.mats.map((m, i) => { const o = new THREE.Mesh(g, m); o.renderOrder = 44 + i * 5; this.group.add(o); return o; }); this.made.set(key, ms);
  }
  update() {
    const p = this.en.rig.pose, show = this.on() && p.dist < FAR * this.en.city.more; if (show) this.load(); this.group.visible = show; if (!show || !this.file || !this.en.city.heightData) return; this.sel.value.set(this.selected, this.hover);
    const c = this.en.rig.cam.position, R = Math.min(5600, 1600 + p.dist * 1.6); let best = '', near = R;
    for (let i = Math.floor((p.x - R) / CELL); i <= Math.floor((p.x + R) / CELL); i++) for (let j = Math.floor((p.z - R) / CELL); j <= Math.floor((p.z + R) / CELL); j++) { const k = `${i},${j}`; if (this.made.has(k) || !this.cells.has(k)) continue; const d = Math.min(Math.hypot((i + 0.5) * CELL - p.x, (j + 0.5) * CELL - p.z), Math.hypot((i + 0.5) * CELL - c.x, (j + 0.5) * CELL - c.z)); if (d < near) { near = d; best = k; } }
    if (best) this.build(best); // one square a frame, the nearest first
    for (const [k, ms] of this.made) { const [i, j] = k.split(',').map(Number); if (Math.hypot((i + 0.5) * CELL - p.x, (j + 0.5) * CELL - p.z) > R + 2500) { for (const m of ms) this.group.remove(m); ms[0].geometry.dispose(); this.made.delete(k); } }
  }
  /** the line under a point on the screen and the support nearest to it */
  pick(px: number, py: number, w: number, h: number, spare = 5): { line: number; s: number; x: number; z: number; /** how far off, along the view */ away: number } | null {
    const f = this.file, p = this.en.rig.pose; if (!f || !this.group.visible || p.dist > 2200) return null; const v = new THREE.Vector3(), cam = this.en.rig.cam, C = cam.position, scale = cam.projectionMatrix.elements[5] * h * 0.5; let best: ReturnType<Power['pick']> = null, near = Infinity;
    const flat = (x: number, y: number, z: number): P3 | null => { const away = Math.hypot(C.x - x, C.y - y, C.z - z); v.set(x, y, z).project(cam); return v.z > 1 ? null : [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h, away]; };
    const hit = (a: P3 | null, b: P3 | null, half: number, line: number, s: number, reach: number) => { if (!a || !b) return; const dx = b[0] - a[0], dy = b[1] - a[1], u = Math.min(1, Math.max(0, ((px - a[0]) * dx + (py - a[1]) * dy) / (dx * dx + dy * dy || 1))), away = a[2] + (b[2] - a[2]) * u; if (away < reach && away < near && Math.hypot(px - a[0] - dx * u, py - a[1] - dy * u) < (half * scale) / away + spare) { near = away; best = { line, s, x: f.s[s * 5], z: f.s[s * 5 + 1], away }; } };
    for (const k of this.made.keys()) { const [i, j] = k.split(',').map(Number); if (Math.hypot((i + 0.5) * CELL - p.x, (j + 0.5) * CELL - p.z) > 2600 + p.dist) continue; const c = this.cells.get(k)!;
      for (const [line, n] of c.spans) { const [kv, , , small, l] = f.lines[line], reach = small ? 900 : 2600, A = this.at(l[n]), B = this.at(l[n + 1]), a = [f.s[l[n] * 5], A.y, f.s[l[n] * 5 + 1]], b = [f.s[l[n + 1] * 5], B.y, f.s[l[n + 1] * 5 + 1]]; if (Math.min(Math.hypot(a[0] - C.x, a[2] - C.z), Math.hypot(b[0] - C.x, b[2] - C.z)) > reach) continue;
        const ha = A.shape.hang[0][1][1], hb = B.shape.hang[0][1][1], d = Math.hypot(b[0] - a[0], b[2] - a[2]), q = Math.min(small ? 2.5 : 10, d * d * (small ? 1.4e-4 : 8e-5)), wide = kv >= 300 ? 5 : small ? 0.8 : 2.5; let was = flat(a[0], a[1] + ha, a[2]);
        hit(flat(a[0], a[1], a[2]), was, 0.6, line, l[n], reach); for (let m = 1; m <= 4; m++) { const u = m / 4, now = flat(a[0] + (b[0] - a[0]) * u, a[1] + ha + (b[1] + hb - a[1] - ha) * u - 4 * u * (1 - u) * q, a[2] + (b[2] - a[2]) * u); hit(was, now, wide, line, l[u > 0.5 ? n + 1 : n], reach); was = now; } hit(was, flat(b[0], b[1], b[2]), 0.6, line, l[n + 1], reach); } }
    return best;
  }
}
