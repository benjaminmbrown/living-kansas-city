/**
 * The lines and the equipment of sports fields and courts: foul lines, bases and backstops, yard lines and numbers, hoops, nets and goals. Where a field is,
 * its outline and its sport are the map's (city.json "pitches", made by tools/bake/pitches.py). The markings are the usual ones of the sport at its usual
 * size, made smaller where the outline is smaller: nobody surveyed them. Fields are put together by squares of the map, when the camera comes near.
 */
import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';

/** [sport, x, z, heading in degrees, length, width, surface, hoops, OpenStreetMap way, day of its last edit]; for a diamond: [.., home plate x, z, heading to center field, reach, 1 when it shares its ground, .., outline from home] */
export type PitchRow = [number, number, number, number, number, number, number, number, number, number, number[]?];
export interface PitchFile { asOf: string; sports: string[]; pitches: PitchRow[] }
const /** how each sport is drawn, in the order of SPORTS in pitches.py */ BASEBALL = 0, SOFTBALL = 1, FOOTBALL = 2, SOCCER = 3, HOOPS = 4, TENNIS = 5, PICKLE = 6, VOLLEY = 7, BEACH = 8, FUTSAL = 9, SQUARES = 10, SHOES = 11, /** a basketball court with one hoop */ HALF = 12;
/** Length and width of a sport's lines, metres. */
const SIZE: Record<number, [number, number]> = { [FOOTBALL]: [109.73, 48.77], [SOCCER]: [118, 74], [HOOPS]: [28.65, 15.24], [HALF]: [14.33, 15.24], [TENNIS]: [23.77, 10.97], [PICKLE]: [13.41, 6.1], [VOLLEY]: [18, 9], [BEACH]: [16, 8], [FUTSAL]: [40, 20], [SQUARES]: [4.88, 4.88], [SHOES]: [14, 1.83] };
export interface Lay { how: number; x: number; z: number; /** radians, clockwise from north, of the way the field runs */ head: number; /** the ground it covers */ long: number; wide: number; /** its lines */ len: number; wid: number; /** how much smaller than usual */ k: number; /** diamonds: between bases, and from home to the pitcher */ base: number; mound: number; own: number }

/** What is drawn on a field, and how big. */
export function layout(r: PitchRow, like = r[8]): Lay {
  let [how, x, z, h, long, wide] = r; const own = ((like * 0.6180339887) % 1 + 1) % 1;
  if (how <= SOFTBALL) { const base = how === SOFTBALL || long < 72 ? 18.29 : long < 87 ? 21.34 : 27.43; return { how, x, z, head: (h * Math.PI) / 180, long, wide: 0, len: 0, wid: 0, k: 1, base, mound: base > 25 ? 18.44 : base > 20 ? 15.24 : how === SOFTBALL ? 13.11 : 14.02, own }; }
  if (how === HOOPS && (r[7] === 1 || (r[7] < 2 && long < 22 && long / wide < 1.45))) { how = HALF; if (long / wide < 1.45) { [long, wide] = [wide, long]; h += 90; } if (own > 0.5) h += 180; }
  const [L, W] = SIZE[how], loose = how === SOCCER || how === FUTSAL || how === HOOPS, k = loose ? Math.min(1, wide / (how === SOCCER ? 60 : W), how === HOOPS ? long / 25.6 : 1) : Math.min(1, long / L, wide / W);
  return { how, x, z, head: (h * Math.PI) / 180, long, wide, len: loose ? Math.min(long, L) : L * k, wid: loose ? Math.min(wide, W) : W * k, k, base: 0, mound: 0, own };
}
/** From a field's own metres, across and along, to the map's. */
export const place = (l: Lay, u: number, v: number): [number, number] => [l.x + u * Math.cos(l.head) + v * Math.sin(l.head), l.z + u * Math.sin(l.head) - v * Math.cos(l.head)];

/** How far the right and the left foul line run from home before they meet the edge of the field. */
export function fouls(l: Lay, ring?: number[]): [number, number] {
  return [1, -1].map((e) => { const a = l.head + (e * Math.PI) / 4, dx = Math.sin(a), dz = -Math.cos(a); let far = l.long; if (ring) for (let i = 0; i < ring.length; i += 2) { const j = (i + 2) % ring.length, ax = ring[i], az = ring[i + 1], bx = ring[j] - ax, bz = ring[j + 1] - az, det = bx * dz - bz * dx; if (Math.abs(det) < 1e-9) continue; const t = (bx * az - bz * ax) / det, s = (dx * az - dz * ax) / det; if (s >= 0 && s <= 1 && t > l.base * 1.2 && t < far) far = t; } return far; }) as [number, number];
}

export type RGB = [number, number, number]; export type P3 = [number, number, number];
const STEEL: RGB = [0.42, 0.43, 0.44], WHITE: RGB = [0.8, 0.8, 0.78], YELLOW: RGB = [0.78, 0.6, 0.07], RIM: RGB = [0.7, 0.17, 0.05];
/** Posts, bars and boards, and the netting between them, of one square of the map. */
export class Kit {
  pos: number[] = []; nor: number[] = []; col: number[] = []; idx: number[] = []; net: number[] = []; uv: number[] = []; nidx: number[] = [];
  // in plain numbers: a flight puts hundreds of thousands of these together, and with vectors and spread lists the browser had to stop to clear them away
  bar(a: P3, b: P3, r: number, c: RGB, sides = 5) {
    let dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], l = 1 / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1); dx *= l; dy *= l; dz *= l; const up = Math.abs(dy) > 0.9; // u is across the bar, w across both
    let ux = up ? 0 : dz, uy = up ? -dz : 0, uz = up ? dy : -dx; l = 1 / (Math.sqrt(ux * ux + uy * uy + uz * uz) || 1); ux *= l; uy *= l; uz *= l; const wx = dy * uz - dz * uy, wy = dz * ux - dx * uz, wz = dx * uy - dy * ux, { pos, nor, col, idx } = this, n0 = pos.length / 3;
    for (let s = 0; s < sides; s++) { const t = (s / sides) * Math.PI * 2, C = Math.cos(t), S = Math.sin(t), x = ux * C + wx * S, y = uy * C + wy * S, z = uz * C + wz * S; pos.push(a[0] + x * r, a[1] + y * r, a[2] + z * r, b[0] + x * r, b[1] + y * r, b[2] + z * r); nor.push(x, y, z, x, y, z); col.push(c[0], c[1], c[2], c[0], c[1], c[2]); }
    for (let s = 0; s < sides; s++) { const i = n0 + s * 2, j = n0 + ((s + 1) % sides) * 2; idx.push(i, j, i + 1, j, j + 1, i + 1); }
  }
  /** A flat board, seen from both sides: four corners in turn. */
  board(p: P3[], c: RGB) {
    const [o, a, , b] = p, ax = a[0] - o[0], ay = a[1] - o[1], az = a[2] - o[2], bx = b[0] - o[0], by = b[1] - o[1], bz = b[2] - o[2]; let x = ay * bz - az * by, y = az * bx - ax * bz, z = ax * by - ay * bx; const l = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); x *= l; y *= l; z *= l;
    const { pos, nor, col } = this, i = pos.length / 3; for (let k = 0; k < p.length; k++) { const q = p[k]; pos.push(q[0], q[1], q[2]); nor.push(x, y, z); col.push(c[0], c[1], c[2]); } this.idx.push(i, i + 1, i + 2, i, i + 2, i + 3);
  }
  /** Netting between four corners in turn. `cell` is the size of its meshes in metres; below 0 it is chain link. */
  mesh(p: P3[], cell: number) { const w = Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]), h = Math.hypot(p[3][0] - p[0][0], p[3][1] - p[0][1], p[3][2] - p[0][2]), i = this.net.length / 3; [[0, 0], [w, 0], [w, h], [0, h]].forEach(([a, b], k) => { this.net.push(...p[k]); this.uv.push(a, b, cell, h); }); this.nidx.push(i, i + 1, i + 2, i, i + 2, i + 3); }
}
/** A kit's solid parts as a shape in two thirds of the room: a byte for each part of a normal and two for each part of a color. Colors above 1 stand for patterns and stay as they are. */
export function packed(k: Pick<Kit, 'pos' | 'nor' | 'col' | 'idx'>): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), n = k.pos.length / 3, nor = new Int8Array(n * 4), plain = k.col.every((v) => v >= 0 && v <= 1), col = plain ? new Uint16Array(n * 4) : null;
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) { nor[i * 4 + c] = Math.round(k.nor[i * 3 + c] * 127); if (col) col[i * 4 + c] = Math.round(k.col[i * 3 + c] * 65535); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(k.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('tone', col ? new THREE.BufferAttribute(col, 4, true) : new THREE.Float32BufferAttribute(k.col, 3)); g.setIndex(k.idx); return g;
}
/** The equipment of one field. `up` gives the height of the ground. */
export function equip(kit: Kit, l: Lay, up: (x: number, z: number) => number, ring?: number[], shared = false) {
  const at = (u: number, v: number, y: number): P3 => { const [x, z] = place(l, u, v); return [x, up(x, z) + y, z]; }, k = l.k;
  /** posts with a net between them, across the field */
  const net = (half: number, low: number, high: number, r: number, cell: number) => { for (const s of [-1, 1]) kit.bar(at(s * half, 0, 0), at(s * half, 0, high + 0.04), r, STEEL); kit.mesh([at(-half, 0, low), at(half, 0, low), at(half, 0, high), at(-half, 0, high)], cell); };
  /** a goal on the line at v, that opens to the middle */
  const goal = (v: number, half: number, high: number, deep: number) => { const s = Math.sign(v), b = v + s * deep, t = v + s * deep * 0.35; for (const e of [-1, 1]) { kit.bar(at(e * half, v, 0), at(e * half, v, high), 0.06, WHITE); kit.bar(at(e * half, v, high), at(e * half, t, high), 0.03, WHITE, 4); kit.bar(at(e * half, t, high), at(e * half, b, 0), 0.03, WHITE, 4); kit.mesh([at(e * half, v, 0), at(e * half, b, 0), at(e * half, t, high), at(e * half, v, high)], 0.12); } kit.bar(at(-half, v, high), at(half, v, high), 0.06, WHITE); kit.mesh([at(-half, b, 0), at(half, b, 0), at(half, t, high), at(-half, t, high)], 0.12); kit.mesh([at(-half, v, high), at(half, v, high), at(half, t, high), at(-half, t, high)], 0.12); };
  /** a hoop over the line at v, s the way out of the court */
  const hoop = (v: number, s: number) => {
    const b = v - s * 1.22 * k, o = v - s * 1.575 * k; kit.bar(at(0, v + s * 0.5, 0), at(0, v + s * 0.5, 2.7), 0.075, STEEL, 7); kit.bar(at(0, v + s * 0.5, 2.7), at(0, b, 3.35), 0.055, STEEL);
    kit.board([at(-0.91, b, 2.9), at(0.91, b, 2.9), at(0.91, b, 3.97), at(-0.91, b, 3.97)], WHITE); for (const [x0, x1, y0, y1] of [[-0.3, 0.3, 3.05, 3.05], [-0.3, 0.3, 3.5, 3.5], [-0.3, -0.3, 3.05, 3.5], [0.3, 0.3, 3.05, 3.5]]) kit.bar(at(x0, b - s * 0.02, y0), at(x1, b - s * 0.02, y1), 0.025, RIM, 3);
    const n = 10, p = (i: number, r: number, y: number) => at(Math.cos((i / n) * 6.2832) * r, o + Math.sin((i / n) * 6.2832) * r, y); for (let i = 0; i < n; i++) { kit.bar(p(i, 0.23, 3.05), p(i + 1, 0.23, 3.05), 0.014, RIM, 3); kit.mesh([p(i, 0.15, 2.62), p(i + 1, 0.15, 2.62), p(i + 1, 0.23, 3.05), p(i, 0.23, 3.05)], 0.07); }
  };
  switch (l.how) {
    case HOOPS: hoop(l.len / 2, 1); hoop(-l.len / 2, -1); break;
    case HALF: hoop(l.len / 2, 1); break;
    case TENNIS: net(6.4 * k, 0.03, 1.0, 0.05, 0.05); break;
    case PICKLE: net(3.35 * k, 0.03, 0.89, 0.035, 0.05); break;
    case VOLLEY: case BEACH: net(5.2 * k, 1.43, 2.43, 0.055, 0.1); break;
    case SOCCER: for (const s of [-1, 1]) goal(s * l.len / 2, 3.66 * Math.max(0.5, k), 2.44 * Math.max(0.75, k), 2 * k); break;
    case FUTSAL: for (const s of [-1, 1]) goal(s * l.len / 2, 1.5, 2, 0.9); break;
    case SHOES: for (const s of [-1, 1]) kit.bar(at(0, s * 6.1 * k, 0), at(0, s * 6.1 * k, 0.38), 0.013, STEEL); break;
    case FOOTBALL: { const c = l.own > 0.45 ? YELLOW : WHITE; for (const s of [-1, 1]) { const v = s * l.len / 2, w = 3.56; kit.bar(at(0, v + s * 1.6, 0), at(0, v + s * 1.6, 2.5), 0.09, c, 7); kit.bar(at(0, v + s * 1.6, 2.5), at(0, v, 3.05), 0.08, c); kit.bar(at(-w, v, 3.05), at(w, v, 3.05), 0.07, c); for (const e of [-1, 1]) kit.bar(at(e * w, v, 3.05), at(e * w, v, 9.14), 0.05, c); } break; }
    case BASEBALL: case SOFTBALL: fences(kit, l, at, ring, shared);
  }
}
/** Backstop behind home, a low fence beside the field and a higher one around the outfield, along the outline the map has. */
function fences(kit: Kit, l: Lay, at: (u: number, v: number, y: number) => P3, ring?: number[], shared = false) {
  const wall = (a: [number, number], b: [number, number], high: number) => { const d = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(d / 3)), q = (i: number, y: number) => at(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n, y); for (let i = 0; i < n; i++) { kit.bar(q(i, 0), q(i, high), 0.035, STEEL, 4); kit.bar(q(i, high), q(i + 1, high), 0.025, STEEL, 3); kit.mesh([q(i, 0), q(i + 1, 0), q(i + 1, high), q(i, high)], -0.06); } };
  const back = Math.min(9, Math.max(5, l.long * 0.075)), tall = l.long < 50 ? 3.6 : 5.5, arc = Array.from({ length: 5 }, (_, i): [number, number] => { const t = Math.PI + (i / 4 - 0.5) * (Math.PI / 2); return [Math.sin(t) * back, Math.cos(t) * back]; }), s = Math.SQRT1_2;
  for (let i = 0; i < 4; i++) wall(arc[i], arc[i + 1], tall); for (const e of [-1, 1]) { const a = arc[e < 0 ? 4 : 0]; wall(a, [a[0] + (e < 0 ? -1 : 1) * s * 6, a[1] + s * 6], tall * 0.6); }
  if (!ring || shared || l.long < 50) return;
  const c = Math.cos(l.head), n = Math.sin(l.head), P: [number, number][] = []; for (let i = 0; i < ring.length; i += 2) P.push([ring[i] * c + ring[i + 1] * n, ring[i] * n - ring[i + 1] * c]);
  for (let i = 0; i < P.length; i++) {
    const a = P[i], b = P[(i + 1) % P.length], d = Math.hypot(b[0] - a[0], b[1] - a[1]), m = Math.max(1, Math.round(d / 12)); for (let j = 0; j < m; j++) { const p = (t: number): [number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], u = p(j / m), v = p((j + 1) / m), q = p((j + 0.5) / m), far = Math.hypot(...q); if (far < back + 9 || q[1] < Math.abs(q[0]) - far * 0.35) continue; wall(u, v, q[1] > Math.abs(q[0]) * 1.12 && far > l.long * 0.6 ? 2.4 : 1.2); }
  }
}

/** Fields of one sport that lie side by side are kept by the same people, so they look the same: for each, the way whose colors it has. */
export function alike(rows: PitchRow[]) {
  const like = new Map<PitchRow, number>(), by = new Map<string, PitchRow[]>(), key = (r: PitchRow, a = 0, b = 0) => `${r[0]},${Math.floor(r[1] / 60) + a},${Math.floor(r[2] / 60) + b}`; for (const r of rows) { const l = by.get(key(r)); if (l) l.push(r); else by.set(key(r), [r]); }
  for (const r of rows) { if (like.has(r)) continue; const todo = [r]; like.set(r, r[8]); for (let q = todo.pop(); q; q = todo.pop()) for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const n of by.get(key(q, a, b)) ?? []) if (!like.has(n) && Math.hypot(n[1] - q[1], n[2] - q[2]) < 45) { like.set(n, r[8]); todo.push(n); } } return like;
}
const NAMES: Record<string, string> = { american_football: 'Football field', soccer: 'Soccer field', baseball: 'Baseball field', softball: 'Softball field', basketball: 'Basketball court', tennis: 'Tennis court', pickleball: 'Pickleball court', volleyball: 'Volleyball court', beachvolleyball: 'Sand volleyball court', futsal: 'Futsal court', four_square: 'Four square court', horseshoes: 'Horseshoe pit' }, COVER = ['', 'Grass', 'Artificial turf', 'Dirt or clay', 'Sand', 'Concrete', 'Asphalt', 'Hard court'];
/** Whether a point of the map lies on a field. */
export function covers(r: PitchRow, x: number, z: number) {
  const dx = x - r[1], dz = z - r[2]; if (r[10]) { let inside = false; const p = r[10]; for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2) if (p[i + 1] > dz !== p[j + 1] > dz && dx < ((p[j] - p[i]) * (dz - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) inside = !inside; return inside; }
  const a = (r[3] * Math.PI) / 180; return Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) <= r[5] / 2 && Math.abs(dx * Math.sin(a) - dz * Math.cos(a)) <= r[4] / 2;
}
export const pitchName = (f: PitchFile, r: PitchRow) => NAMES[f.sports[r[0]]] ?? 'Sports field';
/** The rows of a field's card. */
export function pitchRows(r: PitchRow, metric: boolean): [string, string][] {
  const m = (v: number) => (metric ? `${Math.round(v)} m` : `${Math.round(v / 0.3048).toLocaleString('en-US')} ft`), d = String(r[9]), out: [string, string][] = [['Size', r[0] < 2 ? `About ${m(r[4])} from home plate to the edge of the outfield` : `About ${m(r[4])} by ${m(r[5])}, as mapped`]];
  if (COVER[r[6]]) out.push(['Surface', COVER[r[6]]]); if (r[7] > 0) out.push(['Hoops', String(r[7])]);
  return [...out, ['Markings', 'The usual lines and equipment of the sport, fitted to the mapped outline. They are not surveyed'], ['Last updated', `${new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6))).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' })}, on OpenStreetMap`]];
}

const VERT = COMMON_VERT + /* glsl */ `attribute vec2 local; attribute vec4 lay; attribute vec4 more; varying vec2 vP; varying vec4 vL,vM; varying vec3 vW; void main(){ vP=local; vL=lay; vM=more; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
/** Paint, dirt and court surfaces. Every line is the distance to it, so that it stays sharp close up and fades far off. */
export const PAINT = COMMON_FRAG + /* glsl */ `
varying vec2 vP; varying vec4 vL,vM; varying vec3 vW; uniform sampler2D uDigits;
float ln(float d,float w){ float px=max(fwidth(d),.0005), t=max(w,px); return clamp((t*.5-abs(d))/px+.5,0.,1.)*w/t; }
float in1(float x,float a,float b){ float px=max(fwidth(x),.0005); return clamp((x-a)/px+.5,0.,1.)*clamp((b-x)/px+.5,0.,1.); }
float below(float d){ float px=max(fwidth(d),.0005); return clamp(.5-d/px,0.,1.); }
float rc(vec2 p,vec2 h,float w){ return ln(max(abs(p.x)-h.x,abs(p.y)-h.y),w); }
void main(){
  int how=int(vL.x+.5), hard=int(vM.x+.5); vec2 p=vP; float k=vM.y, own=vM.z, L=vL.y*.5, W=vL.z*.5, line=0., fill=0.; vec3 white=vec3(.80,.80,.77), base=vec3(0.); float grain=noise(vW.xz*3.1)*.6+noise(vW.xz*9.7)*.4;
  if(how<=1){
    float b=vL.y, m=vL.z, r=vL.w; vec2 e=vec2(p.x+p.y,p.y-p.x)*.70710678; float home=length(p), dirt, grass=0.; bool big=b>25.;
    float skin=big?28.96:b>20.?24.4:18.3; dirt=below(length(p-vec2(0.,m))-skin)*below(-min(e.x,e.y)-(big?1.6:2.4)); dirt=max(dirt,below(home-(big?3.96:2.9)));
    if(big){ grass=below(max(max(-e.x,-e.y),max(e.x,e.y)-b)+1.2); for(int i=1;i<4;i++){ vec2 c=vec2(i==2?1.:float(i==1),i==2?1.:float(i==3))*b; grass=min(grass,1.-below(length(e-c)-3.96)); } grass=min(grass,1.-below(home-3.96)); }
    dirt=min(dirt,1.-grass); dirt=max(dirt,below(length(p-vec2(0.,m))-(big?2.74:1.5)));
    base=mix(vec3(.36,.215,.125),vec3(.44,.28,.17),own)*(.86+.24*grain); fill=dirt*.96;
    float foul=max(ln(e.y,.09)*in1(e.x,1.5,r),ln(e.x,.09)*in1(e.y,1.5,k)); line=foul; vec2 q=vec2(abs(p.x),p.y-.2); line=max(line,rc(q-vec2(.98,0.),vec2(.61,.91),.09));
    float bag=below(max(abs(p.x),abs(p.y))-.21); for(int i=1;i<4;i++){ vec2 c=vec2(i==2?1.:float(i==1),i==2?1.:float(i==3))*b, a=abs(e-c+vec2(i==3?0.:.19,i==1?0.:.19)*vec2(1.)); bag=max(bag,below(max(a.x,a.y)-.19)); } bag=max(bag,below(max(abs(p.x)-.3,abs(p.y-m)-.076))); line=max(line,bag);
  } else if(how==2){
    vec2 q=p/k; float yard=.9144; line=max(rc(q,vec2(24.38,54.86),.2),ln(abs(q.y)-45.72,.2)*in1(q.x,-24.4,24.4)); float inn=in1(q.y,-45.8,45.8);
    float five=abs(fract(q.y/4.572+.5)-.5)*4.572; line=max(line,ln(five,.11)*in1(q.x,-24.4,24.4)*inn); float one=abs(fract(q.y/yard+.5)-.5)*yard, ax=abs(q.x); line=max(line,ln(one,.1)*max(in1(ax,7.83,8.44),in1(ax,23.6,24.25))*inn);
    float s=q.x<0.?-1.:1., ten=floor(q.y/9.144+.5); vec2 g=vec2(s*(q.y-ten*9.144),17.1-ax); float n=5.-abs(ten); if(n>.5&&abs(g.x)<1.75&&abs(g.x)>.2&&abs(g.y)<1.){ float d=g.x<0.?n:0.; vec2 t=vec2((abs(g.x)<0.?0.:(g.x<0.?(g.x+1.75):(g.x-.2))/1.55),g.y*.5+.5); line=max(line,textureGrad(uDigits,vec2((d+clamp(t.x,.02,.98))/6.,t.y),dFdx(q)*.1,dFdy(q)*.1).r*.95); }
    if(hard==2){ fill=below(max(abs(p.x)-W-1.5,abs(p.y)-L-1.5)); base=mix(vec3(.07,.155,.05),vec3(.085,.18,.06),step(.5,fract(q.y/9.144)))*(.94+.1*grain); }
  } else if(how==3||how==9){
    float w=.11; vec2 h=vec2(W,L), a=vec2(abs(p.x),L-abs(p.y)); bool sal=how==9; line=max(rc(p,h-.05,w),ln(p.y,w)*in1(p.x,-W,W)); line=max(line,max(ln(length(p)-(sal?3.:9.15*k),w),below(length(p)-.13)));
    if(sal) line=max(line,ln(length(vec2(max(a.x-1.5,0.),a.y))-6.*k,w)*step(0.,a.y)); else { line=max(line,ln(max(a.x-20.16*k,a.y-16.5*k),w)*step(0.,a.y)); line=max(line,ln(max(a.x-9.16*k,a.y-5.5*k),w)*step(0.,a.y)); float dot_=length(vec2(p.x,a.y-11.*k)); line=max(line,max(below(dot_-.12),ln(dot_-9.15*k,w)*step(16.5*k,a.y))); }
    line=max(line,ln(length(vec2(W-a.x,a.y))-1.*k,w)*step(a.x,W)*step(0.,a.y)); if(sal||hard==2){ fill=below(max(abs(p.x)-W-1.,abs(p.y)-L-1.)); base=(sal?mix(vec3(.10,.17,.30),vec3(.10,.24,.13),step(.5,own)):mix(vec3(.07,.155,.05),vec3(.085,.18,.06),step(.5,fract(p.y/11.))))*(.94+.1*grain); }
  } else if(how==4||how==12){
    float w=.05*max(k,.7), y=how==12?L-p.y:L-abs(p.y), x=abs(p.x); fill=below(max(abs(p.x)-max(W,vL.w*.5),abs(p.y)-max(L,vM.w*.5))); bool paint=hard==7||(hard==0&&own>.62);
    base=hard==6||(!paint&&own<.25)?vec3(.115,.115,.118):vec3(.43,.42,.39); if(paint) base=own>.81?vec3(.055,.12,.26):vec3(.08,.19,.11); base*=.93+.13*grain;
    vec2 h=vec2(W,L); line=rc(p,h-w,w); if(how==4) line=max(line,max(ln(p.y,w)*in1(p.x,-W,W),ln(length(p)-1.83*k,w)));
    float key=max(x-1.83*k,y-5.79*k); line=max(line,ln(key,w)*step(0.,y)); if(paint) base=mix(base,own>.81?vec3(.30,.05,.05):vec3(.24,.10,.04),below(key)*step(0.,y)); line=max(line,ln(length(vec2(p.x,y-5.79*k))-1.83*k,w)*step(5.79*k,y));
    float arc=y>1.575*k?length(vec2(p.x,y-1.575*k))-6.02*k:x-6.02*k; line=max(line,ln(arc,w)*step(0.,y));
  } else if(how==5||how==6){
    bool ten=how==5; vec2 q=p/k; float w=.05, x=abs(q.x), y=abs(q.y); vec2 h=ten?vec2(5.485,11.885):vec2(3.05,6.705); float room=ten?1.6:.9;
    vec2 cover=max(h*k+room,vec2(vL.w,vM.w)*.5); fill=below(max(abs(p.x)-cover.x,abs(p.y)-cover.y)); float in_=below(max(x-h.x,y-h.y)); vec3 green=vec3(.075,.165,.085), blue=vec3(.055,.115,.25);
    base=mix(own<.7?green:vec3(.10,.19,.12),own<.55?blue:own<.85?vec3(.10,.21,.11):vec3(.30,.10,.06),in_); if(hard==3) base=vec3(.45,.20,.11); if(hard==5&&!ten) base=vec3(.43,.42,.39); base*=.95+.09*grain;
    line=rc(q,h-w*.5,w); if(ten){ line=max(line,ln(x-4.115,w)*step(y,11.9)); line=max(line,ln(y-6.4,w)*step(x,4.13)); line=max(line,ln(q.x,w)*max(step(y,6.4),in1(y,11.78,11.9))); } else { line=max(line,ln(y-2.134,w)*step(x,3.05)); line=max(line,ln(q.x,w)*in1(y,2.134,6.7)); }
  } else if(how==7||how==8){
    vec2 q=p/k; bool sand=how==8||hard==4; vec2 h=how==8?vec2(4.,8.):vec2(4.5,9.); line=rc(q,h,sand?.08:.055); if(how==7) line=max(line,max(ln(q.y,.05),ln(abs(q.y)-3.,.05))*step(abs(q.x),4.5));
    if(sand){ vec2 c=max(h*k+.8,vec2(vL.w,vM.w)*.5); fill=below(max(abs(p.x)-c.x,abs(p.y)-c.y)); base=vec3(.60,.50,.35)*(.86+.24*grain+.10*noise(vW.xz*.9)); white=vec3(.06,.13,.32); } else if(hard>=5){ fill=below(max(abs(p.x)-vL.w*.5,abs(p.y)-vM.w*.5)); base=vec3(.43,.42,.39)*(.93+.13*grain); }
  } else if(how==10){ fill=below(max(abs(p.x)-vL.w*.5,abs(p.y)-vM.w*.5)); base=vec3(.115,.115,.118)*(.93+.13*grain); line=max(rc(p,vec2(W,L),.06),max(ln(p.x,.06)*step(abs(p.y),L),ln(p.y,.06)*step(abs(p.x),W))); }
  else { float d=max(abs(p.x)-.9*k,abs(abs(p.y)-6.1*k)-.9*k); fill=below(d); base=vec3(.52,.42,.29)*(.86+.24*grain); line=ln(d,.12); white=vec3(.20,.13,.08); }
  bool soil=how<=1||how>=7&&how!=9&&how!=10&&how!=12; line*=.90-.22*noise(vW.xz*.7)*(how<=3?1.:.5); // chalk and paint wear
  float a=1.-(1.-fill)*(1.-line); if(a<.004) discard; vec3 c=mix(base,white,line/max(a,.001)); c*=1.-(soil?.34:.18)*uWet; c=mix(c,vec3(.80,.83,.88),clamp(uSnow*.92,0.,1.)); a=mix(a,max(fill,line*.12),clamp(uSnow,0.,1.));
  gl_FragColor=vec4(fog(lit(c,vec3(0.,1.,0.),vW,1.),vW,cameraPosition),a);
}`;
const KIT_VERT = COMMON_VERT + /* glsl */ `attribute vec3 tone; varying vec3 vW,vN,vC; void main(){ vW=position; vN=normal; vC=tone; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const KIT_FRAG = COMMON_FRAG + /* glsl */ `varying vec3 vW,vN,vC; void main(){ vec3 N=normalize(vN); if(!gl_FrontFacing) N=-N; vec3 t=vC; if(t.r>25.){ float f=t.r-30., s=noise(vec2(t.g*.34,t.b*.075-uTime*.17))*.55+noise(vec2(t.g*.12+.4,t.b*.045-uTime*.10))*.45, w=smoothstep(1.02-f,1.26-f,s)*smoothstep(-.6,.1,t.b); if(w<.22&&f<.5) discard; gl_FragColor=vec4(fog(lit(mix(vec3(.065,.115,.145),vec3(.50,.55,.57),w),N,vW,1.),vW,cameraPosition),1.); return; } /* what grows goes with the season: from 10 leaves, from 20 blossoms */ if(t.r>15.) t=mix(vec3(.185,.150,.105),t-vec3(20.,0.,0.),uLeaf*(1.-.7*uAutumn)); else if(t.r>7.) t=mix(vec3(.195,.158,.112),mix(t-vec3(10.,0.,0.),vec3(.27,.13,.05),uAutumn*.65),uLeaf); vec3 c=mix(t*(1.-.12*uWet),vec3(.86,.88,.92),clamp(uSnow*.7*smoothstep(.4,.9,N.y),0.,1.)); gl_FragColor=vec4(fog(lit(c,N,vW,1.),vW,cameraPosition),1.); }`;
const NET_VERT = COMMON_VERT + /* glsl */ `attribute vec4 weave; varying vec4 vU; varying vec3 vW; void main(){ vU=weave; vW=position; gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }`;
const NET_FRAG = COMMON_FRAG + /* glsl */ `varying vec4 vU; varying vec3 vW; void main(){ bool link=vU.z<0.; float s=abs(vU.z), w=link?.0045:.006; vec2 p=link?vec2(vU.x+vU.y,vU.x-vU.y)*.7071:vU.xy; vec2 g=fract(p/s)*s; g=min(g,s-g); vec2 px=max(fwidth(p),vec2(.0004)); vec2 t=max(vec2(w),px), l=clamp((t*.5-g)/px+.5,0.,1.)*w/t; vec2 far=smoothstep(vec2(s*.35),vec2(s*.8),px); l=mix(l,vec2(w/s),far); float a=1.-(1.-l.x)*(1.-l.y); vec3 c=link?vec3(.40,.41,.42):vec3(.62,.62,.60);
  if(!link&&vU.w<1.1&&vU.w>.6&&vU.z>.03&&vU.y>vU.w-.065){ a=.95; c=vec3(.8); } if(a<.01) discard; gl_FragColor=vec4(fog(lit(c,vec3(0.,.8,.6),vW,1.),vW,cameraPosition),a); }`;
/** The figures 0 to 5 of a football field, side by side. */
function digits() { const c = document.createElement('canvas'); c.width = 768; c.height = 160; const g = c.getContext('2d')!; g.fillStyle = '#000'; g.fillRect(0, 0, 768, 160); g.fillStyle = '#fff'; g.font = '900 176px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; for (let i = 0; i < 6; i++) { g.save(); g.translate(i * 128 + 64, 144); g.scale(1.12, 1); g.fillText(String(i), 0, 0); g.restore(); } const t = new THREE.CanvasTexture(c); t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8; return t; }

/** The painted ground of a field: a net of squares that lies on the terrain, only where something is drawn. */
export function sheet(l: Lay, up: (x: number, z: number) => number, r: PitchRow, out: { pos: number[]; local: number[]; lay: number[]; more: number[]; idx: number[] }) {
  const diamond = l.how <= SOFTBALL, foul = diamond ? fouls(l, r[10]) : [0, 0], lay = diamond ? [l.how, l.base, l.mound, foul[0]] : [l.how, l.len, l.wid, l.wide], more = [r[6], diamond ? foul[1] : l.k, l.own, diamond ? 0 : l.long];
  const patch = (o: [number, number], a: [number, number], b: [number, number], n: number, m: number) => { const i0 = out.pos.length / 3; for (let i = 0; i <= n; i++) for (let j = 0; j <= m; j++) { const u = o[0] + (a[0] * i) / n + (b[0] * j) / m, v = o[1] + (a[1] * i) / n + (b[1] * j) / m, [x, z] = place(l, u, v); out.pos.push(x, up(x, z) + 0.04, z); out.local.push(u, v); out.lay.push(...lay); out.more.push(...more); } for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const q = i0 + i * (m + 1) + j; out.idx.push(q, q + m + 1, q + 1, q + 1, q + m + 1, q + m + 2); } };
  if (diamond) { // the infield, then a strip along each foul line
    const s = Math.SQRT1_2, lo = -5, hi = Math.min(l.long, l.base + 13), n = Math.ceil((hi - lo) / 4); patch([0, lo * 2 * s], [(hi - lo) * s, (hi - lo) * s], [-(hi - lo) * s, (hi - lo) * s], n, n); for (const e of [1, -1]) { const f = foul[e > 0 ? 0 : 1] - hi; if (f > 1) patch([e * (hi - 0.4) * s, (hi + 0.4) * s], [e * f * s, f * s], [e * 0.8 * s, -0.8 * s], Math.ceil(f / 4), 1); } return;
  }
  const w = Math.max(l.wide, l.wid + 3.4) + 0.4, d = Math.max(l.long, l.len + 3.4) + 0.4, cell = w > 30 ? 6 : 3; patch([-w / 2, -d / 2], [w, 0], [0, d], Math.ceil(w / cell), Math.ceil(d / cell));
}

const /** side of a square of the map whose fields are put together, metres */ SQUARE = 500, /** how far off the camera still sees the lines, and the equipment */ LINES = 2600, GEAR = 800, KEPT = 90, /** the equipment is put together this much before it comes into sight, metres: not for every field in view */ AHEAD = 300;
/** What a Kit is drawn with: its solid parts, and its netting. */
/** What a mesh of a kit is drawn with where only its shadow counts: `userData.depth` of something among the engine's `casters`. */
export const kitShade = () => new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }' });
export const gear = () => [new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: KIT_VERT, fragmentShader: KIT_FRAG, side: THREE.DoubleSide }), new THREE.ShaderMaterial({ uniforms: { ...U }, vertexShader: NET_VERT, fragmentShader: NET_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide })];
interface Built { paint: THREE.Mesh; /** not there until someone is near */ solid?: THREE.Mesh | null; net?: THREE.Mesh | null; used: number }
export class Pitches {
  group = new THREE.Group(); private squares = new Map<string, PitchRow[]>(); private built = new Map<string, Built>(); private frame = 0; private mats: THREE.ShaderMaterial[] | null = null;
  constructor(private en: Engine, private on: () => boolean) { en.scene.add(this.group); }
  file: PitchFile | null = null; private like = new Map<PitchRow, number>();
  /** The smallest field at a point of the map, while they are drawn. */
  at(x: number, z: number) { if (!this.group.visible) return null; let best: PitchRow | null = null, size = Infinity; const i = Math.floor(x / SQUARE), j = Math.floor(z / SQUARE); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) for (const r of this.squares.get(`${i + a},${j + b}`) ?? []) { const s = r[4] * (r[0] < 2 ? r[4] : r[5]); if (s < size && covers(r, x, z)) { best = r; size = s; } } return best; }
  load(f: PitchFile) { this.file = f; this.like = alike(f.pitches); for (const r of f.pitches) { const k = `${Math.floor(r[1] / SQUARE)},${Math.floor(r[2] / SQUARE)}`; const l = this.squares.get(k); if (l) l.push(r); else this.squares.set(k, [r]); } }
  private make(rows: PitchRow[]): Built {
    this.mats ??= [new THREE.ShaderMaterial({ uniforms: { ...U, uDigits: { value: digits() } }, vertexShader: VERT, fragmentShader: PAINT, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -14 }), ...gear()];
    const up = (x: number, z: number) => this.en.city.height(x, z), s = { pos: [] as number[], local: [] as number[], lay: [] as number[], more: [] as number[], idx: [] as number[] }; // big fields first, so that a court on one lies over it
    for (const r of [...rows].sort((a, b) => b[4] * (b[0] < 2 ? b[4] : b[5]) - a[4] * (a[0] < 2 ? a[4] : a[5]))) sheet(layout(r, this.like.get(r)), up, r, s);
    return { paint: this.mesh(0, s.idx, 5, { position: [s.pos, 3], local: [s.local, 2], lay: [s.lay, 4], more: [s.more, 4] }), used: this.frame };
  }
  private mesh(which: number, idx: number[], order: number, a: Record<string, [number[], number]>) { const g = new THREE.BufferGeometry(); for (const [k, [v, n]] of Object.entries(a)) g.setAttribute(k, new THREE.Float32BufferAttribute(v, n)); g.setIndex(idx); g.computeBoundingSphere(); const o = new THREE.Mesh(g, this.mats![which]); o.renderOrder = order; o.matrixAutoUpdate = false; o.visible = false; this.group.add(o); return o; }
  /** The goals, nets, fences and hoops of a square, for who comes near. */
  private fill(b: Built, rows: PitchRow[]) {
    const up = (x: number, z: number) => this.en.city.height(x, z), kit = new Kit(); for (const r of rows) equip(kit, layout(r, this.like.get(r)), up, r[10], r[0] < 2 && r[5] === 1);
    b.solid = kit.idx.length ? this.mesh(1, kit.idx, 7, { position: [kit.pos, 3], normal: [kit.nor, 3], tone: [kit.col, 3] }) : null; b.net = kit.nidx.length ? this.mesh(2, kit.nidx, 9, { position: [kit.net, 3], weave: [kit.uv, 4] }) : null;
  }
  update() {
    this.frame++; const show = this.on() && this.en.rig.pose.dist < LINES * 1.6 && !!this.en.city.heightData; this.group.visible = show; if (!show) return;
    const e = this.en.rig.cam.position, f = this.en.rig.pose, end = performance.now() + 3; const near: [number, string][] = [];
    for (let i = Math.floor((f.x - LINES) / SQUARE); i <= Math.floor((f.x + LINES) / SQUARE); i++) for (let j = Math.floor((f.z - LINES) / SQUARE); j <= Math.floor((f.z + LINES) / SQUARE); j++) { const k = `${i},${j}`; if (this.squares.has(k)) near.push([Math.hypot((i + 0.5) * SQUARE - e.x, e.y, (j + 0.5) * SQUARE - e.z), k]); }
    near.sort((a, b) => a[0] - b[0]); for (const b of this.built.values()) for (const m of [b.paint, b.solid, b.net]) if (m) m.visible = false;
    for (const [d, k] of near) { if (d > LINES + SQUARE) break; let b = this.built.get(k); if (!b) { if (performance.now() > end) continue; b = this.make(this.squares.get(k)!); this.built.set(k, b); } b.used = this.frame; b.paint.visible = true; const g = d < GEAR + SQUARE * 0.7; if (b.solid === undefined && d < GEAR + SQUARE * 0.7 + AHEAD && performance.now() < end) this.fill(b, this.squares.get(k)!); if (b.solid) b.solid.visible = g; if (b.net) b.net.visible = g; }
    const most = this.en.keeps(KEPT); if (this.built.size > most) for (const [k, b] of [...this.built].sort((a, c) => a[1].used - c[1].used).slice(0, this.built.size - most)) { if (b.used === this.frame) break; for (const m of [b.paint, b.solid, b.net]) if (m) { this.group.remove(m); m.geometry.dispose(); } this.built.delete(k); }
  }
}
