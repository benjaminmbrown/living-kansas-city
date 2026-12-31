import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { METRIC } from '../../../shared/units.ts';
import { Batch, MODELS } from './models.ts';

/**
 * Made-up freight trains on a city's real main lines, from a file it names (city.json "trains", see cities/kansas-city/bake/trains.py). They keep a timetable that
 * repeats, worked out so that no two are ever at the same point of the track, and it goes by the clock: everyone sees the same train at the
 * same place. What a train carries is drawn by lot from its number. Neither trains nor cards name a railroad.
 */
export interface TrainFile { asOf: string; /** seconds after which the timetable repeats */ period: number; /** steps of latitude, longitude (millionths), centimetres above the ground, and seconds from the start */ lines: number[][]; /** [line, seconds into the period at which it sets out, greatest length in metres] */ runs: [number, number, number][]; /** by line, the seconds at which the front comes to each road that crosses the track (tools/bake/horns.py) */ horns?: number[][] }
export type Kind = 'containers' | 'coal' | 'grain' | 'autos' | 'tank cars' | 'mixed freight';
export interface Car { model: string; /** metres behind the front of the train to the middle of the car */ back: number; color: string }
export interface Made { kind: Kind; cars: Car[]; engines: number; length: number }

const GAP = 1.1;
const PAINT: Record<string, string[]> = { diesel: ['#c9742e', '#c79a2c', '#8d2f2a', '#5f6a72'], stack: ['#a8452f', '#2f5f8a', '#d9d6cc', '#3f7d58', '#c98a2e', '#5a6470', '#8a3340', '#9fb4bf'], hopper: ['#b7b6ae', '#a3a6a4', '#c4bda6', '#8f9a9c'], coalcar: ['#8d9294', '#777c7f', '#6b5247'], tankcar: ['#26282a', '#2f3133', '#d8d8d2', '#3a3c3e'], boxcar: ['#7d3f2e', '#8a5a2c', '#5d6b57', '#3f5770', '#a49a86', '#6e3230'], autorack: ['#d5cba8', '#c4c7c6', '#b9a878'], gondola: ['#5d4a3f', '#3d4245', '#6c5a4d'] };
/** A steady lot from a number, 0 to 1. */
const lot = (n: number) => { let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** The train that makes a run: the same for everyone who asks. */
export function made(run: number, turn: number, most: number): Made {
  const seed = run * 7919 + turn * 104729, r = (k: number) => lot(seed + k * 31), kinds: Kind[] = ['containers', 'containers', 'coal', 'grain', 'mixed freight', 'mixed freight', 'autos', 'tank cars'], kind = kinds[Math.floor(r(1) * kinds.length)];
  const engines = most > 1500 ? 3 : 2, cars: Car[] = []; let at = 0; const house = PAINT.diesel[Math.floor(r(2) * 4)], fleet = Math.floor(r(3) * 4), goal = most * (0.72 + 0.28 * r(4));
  const put = (model: string, color: string) => { const l = MODELS[model].len; cars.push({ model, back: at + l / 2, color }); at += l + GAP; };
  for (let k = 0; k < engines; k++) put('diesel', house);
  for (let k = 0; ; k++) {
    const mix = r(100 + k), model = kind === 'containers' ? 'stack' : kind === 'coal' ? 'coalcar' : kind === 'grain' ? 'hopper' : kind === 'autos' ? 'autorack' : kind === 'tank cars' ? 'tankcar' : mix < 0.34 ? 'boxcar' : mix < 0.56 ? 'hopper' : mix < 0.76 ? 'tankcar' : mix < 0.92 ? 'gondola' : 'autorack';
    if (at + MODELS[model].len > goal) break; const p = PAINT[model]; put(model, kind === 'coal' || kind === 'tank cars' ? p[fleet % p.length] : p[Math.floor(r(5000 + k) * p.length)]);
  }
  return { kind, cars, engines, length: at - GAP };
}

export class Track {
  x: Float64Array; z: Float64Array; lift: Float32Array; s: Float64Array; t: Float64Array; n: number; len: number; time: number;
  constructor(d: number[]) {
    const n = (this.n = d.length / 4); this.x = new Float64Array(n); this.z = new Float64Array(n); this.lift = new Float32Array(n); this.s = new Float64Array(n); this.t = new Float64Array(n); let la = 0, lo = 0;
    for (let i = 0; i < n; i++) { la += d[i * 4]; lo += d[i * 4 + 1]; this.x[i] = toX(lo / 1e6); this.z[i] = toZ(la / 1e6); this.lift[i] = d[i * 4 + 2] / 100; this.t[i] = d[i * 4 + 3]; if (i) this.s[i] = this.s[i - 1] + Math.hypot(this.x[i] - this.x[i - 1], this.z[i] - this.z[i - 1]); }
    this.len = this.s[n - 1]; this.time = this.t[n - 1];
  }
  private find(a: Float64Array, v: number) { let lo = 0, hi = this.n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (a[m] <= v) lo = m; else hi = m; } return lo; }
  /** How far along the front is after so many seconds; it rolls on past the end until the last car is off the map. */
  along(t: number) { if (t >= this.time) return this.len + (t - this.time) * 12; const i = this.find(this.t, t); return this.s[i] + ((this.s[i + 1] - this.s[i]) * (t - this.t[i])) / (this.t[i + 1] - this.t[i] || 1); }
  at(s: number): [number, number, number] { const i = this.find(this.s, s), u = Math.min(1, Math.max(0, (s - this.s[i]) / (this.s[i + 1] - this.s[i] || 1))); return [this.x[i] + (this.x[i + 1] - this.x[i]) * u, this.z[i] + (this.z[i + 1] - this.z[i]) * u, this.lift[i] + (this.lift[i + 1] - this.lift[i]) * u]; }
}
export interface Run { id: string; run: number; line: number; /** metres the front has come */ head: number; speed: number; train: Made }

export interface Horn { id: string; own: number; x: number; /** over the ground */ y: number; z: number; /** m/s towards the listener */ near: number }
export interface Passing { id: string; what: 'engine' | 'wheels'; own: number; /** m/s */ v: number; x: number; /** over the ground */ y: number; z: number; d: number }
/** Two long, a short and a long one, the last until the front is on the road: when the horn sounds, in seconds before that. */
const SIGNAL = [[17, 12.8], [11.8, 7.6], [6.6, 5.4], [4.4, 0]];
export const signal = (t: number, roads: number[]): boolean => { const next = roads.find((r) => r > t); return next !== undefined && SIGNAL.some(([a, b]) => next - t <= a && next - t > b); };
/** Every train that is out at a moment, in seconds since 1970. */
export class Timetable {
  tracks: Track[]; private made = new Map<string, Made>();
  constructor(public file: TrainFile) { this.tracks = file.lines.map((l) => new Track(l)); }
  /** The trains that sound the horn at a moment within reach of a spot. The sound is where the front of the train is drawn: a horn that comes late, as it would, seems to come from bare track behind it. */
  blowing(now: number, x: number, z: number, reach: number): Horn[] {
    const list: Horn[] = [], P = this.file.period; if (!this.file.horns) return list;
    this.file.runs.forEach(([line, at], run) => { const tr = this.tracks[line], roads = this.file.horns![line] ?? []; for (let t = now - at - Math.floor((now - at) / P) * P; t < tr.time; t += P) {
      const was = (sec: number) => { const [a, b, c] = tr.at(tr.along(Math.max(0, sec))); return { x: a, y: c, z: b, d: Math.hypot(a - x, b - z) }; }; if (!signal(t, roads)) continue; const q = was(t); if (q.d > reach) continue;
      const next = was(t + 1); list.push({ id: `${run}`, own: lot(run * 31 + 5), x: q.x, y: q.y, z: q.z, near: q.d - next.d });
    } }); return list;
  }
  /** What else is heard of the trains near a spot: the engine at the front, and the wheels of whichever car is nearest. */
  passing(now: number, x: number, z: number, reach: number): Passing[] {
    const list: Passing[] = []; for (const r of this.out(now)) {
      const tr = this.tracks[r.line], from = Math.max(0, r.head - r.train.length), to = Math.min(tr.len, r.head), spot = (s: number) => { const [a, b, c] = tr.at(s); return { x: a, y: c, z: b, d: Math.hypot(a - x, b - z) }; }; if (to <= from) continue;
      const front = spot(to); if (r.head <= tr.len && front.d < reach) list.push({ id: r.id, what: 'engine', own: lot(r.run * 31 + 5), v: r.speed, ...front });
      let best = front; for (let s = from; s < to; s += 25) { const q = spot(s); if (q.d < best.d) best = q; } if (best.d < reach) list.push({ id: r.id, what: 'wheels', own: lot(r.run * 31 + 9), v: r.speed, ...best });
    } return list;
  }
  out(now: number): Run[] {
    const list: Run[] = [], P = this.file.period, seen = new Set<string>();
    this.file.runs.forEach(([line, at, most], run) => { const tr = this.tracks[line]; for (let turn = Math.floor((now - at) / P); ; turn--) { const t = now - at - turn * P; if (t > tr.time + most / 12) break; const id = `${run}:${turn}`, head = tr.along(t); let m = this.made.get(id); if (!m) this.made.set(id, (m = made(run, turn, most))); seen.add(id); if (head - m.length < tr.len) list.push({ id, run, line, head, speed: tr.along(t + 1) - head, train: m }); } });
    for (const id of this.made.keys()) if (!seen.has(id)) this.made.delete(id); return list;
  }
}

/** metres per pixel beyond which a train is too small to draw, and up to which its cars are drawn part by part */
const FAR = 16, NEAR = 1.4;
export class Trains {
  group = new THREE.Group(); hover: string | null = null; selected: string | null = null; private table: Timetable | null = null; private batch = new Map<string, Batch>(); private runs: Run[] = []; private drawn = ''; private due = 0; private seen: { id: string; x: number; y: number; z: number }[] = [];
  private lamps: THREE.Points; private beams: THREE.InstancedMesh; private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(); private C = new THREE.Color();
  constructor(private en: Engine, private on: () => boolean, /** the time to show, in ms: now, or the moment played back */ private clock: () => number) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(600), 3)); g.setAttribute('red', new THREE.Float32BufferAttribute(new Float32Array(200), 1));
    this.lamps = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: 'attribute float red; uniform vec2 uRes; varying float vR; void main(){ vR=red; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=clamp((red>.5?7.:16.)*projectionMatrix[1][1]*uRes.y*.5/gl_Position.w,red>.5?7.:10.,red>.5?40.:90.); }', fragmentShader: 'precision highp float; uniform float uLamps; varying float vR; void main(){ float d=length(gl_PointCoord*2.-1.); if(d>1.) discard; float a=pow(1.-d,3.)*.6+exp(-d*d*45.)*1.6; gl_FragColor=vec4((vR>.5?vec3(1.,.06,.03):vec3(1.,.96,.84))*a*(.12+.88*uLamps),1.); }' }));
    this.lamps.frustumCulled = false; this.lamps.renderOrder = 47; this.group.add(this.lamps);
    const q = new THREE.PlaneGeometry(1, 1); q.rotateX(-Math.PI / 2); q.translate(0, 0, -0.5);
    this.beams = new THREE.InstancedMesh(q, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: 'varying vec2 vU; void main(){ vU=vec2(position.x*2.,-position.z); gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); gl_Position.z-=.0016*gl_Position.w; }', fragmentShader: 'precision highp float; uniform float uLamps; varying vec2 vU; void main(){ float w=.16+.7*max(0.,vU.y), x=abs(vU.x)/w; gl_FragColor=vec4(vec3(1.,.95,.82)*exp(-x*x*2.)*smoothstep(0.,.05,vU.y)*pow(max(0.,1.-vU.y),1.5)*(1.-smoothstep(.8,1.,abs(vU.x)))*uLamps*.8,1.); }' }), 100);
    this.beams.frustumCulled = false; this.beams.renderOrder = 12; this.group.add(this.beams); this.group.visible = false; en.scene.add(this.group);
  }
  private heard = { at: 0, now: 0 };
  /** What is heard of the trains at a spot; nothing while time stands still or runs fast, or no trains are drawn. */
  sounds(x: number, z: number): { horns: Horn[]; passing: Passing[] } { const now = this.clock(), at = performance.now(), h = this.heard, pace = (now - h.now) / Math.max(1, at - h.at); this.heard = { at, now }; return !this.table || !this.group.visible || pace < 0.5 || pace > 2 ? { horns: [], passing: [] } : { horns: this.table.blowing(now / 1000, x, z, 6000), passing: this.table.passing(now / 1000, x, z, 1500) }; }
  load(f: TrainFile) { this.table = new Timetable(f); }
  private b(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); return b; }
  private from = { x: 0, z: 0, dist: 1 };
  update() {
    // from afar a train takes a second to cover a pixel, so they are worked out again only ten times a second, or when the view has moved far: they stand on the map, not on the screen
    const q = this.en.rig.pose, view = [this.hover, this.selected, this.on(), !!this.table, !!this.en.city.heightData, U.uLamps.value > 0.02].join(), ms = performance.now(), w = this.from; if (this.en.mpp > 2 && view === this.drawn && ms < this.due && Math.hypot(q.x - w.x, q.z - w.z) < w.dist * 0.4 + 300 && Math.abs(q.dist / w.dist - 1) < 0.1) return; this.drawn = view; this.due = ms + 100; this.from = { x: q.x, z: q.z, dist: q.dist };
    const T = this.table, mpp = this.en.mpp, show = !!T && this.on() && mpp < FAR && !!this.en.city.heightData; this.group.visible = show; this.seen.length = 0; this.runs = T && this.on() ? T.out(this.clock() / 1000) : [];
    if (!show) { for (const b of this.batch.values()) b.flush(); return; }
    const p = this.en.rig.pose, reach = p.dist * 1.7 + 1500, wide = Math.min(4, Math.max(1, mpp * 0.75)), city = this.en.city, plain = mpp > NEAR * this.en.city.more, /* from afar, a few cars as one piece */ step = mpp > 9 ? 8 : mpp > 4 ? 4 : 1, P = this.lamps.geometry.getAttribute('position') as THREE.BufferAttribute, R = this.lamps.geometry.getAttribute('red') as THREE.BufferAttribute; let n = 0, beams = 0;
    for (const r of this.runs) {
      const tr = T!.tracks[r.line], sel = r.id === this.selected ? 1 : r.id === this.hover ? 0.6 : 0, last = r.train.cars.length - 1;
      for (let k = 0; k <= last; k = k === last ? k + 1 : Math.min(last, k + step)) {
        const c = r.train.cars[k], s = r.head - c.back, L = MODELS[c.model].len; if (s < 0 || s > tr.len) continue;
        const [ax, az, al] = tr.at(Math.min(tr.len, s + L * 0.35)); if (Math.abs(ax - p.x) > reach || Math.abs(az - p.z) > reach) { if (k < last - 8) k += 4; continue; }
        const [bx, bz, bl] = tr.at(Math.max(0, s - L * 0.35)), ay = city.height(ax, az) + al, by = city.height(bx, bz) + bl, x = (ax + bx) / 2, y = (ay + by) / 2, z = (az + bz) / 2, run = Math.hypot(ax - bx, az - bz) || 1;
        this.E.set(Math.atan2(ay - by, run), Math.atan2(-(ax - bx), -(az - bz)), 0); this.Q.setFromEuler(this.E); this.M.compose(this.V.set(x, y, z), this.Q, this.S.set(wide, 1 + (wide - 1) * 0.6, plain ? (L + GAP * 0.6) * (k === last ? 1 : step) : 1));
        this.b(plain ? 'railbox' : c.model).add(this.M, this.C.set(c.color).multiplyScalar(0.82), k, sel); this.seen.push({ id: r.id, x, y, z });
        if ((k === 0 || k === last) && n < 200) { const f = k ? -L / 2 - 0.2 : L / 2 + 0.3; P.setXYZ(n, x + ((ax - bx) / run) * f, y + (k ? 1.6 : 3.9) * (1 + (wide - 1) * 0.6), z + ((az - bz) / run) * f); R.setX(n++, k ? 1 : 0); }
        if (k === 0 && beams < 100 && U.uLamps.value > 0.02 && mpp < 5) { this.V.set(0, 0.5, -L / 2).applyQuaternion(this.Q); this.V.x += x; this.V.y += y; this.V.z += z; this.M.compose(this.V, this.Q, this.S.set(26 * wide, 1, 110)); this.beams.setMatrixAt(beams++, this.M); }
      }
    }
    P.needsUpdate = R.needsUpdate = true; this.lamps.geometry.setDrawRange(0, n); this.beams.count = beams; this.beams.visible = beams > 0; this.beams.instanceMatrix.needsUpdate = beams > 0; for (const b of this.batch.values()) b.flush();
  }
  find(id: string) { return this.runs.find((r) => r.id === id) ?? null; }
  /** where the front of a train is, for the view to follow; null once it has left the map */
  pos(id: string): THREE.Vector3 | null { const r = this.find(id); if (!r) return null; const tr = this.table!.tracks[r.line]; if (r.head > tr.len) return null; const [x, z, l] = tr.at(r.head - 12); return new THREE.Vector3(x, this.en.city.height(x, z) + l, z); }
  pick(px: number, py: number, w: number, h: number, r = 13): string | null { if (!this.group.visible) return null; let best: string | null = null, bd = r * r; const v = this.V; for (const q of this.seen) { v.set(q.x, q.y + 2, q.z).project(this.en.rig.cam); const dx = ((v.x + 1) / 2) * w - px, dy = ((1 - v.y) / 2) * h - py, d = dx * dx + dy * dy; if (d < bd && v.z < 1) { bd = d; best = q.id; } } return best; }
  /** What a card says, read again each time it is shown. */
  rows(id: string): [string, string][] {
    const r = this.find(id); if (!r) return [['Now', 'It has left the map']]; const m = r.train, tr = this.table!.tracks[r.line], [ax, az] = tr.at(Math.min(tr.len, r.head)), [bx, bz] = tr.at(Math.min(tr.len, r.head) - 60), way = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round(((Math.atan2(ax - bx, -(az - bz)) * 180) / Math.PI + 360) / 45) % 8];
    return [['Carrying', m.kind[0].toUpperCase() + m.kind.slice(1)], ['Train', `${m.engines} locomotives and ${m.cars.length - m.engines} cars`], ['Length', METRIC ? `${(m.length / 1000).toFixed(1)} km` : `${Math.round((m.length * 3.28084) / 100) * 100} ft`.replace(/\B(?=(\d{3})+(?!\d))/g, ',')], ['Now', `Heading ${way} at ${METRIC ? `${Math.round(r.speed * 3.6)} km/h` : `${Math.round(r.speed * 2.23694)} mph`}`], ['Real?', 'No. The track is real, but the train and its timetable are made up. We have no live source for freight trains.']];
  }
  /** the timetable and the trains that are out, while they are shown */
  get out() { return this.table && this.on() ? { table: this.table, runs: this.runs } : null; }
  get asOf() { return this.table?.file.asOf ?? null; }
}
