import * as THREE from 'three';
import { CITY } from '../../../shared/city.ts';
import { toX, toZ } from '../../../shared/geo.ts';

export interface Pose { x: number; z: number; dist: number; az: number; tilt: number }
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
/** How far the view can be moved: the city's bounds from city.json, in scene metres (north is -z), with 3 km to spare so the edge can be looked at. */
const EDGE = 3000;
export const PAN = { x0: toX(CITY.bounds.west) - EDGE, x1: toX(CITY.bounds.east) + EDGE, z0: toZ(CITY.bounds.north) - EDGE, z1: toZ(CITY.bounds.south) + EDGE };
/** metres: as near as the view comes to what it looks at */ export const NEAREST = 25;
/** The lens: long over the city, wide for looking around. WIDER is how much closer the eye stands with the wide one for the same picture. */
const LONG = 20, WIDE = 55, tan = (deg: number) => Math.tan((deg * Math.PI) / 360), WIDER = tan(WIDE) / tan(LONG);
const /** the eye's height at least, over the ground */ EYE = 1.7, /** and at most */ SKY = 6000, /** degrees up or down */ UP = 80;
/** The flattest view, in degrees above the horizon: almost level from near, steeper from far out, where a level one would look past the city's edge. */
export const lowest = (dist: number) => 2 + 10 * clamp((dist - 3000) / 9000, 0, 1);
/** Free look: where the eye is, and which way it looks (pitch: degrees above the horizon). */
interface Eye { x: number; y: number; z: number; az: number; pitch: number }
const turn = (az: number) => Math.round(((az % 360) + 360) % 360) % 360;
/** A view as an address has it: x, z, distance, bearing and tilt, and after them, when looking around, where the eye is: x, z, height over the ground and pitch. */
export interface View { pose: Pose; eye: { x: number; z: number; over: number; pitch: number } | null }
export function readView(s: string): View | null {
  const v = s.split(','), n = v.map(Number); if ((v.length !== 5 && v.length !== 9) || v.some((q, i) => q === '' || !Number.isFinite(n[i])) || n[2] <= 0) return null;
  return { pose: { x: n[0], z: n[1], dist: n[2], az: n[3], tilt: n[4] }, eye: v.length === 9 ? { x: n[5], z: n[6], over: n[7], pitch: n[8] } : null };
}
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

/** Long-lens orbit camera: the narrow field of view gives the miniature, near-isometric look. */
export class CameraRig {
  cam = new THREE.PerspectiveCamera(20, 1, 10, 200000);
  /** az: compass bearing the camera looks toward; tilt: degrees above the horizon */
  pose: Pose = { x: 900, z: -300, dist: 6400, az: 318, tilt: 42 };
  goal: Pose = { ...this.pose };
  /** how far out a visitor can zoom; a flight may go farther, and then the way back starts from there */ private get most() { return Math.max(130000, this.goal.dist); }
  /** set while looking around from one spot, instead of circling a point on the ground */ private eye: Eye | null = null; private aim: Eye | null = null;
  /** carried along by something, such as a walk through the streets: where the eye is, a moment later, or nothing when it is over. A visitor can only look around. */ private ride: ((dt: number) => { x: number; y: number; z: number; az: number } | null) | null = null; private turned = { az: 0, pitch: -3 }; private aboard = { x: 0, y: 0, z: 0, az: 0, pitch: 0, k: 0 }; onRideOver: (() => void) | null = null;
  onFree: ((on: boolean) => void) | null = null;
  focus = new THREE.Vector3(); private focusY = 10;
  follow: (() => THREE.Vector3 | null) | null = null;
  /** told how the visitor moves the view: drag, turn, wheel, pinch, keys or look */ onWay: ((how: string) => void) | null = null;
  onUser: (() => void) | null = null; onFollowLost: (() => void) | null = null;
  private fly: { a: Pose; b: Pose; t: number; T: number; hop: number } | null = null;
  private ptr = new Map<number, { x: number; y: number }>(); private mode: 'pan' | 'rot' | null = null; private grab: THREE.Vector3 | null = null; private pinch = 0; private pinchAng = 0; private vel = { x: 0, z: 0 }; private moved = 0;
  private keys = new Set<string>(); drift = 0; private turning = 0; /** looks at a point so many metres over the ground, until the next flight or the next touch */ rise = 0; private risen = 0; private followBlend = 0;
  constructor(private el: HTMLElement, private groundAt: (r: THREE.Ray, o?: THREE.Vector3) => THREE.Vector3 | null, private h: (x: number, z: number) => number) {
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId); this.ptr.set(e.pointerId, { x: e.clientX, y: e.clientY }); this.moved = 0; this.vel.x = this.vel.z = 0;
      if (this.ptr.size === 1) { this.mode = e.button === 2 || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.button === 1 ? 'rot' : 'pan'; this.grab = this.rayGround(e.clientX, e.clientY); } else { this.mode = null; const [a, b] = [...this.ptr.values()]; this.pinch = Math.hypot(a.x - b.x, a.y - b.y); this.pinchAng = Math.atan2(b.y - a.y, b.x - a.x); }
    });
    el.addEventListener('pointermove', (e) => {
      const p = this.ptr.get(e.pointerId); if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; this.moved += Math.abs(dx) + Math.abs(dy);
      if (this.ride && this.ptr.size > 1) return;
      if (this.ptr.size === 2) { this.onWay?.('pinch');
        p.x = e.clientX; p.y = e.clientY; const [a, b] = [...this.ptr.values()], d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x); this.user();
        if (this.aim) { if (this.pinch > 0) this.step((d - this.pinch) * 0.012, -dx * 0.004, dy * 0.004); this.pinch = d; this.pinchAng = ang; return; }
        if (this.pinch > 0) this.goal.dist = clamp(this.goal.dist * (this.pinch / Math.max(d, 1)), NEAREST, this.most); let da = ang - this.pinchAng; if (da > Math.PI) da -= 2 * Math.PI; if (da < -Math.PI) da += 2 * Math.PI; this.goal.az -= (da * 180) / Math.PI; this.goal.tilt = clamp(this.goal.tilt + dy * 0.06, lowest(this.goal.dist), 89); this.pinch = d; this.pinchAng = ang; return;
      }
      if (this.moved < 4) return; p.x = e.clientX; p.y = e.clientY; this.onWay?.(this.ride || this.aim ? 'look' : this.mode === 'rot' ? 'turn' : 'drag');
      if (this.ride) { this.user(); const k = (1.3 * this.cam.fov) / Math.max(1, this.el.clientHeight); this.turned.az -= dx * k; this.turned.pitch = clamp(this.turned.pitch + dy * k, -75, UP); return; }
      if (this.aim) { this.user(); const k = (1.3 * this.cam.fov) / Math.max(1, this.el.clientHeight); this.aim.az -= dx * k; this.aim.pitch = clamp(this.aim.pitch + dy * k, -89, UP); return; }
      if (this.mode === 'rot') { this.user(true); this.goal.az -= dx * 0.28; this.goal.tilt = clamp(this.goal.tilt + dy * 0.2, lowest(this.goal.dist), 89); }
      else if (this.mode === 'pan') { this.user(); const g = this.rayGround(e.clientX, e.clientY); if (g && this.grab) { let mx = this.grab.x - g.x, mz = this.grab.z - g.z; /* near the horizon a pixel is a long way */ const far = Math.hypot(mx, mz) / (this.goal.dist * 0.3); if (far > 1) { mx /= far; mz /= far; } this.goal.x += mx; this.goal.z += mz; this.pose.x += mx; this.pose.z += mz; this.vel.x = this.vel.x * 0.6 + mx * 0.4; this.vel.z = this.vel.z * 0.6 + mz * 0.4; this.place(); } else this.grab = g; }
    });
    const up = (e: PointerEvent) => { if (this.ptr.delete(e.pointerId) && this.mode === 'pan' && this.moved > 4 && !this.aim) { this.goal.x += this.vel.x * 7; this.goal.z += this.vel.z * 7; } this.mode = null; if (this.ptr.size === 1) { const [p] = this.ptr.values(); this.mode = 'pan'; this.grab = this.rayGround(p.x, p.y); } };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('contextmenu', (e) => e.preventDefault());
    el.addEventListener('wheel', (e) => {
      e.preventDefault(); if (this.ride) return; this.onWay?.('wheel'); if (this.aim) { this.user(); this.step(-clamp(e.deltaY * (e.deltaMode ? 18 : 1), -240, 240) * (e.ctrlKey ? 0.012 : 0.0035), 0, 0); return; } this.user(true); const k = Math.exp(clamp(e.deltaY * (e.deltaMode ? 18 : 1), -240, 240) * (e.ctrlKey ? 0.006 : 0.0016)), nd = clamp(this.goal.dist * k, NEAREST, this.most), f = nd / this.goal.dist;
      if (!this.follow) { const g = this.rayGround(e.clientX, e.clientY); if (g && g.distanceTo(this.focus) < this.goal.dist * 1.5) { this.goal.x += (g.x - this.goal.x) * (1 - f); this.goal.z += (g.z - this.goal.z) * (1 - f); } } this.goal.dist = nd;
    }, { passive: false });
    addEventListener('keydown', (e) => { if ((e.target as HTMLElement).closest?.('input,textarea')) return; if (!e.metaKey && !e.ctrlKey) { this.keys.add(e.key.toLowerCase()); if (/^([wasdqerf]|arrow\w+)$/i.test(e.key)) this.onWay?.('keys'); } }); addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase())); addEventListener('blur', () => this.keys.clear());
  }
  get wasDrag() { return this.moved > 6; }
  get free() { return !!this.aim; }
  /** The ground the view reaches to, for what is worth loading: far off when looking around, as the horizon is in the picture. */
  get reach() { const e = this.eye; if (!e) return this.focus; const a = (e.az * Math.PI) / 180, far = clamp(this.over(e) * 20, 900, 3000); return this.far.set(e.x + Math.sin(a) * far, 0, e.z - Math.cos(a) * far); } private far = new THREE.Vector3();
  /** metres from the eye within which names and symbols are shown; from a street, only that street's, and in a flat view not all those that would stand in a heap on the horizon */
  get sees() { return this.eye ? clamp(this.over(this.eye) * 14, 300, 4000) : this.pose.tilt < 12 ? this.pose.dist * (4 + 1.2 * Math.max(0, this.pose.tilt - 2)) + 300 : Infinity; }
  /** This view for an address. `plain` leaves the eye out. */
  address(plain = false) { const g = this.goal, e = this.aim, s = [g.x, g.z, g.dist].map((v) => v.toFixed(0)).concat(String(turn(g.az)), g.tilt.toFixed(0)); if (e && !plain) s.push(e.x.toFixed(0), e.z.toFixed(0), this.over(e).toFixed(1), e.pitch.toFixed(0)); return s.join().replace(/-0(?=,|$)/g, '0'); }
  /** Stand where an address says. The land may still be on its way, so the height is kept to it for the first seconds. */
  stand(v: View) { this.snap(v.pose); if (!v.eye) return; this.look(true); const y = Math.max(0, this.h(v.eye.x, v.eye.z)) + v.eye.over, e = { x: v.eye.x, y, z: v.eye.z, az: v.pose.az, pitch: clamp(v.eye.pitch, -89, UP) }; this.keep(e); this.aim = e; this.eye = { ...e }; this.cam.fov = WIDE; }
  private over(e: Eye) { return Math.max(EYE, e.y - Math.max(0, this.h(e.x, e.z))); }
  /** Look around from where the camera is, or go back to circling what is in the middle of the picture, which keeps its size. */
  look(on: boolean) {
    if (!on && this.ride) { this.ride = null; this.onRideOver?.(); } if (on === this.free) return; this.fly = null; this.keys.clear(); this.vel.x = this.vel.z = 0;
    if (on) {
      this.user(); const p = this.pose, c = this.cam.position, f = this.focus, k = 1 / WIDER; this.eye = { x: c.x, y: c.y, z: c.z, az: p.az, pitch: -p.tilt };
      this.aim = { x: f.x + (c.x - f.x) * k, y: f.y + (c.y - f.y) * k, z: f.z + (c.z - f.z) * k, az: p.az, pitch: -p.tilt };
    } else { this.eye = this.aim = null; const p = this.pose, g = this.goal; Object.assign(g, p); g.dist = clamp(p.dist * WIDER, NEAREST, this.most); g.tilt = clamp(p.tilt, lowest(g.dist), 89); }
    this.onFree?.(on);
  }
  /** Move the eye: along the view, to the right and up, by so many of its heights over the ground. */
  private step(on: number, right: number, up: number, flat = false) {
    const e = this.aim; if (!e) return; const s = this.over(e) + 6, a = (e.az * Math.PI) / 180, t = flat ? 0 : (e.pitch * Math.PI) / 180;
    e.x += (Math.sin(a) * Math.cos(t) * on + Math.cos(a) * right) * s; e.z += (-Math.cos(a) * Math.cos(t) * on + Math.sin(a) * right) * s; e.y += (Math.sin(t) * on + up) * s; this.keep(e);
  }
  private keep(e: Eye) { e.x = clamp(e.x, PAN.x0, PAN.x1); e.z = clamp(e.z, PAN.z0, PAN.z1); const g = Math.max(0, this.h(e.x, e.z)); e.y = clamp(e.y, g + EYE, g + SKY); }
  /** Go toward a spot on the ground, stopping short of it. */
  near(x: number, z: number) { const e = this.aim; if (!e || this.ride) return; e.x += (x - e.x) * 0.7; e.z += (z - e.z) * 0.7; e.y -= (this.over(e) - EYE) * 0.6; this.keep(e); }
  /** Be carried along, from where the camera is; see `ride`. */
  board(r: NonNullable<CameraRig['ride']>) { this.look(true); const e = this.eye!; this.ride = r; this.turned = { az: 0, pitch: -3 }; this.aboard = { x: e.x, y: e.y, z: e.z, az: e.az, pitch: e.pitch, k: 0 }; }
  /** Look where the way goes again. */ ahead() { this.turned = { az: 0, pitch: -3 }; }
  get riding() { return !!this.ride; }
  private carried(dt: number) {
    const e = this.eye!, r = this.ride!(dt), a = this.aboard; if (!r) { this.ride = null; this.onRideOver?.(); return; } a.k = Math.min(1, a.k + dt / 2.6); const k = ease(a.k), L = (p: number, q: number) => p + (q - p) * k, by = (((r.az + this.turned.az - (a.k < 1 ? a.az : e.az)) % 360) + 540) % 360 - 180;
    e.x = L(a.x, r.x); e.y = L(a.y, r.y); e.z = L(a.z, r.z); e.az = a.k < 1 ? a.az + by * k : e.az + by * (1 - Math.exp(-dt * 9)); e.pitch = a.k < 1 ? L(a.pitch, this.turned.pitch) : e.pitch + (this.turned.pitch - e.pitch) * (1 - Math.exp(-dt * 12)); Object.assign(this.aim!, e);
  }
  private around(dt: number) {
    if (this.ride) this.carried(dt); const e = this.eye!, g = this.aim!, K = (...k: string[]) => (k.some((n) => this.keys.has(n)) ? 1 : 0);
    if (this.keys.size && !this.ride) {
      const s = dt * (K('shift') ? 3.2 : 0.8), on = K('w', 'arrowup') - K('s', 'arrowdown'), rt = K('d', 'arrowright') - K('a', 'arrowleft'), up = K(' ') - K('c'), zo = K('=', '+') - K('-', '_');
      if (on || rt || up) { this.user(); this.step(on * s, rt * s, up * s, true); } if (zo) { this.user(); this.step(zo * s, 0, 0); }
      const ro = K('q') - K('e'), ti = K('r') - K('f'); if (ro || ti) { this.user(); g.az += ro * 55 * dt; g.pitch = clamp(g.pitch - ti * 34 * dt, -89, UP); }
    }
    if (!this.ride) { const k = 1 - Math.exp(-dt * 7), t = 1 - Math.exp(-dt * 16); e.x += (g.x - e.x) * k; e.y += (g.y - e.y) * k; e.z += (g.z - e.z) * k; e.az += (g.az - e.az) * t; e.pitch += (g.pitch - e.pitch) * t; this.keep(e); }
    // everything else goes by a point looked at and how far it is: the ground in the middle of the picture, or a spot ahead when that is sky
    const p = this.pose, a = (e.az * Math.PI) / 180, q = (e.pitch * Math.PI) / 180; p.dist = clamp(this.over(e) / Math.max(0.12, Math.sin(-q)), 120, SKY); p.az = e.az; p.tilt = -e.pitch;
    p.x = e.x + Math.sin(a) * Math.cos(q) * p.dist; p.z = e.z - Math.cos(a) * Math.cos(q) * p.dist; this.focusY = e.y + Math.sin(q) * p.dist; Object.assign(this.goal, p, { tilt: clamp(p.tilt, lowest(p.dist * WIDER), 89), dist: clamp(p.dist * WIDER, NEAREST, 130000) });
  }
  private user(keepFollow = false) { this.fly = null; this.drift = this.turning = this.rise = 0; if (!keepFollow && this.follow) { this.follow = null; this.onFollowLost?.(); } this.onUser?.(); }
  ray(cx: number, cy: number) { const r = this.el.getBoundingClientRect(), v = new THREE.Vector2(((cx - r.left) / r.width) * 2 - 1, -((cy - r.top) / r.height) * 2 + 1), rc = new THREE.Raycaster(); rc.setFromCamera(v, this.cam); return rc.ray; }
  private rayGround(cx: number, cy: number) { return this.groundAt(this.ray(cx, cy), new THREE.Vector3()); }
  flyTo(p: Partial<Pose>, T?: number) {
    this.look(false); const a = { ...this.pose }, b = { ...this.goal, ...p }; b.az = a.az + ((((b.az - a.az) % 360) + 540) % 360) - 180; const d = Math.hypot(b.x - a.x, b.z - a.z), hop = Math.max(0, d * 1.1 - Math.max(a.dist, b.dist)) * 0.8;
    this.follow = null; this.rise = 0; this.fly = { a, b, t: 0, T: T ?? clamp(0.9 + Math.log10(1 + d / 400) * 0.9, 0.9, 4), hop }; this.goal = { ...b };
  }
  /** Is the view on its way to somewhere? */ get flying() { return !!this.fly; }
  startFollow(fn: () => THREE.Vector3 | null) { this.look(false); this.follow = fn; this.fly = null; this.followBlend = 0; }
  snap(p: Partial<Pose>) { this.look(false); Object.assign(this.pose, p); Object.assign(this.goal, p); this.fly = null; }
  private place() {
    const p = this.pose, t = (p.tilt * Math.PI) / 180, a = (p.az * Math.PI) / 180; this.focus.set(p.x, this.focusY, p.z);
    this.cam.position.set(p.x - Math.sin(a) * Math.cos(t) * p.dist, this.focusY + Math.sin(t) * p.dist, p.z + Math.cos(a) * Math.cos(t) * p.dist); this.cam.up.set(0, 1, 0);
    if (!this.eye) { const c = this.cam.position; c.y = Math.max(c.y, this.h(c.x, c.z) + EYE); } // a flat view over a hill does not go into it
    this.cam.lookAt(this.focus); const e = this.eye; this.cam.near = e ? clamp(this.over(e) * 0.25, 0.4, 40) : Math.max(1, p.dist * 0.12); this.cam.far = e ? 40000 : Math.max(16000, p.dist * (p.tilt < 25 ? 9 : 5) + 12000); this.cam.updateProjectionMatrix(); this.cam.updateMatrixWorld(true);
  }
  update(dt: number) {
    const want = this.eye ? WIDE : LONG; this.cam.fov = Math.abs(want - this.cam.fov) < 0.02 ? want : this.cam.fov + (want - this.cam.fov) * (1 - Math.exp(-dt * 7));
    if (this.eye) { this.around(dt); this.place(); return; }
    const g = this.goal, p = this.pose;
    if (this.keys.size) {
      const K = (k: string) => this.keys.has(k), s = g.dist * 0.42 * dt, a = (g.az * Math.PI) / 180, fw = (K('arrowup') || K('w') ? 1 : 0) - (K('arrowdown') || K('s') ? 1 : 0), rt = (K('arrowright') || K('d') ? 1 : 0) - (K('arrowleft') || K('a') ? 1 : 0);
      if (fw || rt) { this.user(); g.x += (Math.sin(a) * fw + Math.cos(a) * rt) * s; g.z += (-Math.cos(a) * fw + Math.sin(a) * rt) * s; }
      const ro = (K('q') ? 1 : 0) - (K('e') ? 1 : 0); if (ro) { this.user(true); g.az += ro * 55 * dt; } const ti = (K('r') ? 1 : 0) - (K('f') ? 1 : 0); if (ti) { this.user(true); g.tilt = clamp(g.tilt + ti * 34 * dt, lowest(g.dist), 89); }
      const zo = (K('-') || K('_') ? 1 : 0) - (K('=') || K('+') ? 1 : 0); if (zo) { this.user(true); g.dist = clamp(g.dist * Math.exp(zo * dt * 1.4), NEAREST, this.most); }
    }
    this.turning = this.fly || !this.drift ? 0 : this.turning + (this.drift - this.turning) * (1 - Math.exp(-dt * 1.5)); if (this.turning) g.az += this.turning * dt; // it gathers way
    this.risen += (this.rise - this.risen) * (1 - Math.exp(-dt * 0.9));
    if (this.fly) {
      const f = this.fly; f.t = Math.min(1, f.t + dt / f.T); const e = ease(f.t), L = (a: number, b: number) => a + (b - a) * e; p.x = L(f.a.x, f.b.x); p.z = L(f.a.z, f.b.z); p.az = L(f.a.az, f.b.az); p.tilt = L(f.a.tilt, f.b.tilt); p.dist = Math.exp(L(Math.log(f.a.dist), Math.log(f.b.dist))) + Math.sin(f.t * Math.PI) ** 2 * f.hop; if (f.t >= 1) this.fly = null; else { Object.assign(g, f.b); }
    } else {
      g.tilt = Math.max(g.tilt, lowest(g.dist)); if (this.follow) { const v = this.follow(); if (!v) { this.follow = null; this.onFollowLost?.(); } else { g.x = v.x; g.z = v.z; this.followBlend = Math.min(1, this.followBlend + dt * 0.7); } }
      g.x = clamp(g.x, PAN.x0, PAN.x1); g.z = clamp(g.z, PAN.z0, PAN.z1);
      const k = 1 - Math.exp(-dt * 9), kp = this.follow ? 1 - Math.exp(-dt * (2 + 10 * this.followBlend)) : this.mode === 'pan' ? 1 : 1 - Math.exp(-dt * 6); p.x += (g.x - p.x) * kp; p.z += (g.z - p.z) * kp; p.dist *= Math.exp((Math.log(g.dist) - Math.log(p.dist)) * k); p.az += (g.az - p.az) * k; p.tilt += (g.tilt - p.tilt) * k;
    }
    const fy = this.follow?.()?.y ?? Math.max(0, this.h(p.x, p.z)) + this.risen; this.focusY += (fy - this.focusY) * (1 - Math.exp(-dt * 4)); this.place();
  }
  resize(w: number, h: number) { this.cam.aspect = w / h; this.place(); }
}
