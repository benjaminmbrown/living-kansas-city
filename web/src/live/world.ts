import { away, own, shows, spread } from './fadein.ts';
import * as THREE from 'three';
import { MOVING, type CityEvent, type Entity } from '../../../shared/model.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { CITY } from '../../../shared/city.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import type { Engine } from '../engine/engine.ts';
import { LAYERS, layerOfEntity, layerOfEvent, type Layer } from './layers.ts';
import { Fans, type Fan } from './cones.ts';
import { Walk } from './slices.ts';
import { fillWay, insideWay, nearWay, sheet, showThrough, strip, through, wayMesh } from './ways.ts';
import { Ribbons } from './ribbons.ts';
import type { Live } from './store.ts';
import type { Fleet } from './fleet.ts';

const ICONS: Record<string, string> = {
  bin: 'M6 8h12M9.500 8V5.500h5V8M7.500 8l1 11h7l1-11M10.500 11v5M13.500 11v5',
  walk: 'M12 4.2v.1M12 8v6M8.5 11l3.5-2 3.5 2M12 14l-3 6M12 14l3 6', train: 'M8 5h8a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM6 11h12M9 13.6v.1M15 13.6v.1M9 16l-2 3M15 16l2 3', bus: 'M6 6h12v10H6zM6 11h12M8.5 16v2M15.5 16v2', plane: 'M12 4v16M4 13l8-4 8 4M9 20l3-2 3 2', boat: 'M4 14h16l-3 5H7zM8 14V9h8v5M12 9V5', car: 'M5 15v-3l2-4h10l2 4v3zM5 15v2M19 15v2', T: 'M12 8.200a3.800 3.800 0 1 0 0 7.600a3.800 3.800 0 1 0 0-7.600', alert: 'M12 5l8 14H4zM12 10v4M12 16.4v.2', wave: 'M4 10c2.7-3 5.3 3 8 0s5.3 3 8 0M4 15c2.7-3 5.3 3 8 0s5.3 3 8 0', anchor: 'M12 8v11M8 11h8M5 14c0 3 3 5 7 5s7-2 7-5M12 8a1.6 1.6 0 1 0 0-3.2A1.6 1.6 0 0 0 12 8', star: 'M12 4l2 6 6 2-6 2-2 6-2-6-6-2 6-2z', cloud: 'M7 16a3.5 3.5 0 0 1 0-7 5 5 0 0 1 9.5 1A3 3 0 0 1 17 16z', camera: 'M5 8h9v8H5zM14 11l5-2.5v7L14 13', cone: 'M10.5 5h3l4 13h-11zM9 13h6M4.5 18.5h15', bike: 'M7.5 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16.500 18a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM7.500 15l3-6h4l2 6M10.500 9l2.500 6', bolt: 'M13 4l-6 9h5l-1 7 6-9h-5z', dot: 'M12 10.200a1.800 1.800 0 1 0 0 3.600a1.800 1.800 0 1 0 0-3.600', ball: 'M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM8 6.500c3 3 3 8 0 11M16 6.500c-3 3-3 8 0 11', note: 'M9 17V6l8-1.500V15M9 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM17 15a2 2 0 1 1-4 0 2 2 0 0 1 4 0', book: 'M12 7c-2-1.500-5-1.500-7-1v11c2-.5 5-.5 7 1 2-1.500 5-1.500 7-1V6c-2-.5-5-.5-7 1zM12 7v11', flag: 'M7 19V5l10 3-10 4', venue: 'M5 18V10l7-5 7 5v8M9 18v-6M15 18v-6M4 18.500h16', art: 'M12 5l6 7-6 7-6-7z', stone: 'M8 17V9a4 4 0 0 1 8 0v8M5.500 19h13M10.500 10h3M10.500 13h3', crane: 'M8 19V5M5 8h14M8 5l8 3M16 8v5M5.500 19h5', gavel: 'M7 18h10M9 15l6-6M12 6l5 5', bird: 'M4 13c4 0 4-5 8-5 2 0 3 1 4 2l4 0-3 2c0 4-4 6-8 5', sensor: 'M12 19v-8M8.500 11.500a5 5 0 1 1 7 0M12 8.200v.2', drop: 'M12 4.500c3 3.800 5 6.500 5 9.200a5 5 0 0 1-10 0c0-2.700 2-5.400 5-9.200z',
};
for (const [k, v] of Object.entries(CITY.icons ?? {})) if (!(k in ICONS)) ICONS[k] = v;
const NAMES = Object.keys(ICONS), AT = 8, CELL = 64, /** room for lettered markers, see glyph() */ LETTERED = 128;
function atlas() { const rows = Math.ceil(NAMES.length / AT); const c = document.createElement('canvas'); c.width = AT * CELL; c.height = (rows + LETTERED / AT) * CELL; const g = c.getContext('2d')!; g.strokeStyle = '#fff'; g.lineWidth = 2; g.lineCap = g.lineJoin = 'round'; NAMES.forEach((n, i) => { g.save(); g.translate((i % AT) * CELL, Math.floor(i / AT) * CELL); g.scale(CELL / 24, CELL / 24); g.stroke(new Path2D(ICONS[n])); g.restore(); }); const t = new THREE.CanvasTexture(c); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.colorSpace = THREE.NoColorSpace; return { t, w: AT, h: rows + LETTERED / AT, g, first: rows * AT }; }
export const iconPath = (n: string) => ICONS[n] ?? ICONS.dot;

export interface Mark { /** metres per pixel below which it shows, worked out when first asked for */ reach?: number; /** overrides the layer's zoom threshold */ far?: number; id: string; x: number; y: number; z: number; lift: number; size: number; color: THREE.Color; icon: number; layer: Layer; e?: Entity; ev?: CityEvent; state: number; fill: number; n: number; a: number }
const MAX = 6000;
/** Milliseconds of a frame for making the marks anew, and how many when it was the visitor who changed something and waits for it. */
const SLICE = 4, SOON = 14, /** and when it is wanted soon while the view flies, where a long picture shows */ FLYING = 6;
/** Small glyph medallions on hairline stems, shown progressively with zoom. */
export class World {
  /** view cones of cameras that carry props.cone ([length m, width degrees]) and a heading, drawn on the ground when zoomed in */
  private cones!: THREE.Mesh; private coneMat!: THREE.ShaderMaterial;
  marks = new Map<string, Mark>(); private geo = new THREE.InstancedBufferGeometry(); private mat: THREE.ShaderMaterial; private stem: THREE.LineSegments; private order: Mark[] = []; private dirty = true; selected: string | null = null; hover: string | null = null; group = new THREE.Group(); beams: THREE.InstancedMesh; private beamList: { x: number; y: number; z: number; c: THREE.Color; r: number; h: number }[] = []; activeVenues = new Map<string, CityEvent[]>(); venues = new Map<string, Entity>(); paths: THREE.LineSegments; private ways!: THREE.Mesh; /** the way pointed at or selected, over everything */ private lit!: THREE.Mesh; private litKey = ''; /** the way under the pointer */ overWay: string | null = null; private wayList = new Map<string, { q: [number, number, number][]; c: THREE.Color; closed: boolean }[]>(); private sheet!: ReturnType<typeof atlas>; private letters = new Map<string, number>(); shown: Mark[] = []; playback = false; time = () => this.live.now();
  /** The same lines again, fainter and over everything, so that a path can be followed under the trees. It stays on the ground: lifted above them it would stand beside the real path. */ private through = wayMesh(1.5, false, 40, 0.6); private dir = new THREE.Vector3();
  constructor(private en: Engine, private live: Live, private fleet: Fleet) {
    en.scene.add(this.group); const a = (this.sheet = atlas()), q = new THREE.PlaneGeometry(2, 2); this.geo.index = q.index; this.geo.setAttribute('position', q.getAttribute('position')); for (const [k, n] of [['iPos', 4], ['iCol', 4], ['iInf', 4]] as const) { const b = new THREE.InstancedBufferAttribute(new Float32Array(MAX * n), n); b.setUsage(THREE.DynamicDrawUsage); this.geo.setAttribute(k, b); }
    this.mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, depthTest: false, uniforms: { ...U, uAtlas: { value: a.t }, uFirst: { value: a.first }, uGrid: { value: new THREE.Vector2(a.w, a.h) }, uRes: { value: new THREE.Vector2(1, 1) } }, vertexShader: `attribute vec4 iPos,iCol,iInf; uniform vec2 uRes; varying vec2 vU; varying vec4 vC,vI; void main(){ vU=position.xy; vC=iCol; vI=iInf; vec4 p=projectionMatrix*viewMatrix*vec4(iPos.xyz,1.); p.xy+=position.xy*iPos.w*2./uRes*p.w; p.z-=.0012*p.w; gl_Position=p; }`,
      fragmentShader: `precision highp float; uniform sampler2D uAtlas; uniform vec2 uGrid; uniform float uFirst; uniform float uNight,uLamps,uTime; varying vec2 vU; varying vec4 vC,vI; void main(){ float d=length(vU); float aa=fwidth(d); float disc=1.-smoothstep(.80-aa,.80,d); float rim=1.-smoothstep(.93-aa,.93,d); float halo=0.; if(vI.w>.5&&vI.w<1.5){ halo=(1.-smoothstep(.75,1.,d))*(.5+.5*sin(uTime*3.)); } if(rim<.01&&halo<.01) discard; vec2 uv=(vU*vec2(1.,-1.)*.82*.5+.5); vec2 cell=vec2(mod(vI.x,uGrid.x),floor(vI.x/uGrid.x)); float ic=texture2D(uAtlas,(cell+clamp(uv,.02,.98))/uGrid).r; vec3 paper=mix(vec3(.93,.91,.86),vec3(.16,.17,.19),uNight*.0); float sel=vI.z; float lit=step(.5,vI.w), fil=step(1.5,vI.w); vec3 base=mix(paper,vC.rgb,max(sel,lit)); vec3 ink=mix(mix(vC.rgb*.8,vec3(1.),max(sel,lit)),vec3(.1,.1,.12),fil*(1.-sel)); if(vI.x>uFirst-.5) ink=vec3(1.5); float ang=atan(vU.x,vU.y)/6.2832+.5; ang=fract(ang+.5); float arc=vI.y>=0.?step(ang,vI.y):1.; vec3 ringc=mix(vec3(.72,.70,.66),vC.rgb,arc); vec3 c=mix(ringc,base,disc); c=mix(c,ink,ic*disc); c*=mix(.8,.5,uNight)*mix(1.,1.5,sel); gl_FragColor=vec4(c,max(rim,halo*.5)*vC.a); }` });
    const m = new THREE.Mesh(this.geo, this.mat); m.frustumCulled = false; m.renderOrder = 60; this.group.add(m);
    const sg = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['col', 4]] as const) { const b = new THREE.BufferAttribute(new Float32Array(MAX * 2 * n), n); b.setUsage(THREE.DynamicDrawUsage); sg.setAttribute(k, b); } const lm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, vertexShader: 'attribute vec4 col; varying vec4 vC; void main(){ vC=col; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z-=.0008*gl_Position.w; }', fragmentShader: 'precision highp float; varying vec4 vC; void main(){ gl_FragColor=vC; }' }); this.stem = new THREE.LineSegments(sg, lm); this.stem.frustumCulled = false; this.stem.renderOrder = 59; this.group.add(this.stem);
    this.coneMat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uA: { value: 0 } }, vertexShader: 'attribute vec4 col; varying vec4 vC; void main(){ vC=col; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_Position.z-=.0006*gl_Position.w; }', fragmentShader: 'precision highp float; uniform float uA; varying vec4 vC; void main(){ gl_FragColor=vec4(vC.rgb,uA*.42*(1.-.75*vC.a)); }' });
    this.cones = new THREE.Mesh(new THREE.BufferGeometry(), this.coneMat); this.cones.frustumCulled = false; this.cones.renderOrder = 41; this.cones.visible = false; this.group.add(this.cones);
    const pg = new THREE.BufferGeometry(); this.paths = new THREE.LineSegments(pg, lm.clone()); this.paths.frustumCulled = false; this.paths.renderOrder = 42; this.group.add(this.paths);
    this.ways = wayMesh(1.5, true, 41); this.through.geometry = this.ways.geometry; this.lit = wayMesh(5, false, 43); for (const m of [this.ways, this.through, this.lit]) (m.material as THREE.ShaderMaterial).uniforms.uDrop.value = 2.25; this.group.add(this.through, this.ways, this.lit);
    const cg = new THREE.CylinderGeometry(1, 0.55, 1, 28, 1, true); cg.translate(0, 0.5, 0); this.beams = new THREE.InstancedMesh(cg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: COMMON_VERT + 'varying vec3 vP; varying vec3 vC; varying vec3 vW; void main(){ vP=position; vC=instanceColor; vec4 w=modelMatrix*instanceMatrix*vec4(position,1.); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }', fragmentShader: COMMON_FRAG + 'varying vec3 vP; varying vec3 vC; varying vec3 vW; void main(){ float a=atan(vP.x,vP.z); float s=.55+.45*sin(a*3.+uTime*.35+vW.x*.01)*sin(a*5.-uTime*.22); float f=pow(clamp(1.-vP.y,0.,1.),1.7); gl_FragColor=vec4(vC*f*f*s*(.02+.2*uLamps),1.); }' }), 160); this.beams.frustumCulled = false; this.beams.renderOrder = 50; this.beams.setColorAt(0, new THREE.Color()); this.group.add(this.beams);
    live.onStatic.push(() => (this.dirty = true)); live.onEvents.push((_added, snapshot) => { this.dirty = true;
      // Everything is new at once: finding each thing's layer and its ground is most of the first drawing, and both are remembered, so
      // they are found over a few frames and the markers drawn after. Until then the map keeps the ones it has.
      if (snapshot) this.ahead = new Walk(live.entities.values(), (e) => { if (!MOVING.has(e.kind) && layerOfEntity(e)) this.at(e, e.lat, e.lon); });
    }); setInterval(() => (this.dirty = true), 30000);
  }
  /** Where pictures come slowly there are few of them to spread it over, so each takes a part of its time; else it would go on for ten seconds. */
  private slice() { const f = Math.min(250, this.en.frameMs); return this.soon ? Math.max(this.en.rig.flying ? FLYING : SOON, f * (this.en.rig.flying ? 0.12 : 0.5)) : Math.max(SLICE, f * 0.15); }
  private soon = false; /** the marks are all found, and what is left takes a turn like the other heavy work of a frame */ private ripe = false;
  invalidate() { this.dirty = this.soon = true; }
  /** Marks one of them, or none. Nothing is found anew when it is the same as before: a tour starts by letting go of what was chosen, and mostly nothing was. */
  choose(id: string | null) { if (id === this.selected) return; this.selected = id; this.invalidate(); }
  /** the ground is known better now: everything is set on it again */ settle() { this.spot = new WeakMap(); this.dirty = true; }
  /** the atlas cell of a marker's own sign, `props.mark`: the name of an icon, or up to three letters or digits, drawn the first time they are asked for */
  private glyph(s: unknown): number | undefined {
    if (typeof s !== 'string' || !s) return undefined; const i = NAMES.indexOf(s); if (i >= 0) return i; if (s.length > 3) return undefined;
    let n = this.letters.get(s); if (n !== undefined) return n; if (this.letters.size >= LETTERED) return undefined;
    n = this.sheet.first + this.letters.size; this.letters.set(s, n); const g = this.sheet.g; g.save(); g.fillStyle = '#fff'; g.font = `700 ${s.length > 2 ? 27 : s.length > 1 ? 36 : 46}px system-ui, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, ((n % AT) + 0.5) * CELL, (Math.floor(n / AT) + 0.54) * CELL); g.restore(); this.sheet.t.needsUpdate = true; return n;
  }
  /** The trail or outlined ground at a point on the screen: the nearest line within reach, else the smallest outline around it. */
  pickWay(x: number, y: number, coarse = false): string | null {
    const W = this.en.canvas.clientWidth, H = this.en.canvas.clientHeight, cam = this.en.rig.cam, v = new THREE.Vector3(); let best: string | null = null, near = coarse ? 22 : 10, inner: string | null = null, area = Infinity;
    for (const [id, l] of this.wayList) for (const w of l) {
      const s = w.q.map(([a, b, c]) => { v.set(a, b, c).project(cam); return v.z > 1 ? null : ([((v.x + 1) / 2) * W, ((1 - v.y) / 2) * H] as [number, number]); });
      const d = nearWay(s, x, y); if (d < near) { near = d; best = id; } if (w.closed) { const a = insideWay(s, x, y); if (a > 900 && a < area) { area = a; inner = id; } }
    }
    return best ?? inner;
  }
  /** Redraws the way pointed at and the one selected, when either has changed. */
  private light() {
    const ids = [...new Set([this.selected, this.overWay])].filter((i): i is string => !!i && this.wayList.has(i)), key = ids.join(' '); if (key === this.litKey) return; this.litKey = key;
    const P: number[] = [], C: number[] = [], O: number[] = []; for (const id of ids) { const l = this.wayList.get(id)!; for (const w of l) strip(w.q, [1, 1, 1, id === this.selected ? 0.95 : 0.7], -8, P, C, O); for (const w of l) strip(w.q, [w.c.r, w.c.g, w.c.b, 1], 5, P, C, O); }
    fillWay(this.lit, P, C, O);
  }
  private cols = new Map<string, THREE.Color>(); private col(s: string) { let c = this.cols.get(s); if (!c) this.cols.set(s, (c = new THREE.Color(s))); return c; }
  isLive(ev: CityEvent, t: number) { if (ev.props.state === 'live') return true; if (!ev.start) return false; const end = ev.end && ev.end > ev.start ? ev.end : ev.start + (ev.kind === 'sports' ? 3 : 2.5) * 3600e3; return t > ev.start - 45 * 60e3 && t < end && end - ev.start < 26 * 3600e3; }
  /** where each still thing stands on the ground, kept between rebuilds: thousands of them, and they do not move */
  private spot = new WeakMap<object, { lat: number; lon: number; x: number; y: number; z: number; cell: number }>();
  private at(o: object, lat: number, lon: number) {
    let s = this.spot.get(o); if (s && s.lat === lat && s.lon === lon) return s; const x = toX(lon), z = toZ(lat);
    s = { lat, lon, x, y: Math.max(this.en.city.height(x, z), 0), z, cell: (Math.round(x / 6) + 1048576) * 2097152 + Math.round(z / 6) + 1048576 }; this.spot.set(o, s); return s;
  }
  private ribbons = new Ribbons<THREE.Color>((path) => {
    const q: [number, number, number][] = [], add = (x: number, z: number) => q.push([x, this.en.city.height(x, z) + 2.4, z]);
    for (let i = 0; i < path.length; i++) { const x = toX(path[i][1]), z = toZ(path[i][0]); if (i) { const [px, , pz] = q[q.length - 1], n = Math.min(12, Math.ceil(Math.hypot(x - px, z - pz) / 25)); for (let k = 1; k < n; k++) add(px + ((x - px) * k) / n, pz + ((z - pz) * k) / n); } add(x, z); }
    return q;
  });
  /** Everything made anew, a few milliseconds in a frame: there are many thousands of things, and at once they held up the picture each time news came in. What was there stays until all of it is ready. */
  private *rebuild(): Generator<void, void, void> {
    this.dirty = false; this.had = this.live.entities.size; let end = performance.now() + this.slice(); const late = () => performance.now() > end, go = () => { end = performance.now() + this.slice(); };
    const t = this.time(), marks = new Map<string, Mark>(), activeVenues = new Map<string, CityEvent[]>(), venues = new Map<string, Entity>(), wayList: World['wayList'] = new Map(), beamList: World['beamList'] = []; let k = 0; const P: number[] = [], C: number[] = []; this.ribbons.begin(this.en.city.heightData);
    /** a trail, or the edge of a field: a ribbon on the ground, `w` metres wide and never too thin to see */
    const ribbon = (id: string, path: [number, number][], c: THREE.Color, quiet?: boolean) => { const l = wayList.get(id) ?? []; l.push(this.ribbons.add(path, c, quiet)); wayList.set(id, l); };
    const line = (path: any, c: THREE.Color, a: number) => { if (!Array.isArray(path)) return; for (let i = 0; i + 1 < path.length; i++) { const [la, lo] = path[i], [lb, lp] = path[i + 1], x0 = toX(lo), z0 = toZ(la), x1 = toX(lp), z1 = toZ(lb), n = Math.min(12, Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 60))); for (let k = 0; k < n; k++) for (const f of [k / n, (k + 1) / n]) { const x = x0 + (x1 - x0) * f, z = z0 + (z1 - z0) * f; P.push(x, this.en.city.height(x, z) + 2.5, z); C.push(c.r, c.g, c.b, a); } } };
    const fans: Fan[] = [];
    for (const e of this.live.entities.values()) if (e.kind === 'venue') venues.set(String(e.props.venue), e);
    const spots = new Map<number, number>(), taken = new Map<Layer, Set<number>>(), icons = new Map<string, number>(); NAMES.forEach((n, i) => icons.set(n, i));
    const put = (id: string, lat: number, lon: number, l: Layer, o: Partial<Mark>) => { const { x, y, z, cell: k } = this.at((o.e ?? o.ev)!, lat, lon), n = spots.get(k) ?? 0; let mine = taken.get(l); if (!mine) taken.set(l, (mine = new Set())); if (n && id !== this.selected && mine.has(k)) return; mine.add(k); spots.set(k, n + 1); marks.set(id, { id, x, y, z, lift: 1 + n * 0.9, size: o.size ?? l.size ?? 9.5, color: o.color ?? this.col(l.color), icon: o.icon ?? icons.get(l.icon) ?? -1, layer: l, state: o.state ?? 0, fill: o.fill ?? -1, n: 1, a: 0, far: o.far, e: o.e, ev: o.ev }); };
    for (const e of this.live.entities.values()) { if (!(++k & 31) && late()) { yield; go(); } if (MOVING.has(e.kind)) continue; const l = layerOfEntity(e); if (!l) continue; if (!l.on && e.id !== this.selected) continue; const p = e.props as any; if (e.kind === 'roadsegment') { line(p.path, this.col(p.ratio > 0.85 ? '#5f9a5d' : p.ratio > 0.6 ? '#d9b02b' : p.ratio > 0.35 ? '#d9772b' : '#b8322b'), 0.8); continue; } const o: Partial<Mark> = { e }; if (e.kind === 'place') for (const q of p.paths ?? (Array.isArray(p.path) ? [p.path] : [])) ribbon(e.id, q, this.col(/^#[0-9a-f]{6}$/i.test(p.color ?? '') ? p.color : l.color), l.quiet); if (e.kind === 'place' && (p.path || p.paths || p.mark)) { if (/^#[0-9a-f]{6}$/i.test(p.color ?? '')) o.color = this.col(p.color); o.icon = this.glyph(p.mark); } if (e.kind === 'bikeshare') { o.fill = p.capacity ? Math.min(1, (p.bikes ?? 0) / p.capacity) : 0; o.size = 7.5; } if (e.kind === 'station') { const c = this.col(/^#[0-9a-f]{6}$/i.test(p.color ?? '') ? p.color : '#3a3f45'); o.color = Math.min(c.r, c.g, c.b) > 0.6 ? this.col('#3a3f45') : c; o.size = p.lines?.length > 1 ? 9.5 : 8.5; } if (e.kind === 'venue') o.size = 8.5; if (e.kind === 'ev' || e.kind === 'art') o.size = 8; if (l.filled || l.hi) o.state = 2; put(e.id, e.lat, e.lon, l, o); if (Array.isArray(p.cone) && e.heading != null) { const c = this.col(l.color); fans.push({ lat: e.lat, lon: e.lon, heading: e.heading, len: +p.cone[0], wide: +p.cone[1], r: c.r, g: c.g, b: c.b }); } }
    for (const ev of this.live.events.values()) { if (!(++k & 31) && late()) { yield; go(); }
      if (!this.playback && ev.end && ev.end < t - 3600e3 && ev.basis === 'scheduled') continue; const l = layerOfEvent(ev); if (!l) continue; const live = this.isLive(ev, t), v = ev.props.venue ? venues.get(String(ev.props.venue)) : undefined, lat = ev.lat ?? v?.lat, lon = ev.lon ?? v?.lon;
      if (live && v) { const a = activeVenues.get(String(ev.props.venue)) ?? []; a.push(ev); activeVenues.set(String(ev.props.venue), a); if (l.on && ['sports', 'concert', 'theater', 'festival', 'fireworks'].includes(ev.kind) && a.length === 1) { const x = toX(v.lon), z = toZ(v.lat), cap = Number(v.props.capacity) || 1500; beamList.push({ x, z, y: this.en.city.height(x, z), c: this.col(ev.kind === 'sports' ? '#ffe2b0' : ev.kind === 'concert' ? '#e07ac0' : '#f0b070'), r: 22 + Math.sqrt(cap) * 0.55, h: 110 + Math.sqrt(cap) * 2.2 }); } }
      if (!l.on && ev.id !== this.selected) continue; const pth = (ev.props as any).path ?? (ev.props as any).polygon; if (pth && l.id !== 'weatheralerts' && (ev.id === this.selected || (!['marine', 'fireworks', 'community', 'port-call'].includes(ev.kind) && (!ev.start || ev.start < t + 3 * 3600e3)))) line(pth, this.col(l.color), 0.75); if (lat == null || lon == null) continue; if (['sports', 'concert', 'theater', 'film', 'museum', 'lecture', 'university', 'community', 'market', 'festival'].includes(ev.kind) && ev.start && (ev.start > t + 20 * 3600e3)) continue; put(ev.id, lat, lon, l, { ev, state: live || ev.severity >= 2 ? 1 : 0, size: live ? 11.5 : ev.severity >= 2 ? 11 : l.icon === 'dot' ? 6.5 : 9, far: ev.kind === 'elevator-outage' ? 1.5 : ev.kind === 'transit-alert' && ev.severity < 2 ? 2.4 : undefined });
    }
    const order = [...marks.values()].sort((a, b) => b.state - a.state), drawn = this.ribbons.changed(); let lines: THREE.BufferGeometry | null = null; if (drawn) for (const it = sheet(drawn, 0.75, 3); ; ) { const r = it.next(); if (r.done) { lines = r.value; break; } if (late()) { yield; go(); } }
    this.ripe = true; yield; this.ripe = false;
    // all of it is ready: from here on in one go
    for (const m of order) m.a = this.marks.get(m.id)?.a ?? 0;
    this.marks = marks; this.order = order; this.activeVenues = activeVenues; this.venues = venues; this.wayList = wayList; this.beamList = beamList; this.litKey = '?';
    this.fans.set(fans);
    this.paths.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('col', new THREE.Float32BufferAttribute(C, 4)); this.paths.geometry = g; this.paths.visible = P.length > 0;
    if (lines) { this.ways.geometry.dispose(); this.ways.geometry = lines; this.ways.visible = lines.index!.count > 0; } this.through.geometry = this.ways.geometry; 
    const M = new THREE.Matrix4(); this.beamList.slice(0, 160).forEach((b, i) => { M.makeScale(b.r, b.h, b.r).setPosition(b.x, b.y, b.z); this.beams.setMatrixAt(i, M); this.beams.setColorAt(i, b.c); }); this.beams.count = Math.min(160, this.beamList.length); this.beams.instanceMatrix.needsUpdate = true; if (this.beams.instanceColor) this.beams.instanceColor.needsUpdate = true;
  }
  /** May the marks be made anew now? News of the city waits the few seconds until the view has arrived, but not the city itself when it first comes: on a phone it then stood without marks for nine seconds more. */
  private due() { return this.soon || !this.order.length || !this.en.rig.flying || this.first(); }
  /** Has most of the city only just come in? */ private first() { return this.live.entities.size > this.had * 2; }
  /** how many things there were when the marks were last made */ private had = 0;
  private ahead: Walk<Entity> | null = null; private work: Generator<void, void, void> | null = null;
  private fans = new Fans();
  /** the camera views, once the map is close enough to show them */
  private showFans() {
    const m = this.en.mpp, a = m < 2 ? 1 : m > 4 ? 0 : (4 - m) / 2; this.coneMat.uniforms.uA.value = a; this.cones.visible = a > 0.01 && this.fans.count > 0; if (!this.cones.visible) return;
    const s = this.fans.shape((x, z) => this.en.city.height(x, z)); if (!s) return;
    this.cones.geometry.dispose(); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(s.pos, 3)); g.setAttribute('col', new THREE.BufferAttribute(s.col, 4)); this.cones.geometry = g;
  }
  private few: Mark[] = []; private fewAt = { of: null as Mark[] | null, x: 0, z: 0, mpp: 0, n: 0, sel: '' as string | null };
  /** The marks that may show in the next frames: there are many thousands, and most are far from showing. Picked anew four times a second, or sooner when the view has changed much; generous, as `update` decides. */
  private close(mpp: number, eye: THREE.Vector3): Mark[] {
    const w = this.fewAt, dist = this.en.rig.pose.dist, give = dist * 0.5 + 60, free = this.en.rig.free; if (w.of === this.order && ++w.n < 15 && w.sel === this.selected && Math.abs(mpp / w.mpp - 1) < 0.2 && Math.hypot(eye.x - w.x, eye.z - w.z) < give * 0.8) return this.few;
    this.fewAt = { of: this.order, x: eye.x, z: eye.z, mpp, n: 0, sel: this.selected }; const near = mpp * 0.75;
    return (this.few = this.order.filter((m) => { if (m.a > 0.01 || m.layer.hi || m.id === this.selected) return true; const reach = (m.reach ??= spread((m.far ?? m.layer.far) * (m.state === 1 ? 2.6 : 1), own(m.id))); return near < reach && (free || near * away(Math.max(0, Math.hypot(m.x - eye.x, m.z - eye.z) - give), dist) < reach); }));
  }
  update(dt: number) {
    if (this.ahead && (this.first() || this.ahead.step(this.en.rig.flying ? SLICE : 10))) this.ahead = null; /* making the marks finds the same places on the ground: with none to show yet, doing it beforehand only kept them waiting */ if (this.dirty && !this.ahead && !this.work && this.due()) this.work = this.rebuild(); if (this.work && (!this.ripe || this.en.turn()) && this.work.next().done) { this.work = null; if (!this.dirty) this.soon = false; } this.showFans();
    this.light(); { const cam = this.en.rig.cam, seen = through(cam.position.y - Math.max(0, this.en.city.height(cam.position.x, cam.position.z)), -cam.getWorldDirection(this.dir).y); showThrough(seen); this.through.material.uniforms.uFaint.value = 0.6 * seen; this.through.visible = this.ways.visible && seen > 0.01; }
    for (const m of [this.ways, this.through, this.lit]) (m.material as THREE.ShaderMaterial).uniforms.uMpp.value = this.en.mpp;
    const mpp = this.en.mpp, fr = this.en.frustum, p = new THREE.Vector3(), cam = this.en.rig.cam, W = this.en.wide, H = this.en.high; this.mat.uniforms.uRes.value.set(W, H); const A = this.geo.getAttribute('iPos') as THREE.InstancedBufferAttribute, B = this.geo.getAttribute('iCol') as THREE.InstancedBufferAttribute, I = this.geo.getAttribute('iInf') as THREE.InstancedBufferAttribute, sp = this.stem.geometry.getAttribute('position') as THREE.BufferAttribute, sc = this.stem.geometry.getAttribute('col') as THREE.BufferAttribute; let n = 0; this.shown.length = 0; const occ = new Map<number, Mark>();
    /* in a slanting view the middle of the picture says how near one is, but a place on the horizon is far off all the same */ const free = this.en.rig.free, sees = this.en.rig.sees, dist = this.en.rig.pose.dist, ex = cam.position.x, ez = cam.position.z; // the loop goes through thousands of marks in every frame: each thing is worked out once, and the distance without Math.hypot, which takes many times as long
    for (const m of this.close(mpp, cam.position)) {
      const reach = (m.reach ??= spread((m.far ?? m.layer.far) * (m.state === 1 ? 2.6 : 1), own(m.id))), hi = !!m.layer.hi, sel = m.id === this.selected; if (mpp >= reach && m.a <= 0.01 && !hi && !sel) continue; // most of them, in every frame: seen from too far away to show
      const far = hi ? Infinity : reach, x = m.x - ex, z = m.z - ez, gone = Math.sqrt(x * x + z * z), scale = free ? mpp : mpp * away(gone, dist), want = sel ? 1 : scale < far && (hi || !free || gone < sees) ? shows(scale, far) : 0; if (!want && m.a <= 0.01) continue; p.set(m.x, m.y, m.z); if (!fr.containsPoint(p)) { m.a = want; continue; }
      const hiSize = m.layer.hi ? 1.6 : 1;
      const big = m.id === this.selected || m.id === this.hover; let size = m.size * hiSize * (big ? 1.35 : 1) * (1 - 0.2 * Math.min(1, Math.max(0, mpp / far - 0.4) * 2.5)), lift = (size * 1.1 + 5) * mpp * m.lift; p.y += lift; const q = this.dir.copy(p).project(cam), sx = ((q.x + 1) / 2) * W, sy = ((1 - q.y) / 2) * H; const key = Math.round(sx / (size * 1.9)) * 4096 + Math.round(sy / (size * 1.9)); let a = want; const o = occ.get(key); if (o && !big) { a = 0; o.n++; } else { if (want > 0.3) occ.set(key, m); m.n = 1; } m.a += (a - m.a) * Math.min(1, dt * 8); if (m.a < 0.02 || n >= MAX) continue;
      A.setXYZW(n, p.x, p.y, p.z, size); B.setXYZW(n, m.color.r, m.color.g, m.color.b, m.a); I.setXYZW(n, m.icon, m.fill, big ? 1 : 0, m.state); sp.setXYZ(n * 2, m.x, m.y, m.z); sp.setXYZ(n * 2 + 1, p.x, p.y, p.z); sc.setXYZW(n * 2, m.color.r, m.color.g, m.color.b, 0); sc.setXYZW(n * 2 + 1, 0.9, 0.88, 0.84, m.a * 0.6); n++; (m as any).sx = sx; (m as any).sy = sy; if (m.a > 0.4) this.shown.push(m);
    }
    this.geo.instanceCount = n; for (const a of [A, B, I]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = n > 0; } sp.clearUpdateRanges(); sp.addUpdateRange(0, n * 6); sc.clearUpdateRanges(); sc.addUpdateRange(0, n * 8); sp.needsUpdate = sc.needsUpdate = n > 0; this.stem.geometry.setDrawRange(0, n * 2); this.beams.visible = this.beams.count > 0;
  }
  pick(x: number, y: number): Mark | null { let b: Mark | null = null, bd = 1e9; for (const m of this.shown) { const d = Math.hypot((m as any).sx - x, (m as any).sy - y); if (d < m.size * 1.35 && d < bd) { bd = d; b = m; } } return b; }
}
export const visibleLayers = () => LAYERS.filter((l) => l.on);
