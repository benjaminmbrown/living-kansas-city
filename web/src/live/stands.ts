import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { floodMesh } from '../engine/lightmap.ts';

/**
 * Stadiums, from a file of tools/bake/stands.py: their tiers, decks, ramps and walls are a laser survey's. Rows, aisles and the frames of the lamps are the usual ones,
 * boards stay blank. The seats fill and the lamps burn while the map knows of an event there, or shows a made-up race; who sits there is made up. The map's own building makes way.
 */
export interface Rack { /** x, z, .. in metres from the middle of the field */ line: number[]; /** metres over the field */ top: number; tall: number; posts: number }
export interface Stadium { name: string; at: [number, number]; /** height of the field above the sea */ level: number; seats: string; ring: number[]; /** corners in rows of 4: x, height and z from the middle of the field and how far around it, in 1/10 m; kind 0 a deck, 1 seats, 2 a wall, 5 a post, 6 a roof, 7 its inner edge */ parts: { kind: number; p: number[]; i: number[] }[]; racks: Rack[]; boards: Rack[]; /** 0 when something else lights the ground there */ flood?: number; /** when it is not the file's */ from?: string }
export interface StandsFile { asOf: string; /** where the shapes come from, for the card */ from: string; places: Stadium[] }
export interface Solid { p: number[]; k: number[]; u: number[]; i: number[] }
export const LAMPS = 3, BOARD = 4, STEEL = 5, ROOF = 6;

/** The frames that hold lamps or a board: a panel of two sides along the line, on posts from the ground. Corners are on the map, heights above the sea. */
export function frames(s: Stadium, ground: (x: number, z: number) => number): Solid {
  const o: Solid = { p: [], k: [], u: [], i: [] }, quad = (c: number[][], kind: number, u: number[]) => { const n = o.k.length; c.forEach((q, j) => { o.p.push(...q); o.k.push(kind); o.u.push(u[j]); }); o.i.push(n, n + 1, n + 2, n, n + 2, n + 3); };
  for (const [rows, kind] of [[s.racks, LAMPS], [s.boards, BOARD]] as const) for (const r of rows) {
    const q: number[][] = [], far = [0]; for (let k = 0; k + 1 < r.line.length; k += 2) { q.push([r.line[k] + s.at[0], r.line[k + 1] + s.at[1]]); if (k) far.push(far[far.length - 1] + Math.hypot(r.line[k] - r.line[k - 2], r.line[k + 1] - r.line[k - 1])); }
    const top = s.level + r.top, foot = top - r.tall, on = (d: number) => { let k = 1; while (k < q.length - 1 && far[k] < d) k++; const t = (d - far[k - 1]) / (far[k] - far[k - 1] || 1); return [q[k - 1][0] + (q[k][0] - q[k - 1][0]) * t, q[k - 1][1] + (q[k][1] - q[k - 1][1]) * t]; }, all = far[far.length - 1];
    for (let k = 1; k < q.length; k++) { // the face looks at the field, the back is steel
      let [a, b] = [q[k - 1], q[k]], ua = far[k - 1], ub = far[k]; const nx = -(b[1] - a[1]), nz = b[0] - a[0]; if (nx * (s.at[0] - a[0]) + nz * (s.at[1] - a[1]) < 0) { [a, b] = [b, a]; [ua, ub] = [ub, ua]; }
      quad([[a[0], foot, a[1]], [b[0], foot, b[1]], [b[0], top, b[1]], [a[0], top, a[1]]], kind, [ua, ub, ub, ua]); const l = Math.hypot(nx, nz) || 1, sx = (-(b[1] - a[1]) / l) * -0.5, sz = ((b[0] - a[0]) / l) * -0.5; quad([[b[0] + sx, foot, b[1] + sz], [a[0] + sx, foot, a[1] + sz], [a[0] + sx, top, a[1] + sz], [b[0] + sx, top, b[1] + sz]], STEEL, [0, 0, 0, 0]);
    }
    for (let k = 0; k < r.posts; k++) { const [x, z] = on((all * (k + 0.5)) / r.posts), w = kind === BOARD ? 0.8 : 0.4, low = ground(x, z) - 0.5; for (let j = 0; j < 4; j++) { const c = (m: number) => [x + (((m + 1) & 2) ? w : -w), z + ((m & 2) ? w : -w)], a = c(j), b = c((j + 1) % 4); quad([[b[0], low, b[1]], [a[0], low, a[1]], [a[0], foot + 0.4, a[1]], [b[0], foot + 0.4, b[1]]], STEEL, [0, 0, 0, 0]); } }
  }
  return o;
}
/** All of a stadium in one mesh. Where the map's ground, which is coarser than the survey, would come through, a deck or a seat lies just over it. */
export function solid(s: Stadium, ground: (x: number, z: number) => number): Solid {
  const o = frames(s, ground); for (const t of s.parts) { const n = o.k.length; for (let v = 0; v + 3 < t.p.length; v += 4) { const x = s.at[0] + t.p[v] / 10, z = s.at[1] + t.p[v + 2] / 10, y = s.level + t.p[v + 1] / 10, g = ground(x, z), low = t.kind !== 2 && y < g + 3; o.p.push(x, t.kind === 2 ? y : Math.max(y, g + 0.3), z); o.k.push(t.kind + (low ? 0.2 : 0)); o.u.push(t.p[v + 3] / 10); } for (const i of t.i) o.i.push(n + i); }
  return o;
}

const FRAG = COMMON_FRAG + `varying vec3 vW,vN; varying float vK,vU; uniform vec3 seat; uniform float full;
float h1(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
void main(){ REFLCLIP vec3 n=normalize(vN); vec3 stone=vec3(.42,.40,.36)*(.93+.1*noise(vW.xz*.07)+.05*noise(vec2(vU*.6,vW.y*.4))), a=stone, own=vec3(0.);
 if(vK>5.5){ float w=fwidth(vU), rib=1.-smoothstep(.05,.09,abs(fract(vU/6.)-.5)); a=vK>6.5?vec3(.6,.62,.63):vec3(.34,.39,.44)*(1.+.35*rib*(1.-smoothstep(.4,1.5,w))); }
 else if(vK>4.5) a=vec3(.33,.34,.35);
 else if(vK>3.5) a=vec3(.035,.038,.042);
 else if(vK>2.5){ float w=fwidth(vU)+fwidth(vW.y), f=1.-smoothstep(.5,1.6,w); vec2 c=fract(vec2(vU/1.2,vW.y/1.15))-.5; float bulb=mix(.3,1.-smoothstep(.26,.36,length(c)),f); a=mix(vec3(.2),vec3(.55),bulb); own=vec3(1.,.97,.9)*bulb*3.2*full*uLamps; }
 else if(vK>1.5){ float w=fwidth(vU), rib=smoothstep(.33,.38,abs(fract(vU/5.5)-.5)); float fl=fract(vW.y/7.5), open=smoothstep(.14,.18,fl)*(1.-smoothstep(.9,.94,fl))*(1.-rib); a=stone*mix(.66,mix(.98,.2,open),1.-smoothstep(1.5,5.,w)); own=vec3(1.,.72,.42)*.022*open*uLamps*(.25+.75*full); }
 else if(vK>.5){ float r=vW.y/.42, w=fwidth(r), f=1.-smoothstep(.35,1.1,w), t=fract(r); vec3 row=mix(stone*.8,seat,step(.3,t))*(.8+.3*t); a=mix(seat*.86+stone*.09,row,f);
  if(full>.5){ vec2 id=vec2(floor(vU/.34),floor(r)); float q=h1(id); vec3 who=q<.45?seat*1.5+.05:q<.65?vec3(.62):q<.78?vec3(.09):q<.9?vec3(.36,.3,.25):vec3(.42,.36,.12); a=mix(mix(a,vec3(.27,.22,.21)+seat*.35,.6),mix(row,who,step(.12,h1(id+7.))),f); }
  float g=abs(fract(vU/9.)-.5)*9., wu=fwidth(vU); a=mix(stone*1.12,a,mix(1.,smoothstep(.5-wu,.5+wu,g),1.-smoothstep(2.,6.,wu))); }
 a=mix(a,vec3(.86,.89,.93),uSnow*smoothstep(.45,.85,n.y)); vec3 c=lit(a,n,vW,1.)+own; if(vK>.5&&vK<1.5) c+=a*vec3(1.,.97,.9)*.3*full*uLamps*max(n.y,0.); c=fog(c,vW,cameraPosition); if(uXray>.01) c=mix(c,c*.3+vec3(.008,.016,.026),uXray); gl_FragColor=vec4(c,1.); }`;

export class Stands {
  private set: { s: Stadium; mesh: THREE.Mesh | null; flood: THREE.Mesh; full: { value: number } }[] = [];
  /** `event` tells whether something is on within so many metres of a place */
  constructor(private en: Engine, private event: (x: number, z: number, r: number) => boolean) {}
  load(d: StandsFile) { this.set = d.places.map((s) => ({ s, mesh: null, flood: floodMesh(s.at[0], s.at[1], 105), full: { value: 0 } })); return d.places.map((s) => ({ ring: s.ring, gone: 1 as const, from: s.from, top: s.level + s.parts.reduce((h, q) => q.p.reduce((m, v, k) => (k % 4 === 1 && v > m ? v : m), h), 0) / 10 })); }
  update() {
    const p = this.en.rig.pose; for (const o of this.set) { o.full.value = this.event(o.s.at[0], o.s.at[1], 260) ? 1 : 0; const at = this.en.floods.indexOf(o.flood); if (o.full.value && at < 0 && o.s.flood !== 0) this.en.floods.push(o.flood); else if (!o.full.value && at >= 0) this.en.floods.splice(at, 1); if (o.mesh || Math.hypot(p.x - o.s.at[0], p.z - o.s.at[1]) > 9000 + p.dist) continue;
      const r = o.s.ring; let ready = true; for (let k = 0; ready && k < r.length; k += 8) if (!(this.en.city.height(r[k], r[k + 1]) > 0)) ready = false; if (ready) o.mesh = this.build(o.s, o.full); }
  }
  private build(s: Stadium, full: { value: number }) {
    const m = solid(s, (x, z) => this.en.city.height(x, z)), g = new THREE.BufferGeometry(); for (const [n, v, k] of [['position', m.p, 3], ['kind', m.k, 1], ['along', m.u, 1]] as const) g.setAttribute(n, new THREE.Float32BufferAttribute(v, k)); g.setIndex(m.i); g.computeVertexNormals(); g.computeBoundingSphere();
    const c = new THREE.Color(s.seats), mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { ...U, seat: { value: new THREE.Vector3(c.r, c.g, c.b) }, full }, vertexShader: COMMON_VERT + 'attribute float kind,along; varying vec3 vW,vN; varying float vK,vU; void main(){ vK=kind; vU=along; vN=normal; vW=position; vec4 w=vec4(position,1.); gl_Position=projectionMatrix*viewMatrix*w; /* paving is drawn a little nearer than it lies (ground.ts), so what lies low must be too */ if(fract(kind)>.1){ vec3 e=cameraPosition-w.xyz; float l=max(length(e),.01); vec4 q=projectionMatrix*viewMatrix*vec4(w.xyz+e*min(2.6/max(e.y,l*.12),.45),1.); if(gl_Position.w>.5&&q.w>.1) gl_Position.z=q.z/q.w*gl_Position.w; } }', fragmentShader: FRAG });
    const mesh = new THREE.Mesh(g, mat); mesh.userData.depth = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'void main(){ gl_Position=projectionMatrix*viewMatrix*vec4(position,1.); }', fragmentShader: 'void main(){ gl_FragColor=vec4(1.); }' }); this.en.scene.add(mesh); this.en.casters.push(mesh); this.en.sDirty = true; return mesh;
  }
}
