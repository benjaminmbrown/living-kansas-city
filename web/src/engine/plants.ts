/**
 * Corn and soybeans as real plants around the camera: stalk, arching leaves, tassel and ear, or a low bush. They stand on the rows that crops.ts draws as
 * layers further off, in blocks of ground that are made once and kept. Inside `uStandR` of the eye the plants are drawn, outside it the layers.
 */
import * as THREE from 'three';
import { CITY } from '../../../shared/city.ts';
import { CALENDAR, cropLook, cropUniforms, GREENS, standing, ROW } from './crops.ts';
import { fieldIn, fieldsNear, type Fields } from './crops-cut.ts';
import { COMMON_FRAG, COMMON_VERT, U } from './env.ts';

const /** what a corner belongs to */ STALK = 0, LEAF = 1, TASSEL = 2, EAR = 3, /** the tuft of threads at the end of an ear */ SILK = 4;
/** A plant one unit tall. `pos` is a place with its height from 0 to 1 and its reach in units of a grown plant's height; `part` is what it is, how far across it (-1 to 1) and how far along (0 to 1); `foot` is the height it grows from. */
function shape() {
  const pos: number[] = [], part: number[] = [], foot: number[] = [], idx: number[] = [], add = (x: number, y: number, z: number, p: number, a: number, t: number, f: number) => { pos.push(x, y, z); part.push(p, a, t); foot.push(f); return pos.length / 3 - 1; };
  return {
    pos, part, foot, idx, add,
    tube(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, r: (t: number) => number, sides: number, rings: number, p: number) { let last: number[] = []; for (let k = 0; k <= rings; k++) { const t = k / rings, now = Array.from({ length: sides }, (_, s) => { const a = (s / sides) * Math.PI * 2; return add(x0 + (x1 - x0) * t + Math.cos(a) * r(t), y0 + (y1 - y0) * t, z0 + (z1 - z0) * t + Math.sin(a) * r(t), p, Math.cos(a), t, y0); }); if (k) for (let s = 0; s < sides; s++) { const n = (s + 1) % sides; idx.push(last[s], now[s], last[n], last[n], now[s], now[n]); } last = now; } },
    /** a blade that rises, arches over and hangs, folded along its middle when `fold` */
    blade(y: number, turn: number, long: number, wide: number, rise: number, fall: number, segs: number, fold: boolean, p = LEAF) { const c = Math.cos(turn), s = Math.sin(turn); let last: number[] = []; for (let k = 0; k <= segs; k++) { const t = k / segs, out = long * t * (1 - 0.18 * t), up = y + long * (rise * t - fall * t * t), w = wide * Math.pow(Math.sin(Math.PI * Math.min(1, 0.16 + 0.84 * t)), 0.7), now = (fold ? [-1, 0, 1] : [-1, 1]).map((o) => add(out * c - o * w * s, up + (fold && o ? w * 0.45 : 0), out * s + o * w * c, p, o, t, y)); if (k) for (let j = 0; j + 1 < now.length; j++) idx.push(last[j], now[j], last[j + 1], last[j + 1], now[j], now[j + 1]); last = now; } },
    done() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('part', new THREE.Float32BufferAttribute(part, 3)); g.setAttribute('foot', new THREE.Float32BufferAttribute(foot, 1)); g.setIndex(idx); return g; },
  };
}
/** Every plant still, but only its outline: for a field seen whole, where one leaf is a pixel or two wide. */
export function cornLean() { const s = shape(); for (let k = 0; k < 4; k++) s.blade(0.3 + 0.17 * k, (k % 2) * Math.PI + Math.sin(k * 7.3) * 0.6, 0.34 - 0.03 * k, 0.036, 1.1, 1.05, 2, false); s.blade(0.84, 0.3, 0.022, 0.012, 9, 0, 1, false, TASSEL); return s.done(); }
export function beanLean() { const s = shape(); for (let k = 0; k < 5; k++) s.blade(0.45 + 0.11 * k, k * 2.4, 0.42, 0.16, 0.35, 0.6, 1, false); return s.done(); }
/** What stands for three plants of corn from afar: a few broad leaves and a tassel, about as wide together as the row is dense. */
export function cornFar() { const s = shape(); for (let k = 0; k < 4; k++) s.blade(0.42 + 0.13 * k, k * 2.2, 0.42 - 0.03 * k, 0.085, 1.0, 1.0, 2, false); s.blade(0.3, 0.4, 0.05, 0.05, 9, 0, 1, false); s.blade(0.8, 0.3, 0.02, 0.018, 9.5, 0, 1, false, TASSEL); return s.done(); }
/** The same for soybeans. */
export function beanFar() { const s = shape(); for (let k = 0; k < 4; k++) s.blade(0.5 + 0.12 * k, k * 1.7, 0.62, 0.3, 0.35, 0.6, 2, false); return s.done(); }
/** Corn: leaves on two sides by turns, longest at the middle, an ear at the waist and a tassel on top. */
export function cornShape(close: boolean) {
  const s = shape(), n = close ? 10 : 7; s.tube(0, 0, 0, 0, 0.88, 0, (t) => (close ? 0.0052 : 0.0064) * (1 - 0.5 * t), close ? 5 : 3, 1, STALK);
  for (let k = 0; k < n; k++) { const t = k / (n - 1), y = 0.1 + 0.7 * t, side = (k % 2) * Math.PI + Math.sin(k * 7.3) * 0.45; s.blade(y, side, 0.2 + 0.15 * Math.sin(Math.PI * (0.15 + 0.7 * t)), close ? 0.018 : 0.023, 1.05 + 0.25 * t, 1.35 - 0.35 * t, close ? 5 : 3, close); }
  s.blade(0.86, 0.3, 0.015, close ? 0.0035 : 0.007, 9, 0, 1, false, TASSEL); for (let k = 0; k < (close ? 7 : 3); k++) s.blade(0.87 + 0.004 * k, k * 2.4, 0.06, close ? 0.003 : 0.007, 1.9 - 0.1 * k, 0.75, close ? 2 : 1, false, TASSEL);
  s.tube(0.006, 0.4, 0, 0.034, 0.5, 0, (t) => 0.0105 * Math.pow(Math.sin(Math.PI * (0.14 + 0.78 * t)), 0.6), close ? 7 : 4, close ? 5 : 2, EAR);
  for (let k = 0; k < (close ? 6 : 2); k++) { const b = s.pos.length; s.blade(0.498, k * 1.9 + 0.4, 0.034, close ? 0.0022 : 0.007, 1.1 - 0.12 * k, 1.9, close ? 3 : 1, false, SILK); for (let q = b; q < s.pos.length; q += 3) s.pos[q] += 0.034; } // it spills out of the tip and hangs
  return s.done();
}
/** A soybean plant: a dome of leaves in threes. */
export function beanShape(close: boolean) {
  const s = shape(), n = close ? 13 : 7; s.tube(0, 0, 0, 0, 0.7, 0, () => 0.008, 3, 1, STALK);
  for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, turn = k * 2.4, r = 0.32 * Math.sqrt(1 - t * t * 0.7), y = 0.25 + 0.68 * t; for (let j = close ? -1 : 0; j <= (close ? 1 : 0); j++) { const a = turn + j * 0.9, b = s.pos.length; s.blade(y, a, close ? 0.17 : 0.3, close ? 0.062 : 0.12, 0.35, 0.6, 2, false); for (let q = b; q < s.pos.length; q += 3) { s.pos[q] += Math.cos(turn) * r * 0.62; s.pos[q + 2] += Math.sin(turn) * r * 0.62; } } }
  return s.done();
}

const VERT = COMMON_VERT + CALENDAR + /* glsl */ `
attribute vec3 part; attribute float foot; attribute vec4 inst; attribute vec4 who; uniform float uStandR; uniform vec3 uStandEye; varying vec3 vW,vN,vP; varying vec4 vA; varying float vH,vOwn,vRim; varying float vKind;
void main(){
  int kind=int(who.y+.5); vec4 A=cropAt(kind,who.z), K=uCropLook[kind-1]; float tall=cropTall(A,K.w)*who.x, grown=clamp(tall/K.w,0.,1.), on=cropCover(A), ripe=smoothstep(A.y-34.,A.y-9.,A.x); bool corn=K.w>1.6, cut=A.x>=A.y; vec3 at=(modelMatrix*vec4(inst.xyz,1.)).xyz;
  float gone=distance(at,uStandEye)/max(uStandR,1.); vRim=smoothstep(.30,.85,gone); if(tall<.04||gone>1.-.5*fract(who.x*61.7)){ gl_Position=vec4(2.,2.,2.,1.); return; }
  int p=int(part.x+.5); vec3 q=position; float keep=1.;
  if(cut){ if(p!=0) keep=0.; } else if(p==2) keep=smoothstep(62.,74.,A.x); else if(p>=3) keep=smoothstep(68.,92.,A.x); else if(p==1&&!corn) keep=1.-smoothstep(A.y-20.,A.y-6.,A.x); // beans drop their leaves before harvest
  float over=q.y-foot; float reach=corn?mix(.30,1.,smoothstep(.05,.75,grown)):mix(.25,1.,grown); if(p==1) over=over*mix(1.,.45,ripe)-ripe*(corn?.10:.0)*part.z*part.z; // dry leaves hang
  vec3 o=vec3(q.x*reach*keep*K.w,(foot+over*keep*(p==1?reach/max(grown,.2)*min(1.,grown*1.6):1.))*tall,q.z*reach*keep*K.w);
  float c=cos(inst.w), s=sin(inst.w); o.xz=mat2(c,s,-s,c)*o.xz; float sway=(sin(uTime*1.3+at.x*.21+at.z*.17)+.5*sin(uTime*2.7+at.x*.9))*.018*o.y; o.x+=sway; o.z+=sway*.6;
  vec3 n=p==1?normalize(vec3(-part.y*sin(inst.w)*.5,1.,part.y*cos(inst.w)*.5)):normalize(vec3(o.x,.25,o.z)); vN=n; vW=at+o; vP=part; vA=vec4(A.x,A.y,ripe,cut?1.:0.); vH=o.y/max(tall,.05); vOwn=fract(inst.w*7.31+who.x*13.7); vKind=corn?1.:0.; gl_Position=projectionMatrix*viewMatrix*vec4(vW,1.);
}`;
const FRAG = COMMON_FRAG + CALENDAR + GREENS + /* glsl */ `
varying vec3 vW,vN,vP; varying vec4 vA; varying float vH,vOwn,vRim; varying float vKind; uniform vec4 uRipe[2];
void main(){
  int p=int(vP.x+.5); bool corn=vKind>.5; float ripe=vA.z; vec3 dry=uRipe[corn?0:1].rgb, c; if(vA.w>.5) dry=cropOld(dry,vA);
  if(p==1){ vec3 g=cropGreen(corn,false,vOwn)*(corn?1.35:1.25); c=g*(.80+.35*vP.z); c=mix(c,g*1.75+vec3(.03,.04,.0),corn?1.-smoothstep(.0,.16,abs(vP.y)):.0); c=mix(c,mix(dry,vec3(.62,.56,.16),corn?0.:.5)*(.85+.3*vOwn),clamp(ripe*1.35-vH*.35*(1.-ripe),0.,1.)); } // a pale rib down each leaf; it dries from the bottom up
  else if(p==2) c=mix(vec3(.66,.55,.27),dry*.9,ripe);
  else if(p==3) c=mix(vec3(.33,.46,.17)*(.88+.2*step(.5,fract(vP.y*3.5))),dry*1.12,ripe); // the husk, ribbed along
  else if(p==4) c=mix(vec3(.80,.66,.28),vec3(.34,.19,.09),smoothstep(100.,130.,vA.x)); // yellow-tan threads that brown
  else c=mix(corn?vec3(.30,.40,.15):vec3(.28,.36,.14),dry,max(ripe,vA.w));
  c*=mix(uCropTone[corn?4:5],vec3(1.),max(ripe,vA.w)); c=mix(c,vec3(.86,.88,.92),clamp(uSnow*.55*vN.y,0.,1.)); c*=1.-.2*uWet; vec3 N=normalize(vN); float shade=mix(corn?.34:.42,1.,smoothstep(.0,corn?.85:.7,vH)); if(vA.w>.5) shade=.8;
  gl_FragColor=vec4(fog(lit(c*mix(shade,1.,max(.45*smoothstep(60.,220.,distance(vW,cameraPosition)),.85*vRim)),N,vW,shade),vW,cameraPosition),1.);
}`;

const /** metres along a block's side: a whole number of them to a tile, so that none lies across two */ BLOCK = 20, /** blocks kept */ KEPT = 2600, /** blocks drawn at once, the nearest first: what bounds the work is how many are in view, not how far they are */ MOST = 1000, /** metres from the eye to which every leaf is drawn, and every plant */ CLOSE = 30, EACH = 60, /** to which there is one for each, in outline */ LEAN = 260, /** from there on one stands for so many */ FEW = 3;
/** How far from the eye plants stand, in metres, for what the machine can do: all of a view from near by, on a good one. */
export const standsTo = (quality: number) => (quality < 0.7 ? 40 : quality < 1 ? 180 : 380);
/** How much nearer things look than they are, through the long lens the map is mostly seen with (1 for the wide one of free look): detail goes by what is seen. */
export const nearer = (fov: number) => Math.max(1, Math.tan((55 * Math.PI) / 360) / Math.tan((fov * Math.PI) / 360));
interface Block { at: THREE.Vector3; /** a mesh for each shape of plant in it */ near: THREE.Mesh[]; mid: THREE.Mesh[]; lean: THREE.Mesh[]; far: THREE.Mesh[]; /** nothing grows there */ bare?: boolean; used: number }
/** The plants of a square of ground, as rows of [x, z, turn of the plant, size, kind, number] from its middle: on the rows of each field, only inside it. */
export function plantsIn(f: Fields, x0: number, z0: number, size: number): number[] {
  const near = fieldsNear(f, x0 * 16, z0 * 16, (x0 + size) * 16, (z0 + size) * 16), out: number[] = []; if (!near.i.length) return out; const seen = new Set<string>(), crops = CITY.farms?.crops ?? [];
  for (let k = 0; k < near.i.length; k += 3) {
    const v = near.i[k] * 4, turn = near.a[v + 1], kind = near.a[v + 2], num = near.a[v + 3], id = `${turn},${kind},${num}`; if (seen.has(id)) continue; seen.add(id); const crop = crops[kind - 1]; if (!crop || crop.id.startsWith('winter')) continue; // what is drilled close stays a carpet
    const a = (turn * Math.PI) / 256, ax = -Math.sin(a), az = Math.cos(a), lx = Math.cos(a), lz = Math.sin(a), step = crop.height > 1.6 ? 0.34 : 0.3, wide = ROW, C = [[x0, z0], [x0 + size, z0], [x0, z0 + size], [x0 + size, z0 + size]], u = C.map(([x, z]) => x * ax + z * az), w = C.map(([x, z]) => x * lx + z * lz);
    for (let r = Math.floor(Math.min(...u) / wide); r <= Math.max(...u) / wide; r++) for (let q = Math.floor(Math.min(...w) / step); q <= Math.max(...w) / step; q++) {
      const h = Math.sin(r * 127.1 + q * 311.7) * 43758.5453, j = h - Math.floor(h), g = (j * 57.31) % 1, U0 = (r + 0.5) * wide + (g - 0.5) * 0.08, W0 = (q + 0.5) * step + (j - 0.5) * 0.12, x = U0 * ax + W0 * lx, z = U0 * az + W0 * lz; if (x < x0 || x >= x0 + size || z < z0 || z >= z0 + size) continue;
      const here = fieldIn(near, x * 16, z * 16); if (!here || here.kind !== kind || here.num !== num) continue; out.push(x - x0 - size / 2, z - z0 - size / 2, a + Math.PI / 2 + (g - 0.5) * 1.5 + (j < 0.5 ? Math.PI : 0), 0.88 + 0.24 * j, kind, num);
    }
  }
  return out;
}
export class Standing {
  group = new THREE.Group(); /** blocks drawn just now, by how much detail they have */ drawn = { near: 0, mid: 0, lean: 0, far: 0 }; private shown: THREE.Mesh[] = []; private blocks = new Map<string, Block>(); private shapes: Record<string, THREE.BufferGeometry> | null = null; private frame = 0; private mat: THREE.ShaderMaterial;
  constructor(private fields: (tx: number, ty: number) => Fields | null | undefined, private height: (x: number, z: number) => number) { const look = [...cropLook], c = look.filter((k) => k.w > 1.6)[0] ?? look[0], b = look[(CITY.farms?.crops ?? []).findIndex((k) => k.height <= 1.6 && !k.id.startsWith('winter'))] ?? look[0]; this.mat = new THREE.ShaderMaterial({ uniforms: { ...U, ...cropUniforms, uRipe: { value: [c, b] } }, vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide }); }
  private make(bx: number, bz: number): Block | null {
    const x = (bx + 0.5) * BLOCK, z = (bz + 0.5) * BLOCK, tx = Math.floor(x / 1000), ty = Math.floor(-z / 1000), f = this.fields(tx, ty); if (f === undefined) return null; const at = new THREE.Vector3(x, this.height(x, z), z), b: Block = { at, near: [], mid: [], lean: [], far: [], used: this.frame }; if (!f) return b;
    const cx = tx * 1000 + 500, cz = -(ty * 1000 + 500), P = plantsIn(f, bx * BLOCK - cx, bz * BLOCK - cz, BLOCK); if (!P.length) return b; this.shapes ??= { cornnear: cornShape(true), cornmid: cornShape(false), cornlean: cornLean(), beanlean: beanLean(), cornfar: cornFar(), beanfar: beanFar(), beannear: beanShape(true), beanmid: beanShape(false) };
    const crops = CITY.farms!.crops; for (const corn of [true, false]) {
      const rows: number[] = [], who: number[] = []; for (let first = 0; first < FEW; first++) for (let k = first * 6; k < P.length; k += 6 * FEW) { /* every third first, for the far kind */ if (crops[P[k + 4] - 1].height > 1.6 !== corn) continue; rows.push(P[k], this.height(x + P[k], z + P[k + 1]) - at.y, P[k + 1], P[k + 2]); who.push(P[k + 3], P[k + 4], P[k + 5], 0); } if (!rows.length) continue;
      const inst = new THREE.InstancedBufferAttribute(new Float32Array(rows), 4), own = new THREE.InstancedBufferAttribute(new Float32Array(who), 4); for (const lod of ['near', 'mid', 'lean', 'far'] as const) { const s = this.shapes[(corn ? 'corn' : 'bean') + lod], g = new THREE.InstancedBufferGeometry(); for (const k of ['position', 'part', 'foot']) g.setAttribute(k, s.getAttribute(k)); g.setIndex(s.getIndex()); g.setAttribute('inst', inst); g.setAttribute('who', own); g.instanceCount = Math.ceil(rows.length / 4 / (lod === 'far' ? FEW : 1)); const m = new THREE.Mesh(g, this.mat); m.position.copy(at); m.frustumCulled = false; m.renderOrder = 6; m.visible = false; m.matrixAutoUpdate = false; m.updateMatrix(); m.updateMatrixWorld(true); this.group.add(m); b[lod].push(m); }
    }
    return b;
  }
  private free(b: Block) { for (const m of [...b.near, ...b.mid, ...b.lean, ...b.far]) { this.group.remove(m); for (const k of ['position', 'part', 'foot']) m.geometry.deleteAttribute(k); m.geometry.setIndex(null); m.geometry.dispose(); } }
  /** The blocks in view, nearest first, made a few at a time. Until all as near as a ring are there, the ring is closer in and the layers fill the rest. */
  update(cam: THREE.PerspectiveCamera, frustum: THREE.Frustum, on: boolean, quality: number) {
    this.frame++; const good = quality >= 0.7, lens = good ? nearer(cam.fov) : 1, e = cam.position, up = e.y - this.height(e.x, e.z), R = standsTo(quality) * lens * Math.min(1, Math.max(0, (230 * lens - up) / (60 * lens))) /* from high up they are too small to tell from the layers */, flat = Math.sqrt(Math.max(0, R * R - up * up));
    for (const m of this.shown) m.visible = false; this.shown = []; const n = (this.drawn = { near: 0, mid: 0, lean: 0, far: 0 }); if (!on || up >= R || !CITY.farms) { standing.uStandR.value = 0; return; }
    const sph = new THREE.Sphere(new THREE.Vector3(), 0), l: [number, number, number][] = [], seen = (x: number, z: number, r: number) => { sph.center.set(x, this.height(x, z) + 1, z); sph.radius = r; return frustum.intersectsSphere(sph); }, WIDE = BLOCK * 5;
    for (let i = Math.floor((e.x - flat) / WIDE); i <= Math.floor((e.x + flat) / WIDE); i++) for (let j = Math.floor((e.z - flat) / WIDE); j <= Math.floor((e.z + flat) / WIDE); j++) { if (this.fields(Math.floor(((i + 0.5) * WIDE) / 1000), Math.floor((-(j + 0.5) * WIDE) / 1000)) === null) continue; /* no field in this whole tile, as in most of a city */ if (!seen((i + 0.5) * WIDE, (j + 0.5) * WIDE, 90)) continue; // five by five of them at a time
      for (let bx = i * 5; bx < i * 5 + 5; bx++) for (let bz = j * 5; bz < j * 5 + 5; bz++) { if (this.blocks.get(`${bx},${bz}`)?.bare || !seen((bx + 0.5) * BLOCK, (bz + 0.5) * BLOCK, 15)) continue; const d = sph.center.distanceTo(e); if (d < R + 15) l.push([d, bx, bz]); } }
    l.sort((a, b) => a[0] - b[0]); const end = performance.now() + 4, close = good ? CLOSE * lens : 12, each = EACH * lens, lean = good ? LEAN * lens : EACH; let ring = R, left = MOST;
    for (const [d, bx, bz] of l) {
      const k = `${bx},${bz}`; let b = this.blocks.get(k); if (!b) { const made = performance.now() < end ? this.make(bx, bz) : null; if (!made) { ring = Math.min(ring, Math.max(0, d - 15)); break; } b = made; b.bare = !b.near.length; this.blocks.set(k, b); }
      b.used = this.frame; if (!b.near.length) continue; if (!left--) { ring = Math.min(ring, Math.max(0, d - 15)); break; } const kind = d < close ? 'near' : d < each ? 'mid' : d < lean ? 'lean' : 'far'; n[kind]++; for (const m of b[kind]) { m.visible = true; this.shown.push(m); }
    }
    standing.uStandR.value = ring; standing.uStandEye.value.copy(e);
    if (this.blocks.size > KEPT) for (const [k, b] of [...this.blocks].sort((a, c) => a[1].used - c[1].used).slice(0, this.blocks.size - KEPT)) { if (b.used === this.frame) break; this.free(b); this.blocks.delete(k); }
  }
}
