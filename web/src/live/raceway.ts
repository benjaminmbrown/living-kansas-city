import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { COMMON_FRAG, COMMON_VERT, U } from '../engine/env.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import type { City } from '../../../shared/city.ts';
import { Batch, MODELS } from './models.ts';
import { doing, Race, type Car, type Crew } from './race.ts';

/**
 * A racetrack with a made-up race on it, for a city that names one (city.json "raceway"). The track is where the map says it is; the cars,
 * the crashes and the crews are invented (see race.ts), and the layer and every card say so. At night the cars have headlights and the track
 * its floodlights. Nothing runs while it is out of sight.
 */
type Setting = NonNullable<City['raceway']>;
/** metres per pixel beyond which the cars are too small to draw */
const FAR = 6, EVERY = 6, POLES = 26, PUFFS = 150;

/** The track as a smooth closed line, a point about every six metres. */
export class Oval {
  p: [number, number][]; len: number; private step: number;
  constructor(track: [number, number][]) {
    const q = track.map(([lat, lon]) => new THREE.Vector3(toX(lon), 0, toZ(lat))); if (q.length > 1 && q[0].distanceTo(q[q.length - 1]) < 1) q.pop();
    const c = new THREE.CatmullRomCurve3(q, true, 'centripetal'); c.arcLengthDivisions = q.length * 20; this.len = c.getLength(); const n = Math.round(this.len / EVERY); this.step = this.len / n; this.p = c.getSpacedPoints(n).slice(0, n).map((v) => [v.x, v.z]);
  }
  /** A point `s` metres along and `off` metres to the inside (left of the way round), with the way it runs there. */
  at(s: number, off: number): { x: number; z: number; tx: number; tz: number } {
    const n = this.p.length, f = (((s % this.len) + this.len) % this.len) / this.step, i = Math.floor(f) % n, t = f - Math.floor(f), P = (k: number) => this.p[(k + n) % n], a = P(i), b = P(i + 1), z = P(i - 1), c = P(i + 2);
    const tx = (b[0] - z[0]) * (1 - t) + (c[0] - a[0]) * t, tz = (b[1] - z[1]) * (1 - t) + (c[1] - a[1]) * t, L = Math.hypot(tx, tz) || 1; return { x: a[0] + (b[0] - a[0]) * t + (tz / L) * off, z: a[1] + (b[1] - a[1]) * t - (tx / L) * off, tx: tx / L, tz: tz / L };
  }
}

const LIFT = 1;
export class Raceway {
  group = new THREE.Group(); oval: Oval; race: Race; hover: string | null = null; selected: string | null = null; private batch = new Map<string, Batch>(); /** the cars and trucks as drawn */ seen: { m: Car | Crew; x: number; y: number; z: number }[] = []; private built = false; mid: [number, number]; private reach: number;
  private beams: THREE.InstancedMesh; private smoke: THREE.Points; private lamps: THREE.Points | null = null; private poles: { m: THREE.Matrix4 }[] = []; private puffs = Array.from({ length: PUFFS }, () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, t: 9, life: 1, size: 1, dark: 0 })); private next = 0; private owed = 0;
  private M = new THREE.Matrix4(); private Q = new THREE.Quaternion(); private E = new THREE.Euler(0, 0, 0, 'YXZ'); private V = new THREE.Vector3(); private S = new THREE.Vector3(); private C = new THREE.Color();
  constructor(private en: Engine, private set: Setting, private on: () => boolean) {
    this.oval = new Oval(set.track); this.race = new Race(this.oval.len, set.cars ?? 26); const xs = this.oval.p.map((p) => p[0]), zs = this.oval.p.map((p) => p[1]), box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)]; this.mid = [(box[0] + box[1]) / 2, (box[2] + box[3]) / 2]; this.reach = Math.hypot(box[1] - box[0], box[3] - box[2]) / 2;
    // the light a car throws ahead of itself
    const g = new THREE.PlaneGeometry(1, 1); g.rotateX(-Math.PI / 2); g.translate(0, 0, -0.5);
    this.beams = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: 'varying vec2 vU; void main(){ vU=vec2(position.x*2.,-position.z); gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.); gl_Position.z-=.0016*gl_Position.w; }', fragmentShader: 'precision highp float; uniform float uLamps; varying vec2 vU; void main(){ float w=.28+.6*max(0.,vU.y), x=abs(vU.x)/w; float a=exp(-x*x*2.)*smoothstep(0.,.06,vU.y)*pow(max(0.,1.-vU.y),1.6)*(1.-smoothstep(.8,1.,abs(vU.x))); gl_FragColor=vec4(vec3(1.,.93,.78)*a*uLamps*.75,1.); }' }), 64);
    this.beams.frustumCulled = false; this.beams.renderOrder = 7; this.beams.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.group.add(this.beams);
    const sg = new THREE.BufferGeometry(); for (const [k, n] of [['position', 3], ['look', 3]] as const) { const a = new THREE.BufferAttribute(new Float32Array(PUFFS * n), n); a.setUsage(THREE.DynamicDrawUsage); sg.setAttribute(k, a); }
    this.smoke = new THREE.Points(sg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...U }, vertexShader: 'attribute vec3 look; uniform vec2 uRes; varying vec2 vL; void main(){ vL=look.yz; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=max(2.,look.x*projectionMatrix[1][1]*uRes.y*.5/gl_Position.w); }', fragmentShader: 'precision highp float; uniform float uLamps; varying vec2 vL; void main(){ float d=length(gl_PointCoord*2.-1.); if(d>1.) discard; gl_FragColor=vec4(vec3(mix(.82,.12,vL.y))*(1.-uLamps*.5),pow(1.-d,1.3)*vL.x); }' }));
    this.smoke.frustumCulled = false; this.smoke.renderOrder = 46; this.group.add(this.smoke); this.group.visible = false; en.scene.add(this.group);
  }
  private y(x: number, z: number) { return Math.max(0, this.en.city.height(x, z)) + LIFT; }
  /** The track surface, its lines and its floodlights, once the ground under it is known. */
  private build() {
    this.built = true; const P: number[] = [], C: number[] = [], n = this.oval.p.length, w = (this.set.width ?? 18) / 2, cuts: [number, number, number[], number][] = [];
    const band = (a: number, b: number, col: number[], up = 0) => cuts.push([a, b, col, up]); const ASPHALT = [0.17, 0.17, 0.18], LINE = [0.85, 0.85, 0.82];
    for (let o = -w; o < w - 0.1; o += w / 2) band(o, o + w / 2, ASPHALT); band(w, w + 5, [0.24, 0.24, 0.24]); band(w + 5, w + 10, [0.22, 0.22, 0.23]); band(w - 0.6, w, LINE, 0.05); band(-w - 1, -w, [0.78, 0.78, 0.76], 0.05);
    for (const [a, b, col, up] of cuts) for (let i = 0; i < n; i++) { const v = ([[i, a], [i, b], [i + 1, a], [i + 1, a], [i, b], [i + 1, b]] as const).map(([k, o]) => { const q = this.oval.at((k * this.oval.len) / n, o); return [q.x, this.y(q.x, q.z) + up - 0.1, q.z]; }); for (const q of v) { P.push(...q); C.push(...col); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('col', new THREE.Float32BufferAttribute(C, 3));
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { ...U }, side: THREE.DoubleSide, /* not transparent: that is drawn after the cars, and from far off, where it is pulled forward most, it covered them */ depthWrite: false, vertexShader: COMMON_VERT + 'attribute vec3 col; varying vec3 vW,vC; void main(){ vC=col; vec4 p=modelMatrix*vec4(position,1.); vW=p.xyz; gl_Position=projectionMatrix*viewMatrix*p; gl_Position.z-=.0014*gl_Position.w; }', fragmentShader: COMMON_FRAG + 'varying vec3 vW,vC; void main(){ vec3 g=vC*(.88+.24*noise(vW.xz*.11)); float sh=shadowAt(vW,vec3(0.,1.,0.))*cloudShadow(vW); vec3 c=g*(uSunCol*(.12+.5*max(uSunDir.y,0.))*(.3+.7*sh)+uSkyCol*.75); c+=g*vec3(1.,.97,.9)*uLamps*.5; if(uXray>.01) c=mix(c,c*.3+vec3(.008,.016,.026),uXray); gl_FragColor=vec4(fog(c,vW,cameraPosition),1.); }' }));
    m.renderOrder = 1.5; g.computeBoundingSphere(); this.group.add(m);
    const L: number[] = []; for (let i = 0; i < POLES; i++) { const q = this.oval.at((i * this.oval.len) / POLES, w + 17), y = this.y(q.x, q.z) - LIFT; this.E.set(0, Math.atan2(-q.tx, -q.tz) + Math.PI / 2 + Math.PI, 0); this.poles.push({ m: new THREE.Matrix4().compose(new THREE.Vector3(q.x, y, q.z), new THREE.Quaternion().setFromEuler(this.E), new THREE.Vector3(1, 1, 1)) }); L.push(q.x + q.tz * -2, y + 30.8, q.z + q.tx * 2); /* just in front of the lamps, on the track side */ }
    const lg = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(L, 3));
    this.lamps = new THREE.Points(lg, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U }, vertexShader: 'uniform vec2 uRes; void main(){ gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); gl_PointSize=clamp(46.*projectionMatrix[1][1]*uRes.y*.5/gl_Position.w,8.,150.); }', fragmentShader: 'precision highp float; uniform float uLamps; void main(){ float d=length(gl_PointCoord*2.-1.); if(d>1.) discard; gl_FragColor=vec4(vec3(1.,.97,.9)*(pow(1.-d,3.)*.55+exp(-d*d*60.)*1.4)*uLamps,1.); }' })); this.lamps.frustumCulled = false; this.lamps.renderOrder = 47; this.group.add(this.lamps);
  }
  private b(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); return b; }
  /** Bigger from farther off, as the other vehicles are, but never so big that cars side by side overlap. */
  private get scale() { return Math.max(1, Math.min(2.5, (11 * this.en.mpp) / 5)); }
  update(dt: number) {
    const p = this.en.rig.pose, mpp = this.en.mpp, near = Math.hypot(p.x - this.mid[0], p.z - this.mid[1]) < this.reach + p.dist * 1.6, show = this.on() && mpp < FAR && near && !!this.en.city.heightData; this.group.visible = show; this.seen.length = 0; if (!show) { for (const b of this.batch.values()) b.flush(); return; } if (!this.built) this.build();
    for (let left = Math.min(dt, 0.1); left > 0; left -= 1 / 30) this.race.step(Math.min(left, 1 / 30));
    const k = this.scale, lit = U.uLamps.value > 0.02; let beams = 0;
    for (const m of this.race.all) {
      const q = this.oval.at(m.s, m.off), y = this.y(q.x, q.z), sel = m.id === this.selected ? 1 : m.id === this.hover ? 0.6 : 0; this.E.set(0, Math.atan2(-q.tx, -q.tz) + m.yaw, 0); this.Q.setFromEuler(this.E); this.S.setScalar(k * Math.max(0.01, m.show)); this.M.compose(this.V.set(q.x, y, q.z), this.Q, this.S); this.b(m.job).add(this.M, this.C.set(m.color).multiplyScalar(1 + U.uLamps.value * 2.6) /* under the floodlights */, m.seed, sel); this.seen.push({ m, x: q.x, y, z: q.z });
      if (lit && beams < 64 && !(m.job === 'racecar' && (m.state === 'wrecked' || m.state === 'towed'))) { const f = (MODELS[m.job].len / 2) * k; this.V.set(0, 0.1, -f).applyQuaternion(this.Q); this.V.x += q.x; this.V.y += y; this.V.z += q.z; this.S.set(9 * k, 1, 26 * k); this.M.compose(this.V, this.Q, this.S); this.beams.setMatrixAt(beams++, this.M); }
      if (m.job === 'racecar' && (m.state === 'spinning' || m.state === 'wrecked' && !this.race.crews.some((c) => c.job === 'firetruck' && c.state === 'working' && c.t > 6))) { this.owed += dt * (m.state === 'spinning' ? 26 : 6); while (this.owed > 1) { this.owed--; this.puff(q.x, y, q.z, m.state === 'wrecked' ? 1 : 0); } }
    }
    this.beams.count = beams; this.beams.visible = beams > 0; this.beams.instanceMatrix.needsUpdate = beams > 0; for (const q of this.poles) this.b('lightpole').add(q.m, this.C.set('#ffffff'), 0, 0); if (this.lamps) this.lamps.visible = lit; for (const b of this.batch.values()) b.flush(); this.drift(dt);
  }
  private puff(x: number, y: number, z: number, dark: number) { const p = this.puffs[this.next++ % PUFFS], r = () => Math.random() - 0.5; Object.assign(p, { x: x + r() * 3, y: y + 1, z: z + r() * 3, vx: 1.2 + r() * 1.5, vz: r() * 1.5, t: 0, life: dark ? 5 + Math.random() * 3 : 2.5 + Math.random() * 1.5, size: dark ? 5 : 6, dark: dark * (0.55 + Math.random() * 0.45) }); }
  private drift(dt: number) {
    const a = this.smoke.geometry.getAttribute('position') as THREE.BufferAttribute, l = this.smoke.geometry.getAttribute('look') as THREE.BufferAttribute; let n = 0;
    for (const p of this.puffs) { if (p.t >= p.life) continue; p.t += dt; const u = Math.min(1, p.t / p.life); p.x += p.vx * dt; p.z += p.vz * dt; p.y += dt * (p.dark ? 3.2 : 1.1); a.setXYZ(n, p.x, p.y, p.z); l.setXYZ(n++, p.size * (1 + u * 2.4), (1 - u) * 0.5 * Math.min(1, p.t * 5), p.dark); }
    a.needsUpdate = l.needsUpdate = n > 0; this.smoke.geometry.setDrawRange(0, n); this.smoke.visible = n > 0;
  }
  pos(id: string): THREE.Vector3 | null { const s = this.seen.find((q) => q.m.id === id); return s ? new THREE.Vector3(s.x, s.y, s.z) : null; }
  /** the nearest car or truck to a point on the screen */
  pick(px: number, py: number, w: number, h: number, r = 18): Car | Crew | null { let best: Car | Crew | null = null, bd = r * r; const v = this.V; for (const q of this.seen) { v.set(q.x, q.y + 1, q.z).project(this.en.rig.cam); const dx = ((v.x + 1) / 2) * w - px, dy = ((1 - v.y) / 2) * h - py, d = dx * dx + dy * dy; if (d < bd && v.z < 1) { bd = d; best = q.m; } } return best; }
  /** What a card says, read again each time it is shown. */
  rows(m: Car | Crew): [string, string][] { return [['At', this.set.name], ['Now', doing(m, this.race.green)], ['Real?', 'No. The cars, crashes and crews here are made up. This is not a real race.']]; }
}
