import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { Batch, MODELS } from './models.ts';

/**
 * Jet bridges at airports (city.json "airports", made by tools/bake/airports.py). Where they run is mapped; that they are tunnels on posts with a cab on wheels is how they
 * are nearly everywhere, and the heights are the usual ones; the look, dark steel and glass with a frame every few metres, is that of modern ones in photos. They are part of the terminal, so they stand whether or not the made-up planes are shown.
 */
/** [points from the terminal to the door, tenths of a metre east and south, the way the cab looks in degrees, what stands there: 0 nothing, 1 a small jet, 2 a larger one] */
export type BridgeRow = [number[], number, number];
export interface Piece { k: string; x: number; z: number; /** of its floor or, for what stands on the ground, 0 */ y: number; /** radians, clockwise from north */ head: number; pitch: number; /** how much it is stretched, along its length or upright */ long: number; high: number }
/** The floor at the terminal and at the doors, metres over the ground; the steepest slope; how far the middle of the cab is from the door. */
const TOP = 4.4, SILL = [2.5, 1.75, 2.3], SLOPE = 1 / 12, CAB = 1.75;

/** back: how far, in metres, the cab has drawn off from the plane */
export function pieces([pts, look, what]: BridgeRow, back = 0): Piece[] {
  const a = (look * Math.PI) / 180, l: [number, number][] = []; for (let i = 0; i < pts.length; i += 2) l.push([pts[i] / 10, pts[i + 1] / 10]);
  if (back) { const e = l[l.length - 1]; l[l.length - 1] = [e[0] - Math.sin(a) * back, e[1] + Math.cos(a) * back]; }
  const e = l[l.length - 1], end: [number, number] = [e[0] - Math.sin(a) * CAB, e[1] + Math.cos(a) * CAB]; l[l.length - 1] = end; while (l.length > 2 && Math.hypot(l[l.length - 2][0] - end[0], l[l.length - 2][1] - end[1]) < 3) l.splice(l.length - 2, 1); // a last short bend is the cab itself
  const s = [0]; for (let i = 1; i < l.length; i++) s.push(s[i - 1] + Math.hypot(l[i][0] - l[i - 1][0], l[i][1] - l[i - 1][1])); const all = s[s.length - 1] || 1, sill = SILL[what], top = Math.min(TOP, sill + all * SLOPE), floor = (d: number) => top + ((sill - top) * d) / all, out: Piece[] = [];
  const one = (k: string, x: number, z: number, y: number, head: number, more: Partial<Piece> = {}) => out.push({ k, x, z, y, head, pitch: 0, long: 1, high: 1, ...more });
  for (let i = 1; i < l.length; i++) {
    const [p, q] = [l[i - 1], l[i]], L = s[i] - s[i - 1]; if (L < 0.1) continue; const head = Math.atan2(q[0] - p[0], -(q[1] - p[1])), pitch = Math.atan2(sill - top, all), tube = (k: string, u: number, v: number) => { const m = (u + v) / 2; one(k, p[0] + (q[0] - p[0]) * m, p[1] + (q[1] - p[1]) * m, floor(s[i - 1] + L * m), head, { pitch, long: (L * (v - u)) / Math.cos(pitch) }); };
    for (let k = 1, m = Math.floor(L / 4.5); k < m; k++) { const u = k / m; one('jbframe', p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, floor(s[i - 1] + L * u), head, { pitch }); }
    if (i === l.length - 1 && L > 9) { tube('jbtunnel', 0, 0.6); tube('jbwide', 0.52, 1); } else tube('jbtunnel', 0, 1);
    if (i < l.length - 1) { one('jbjoint', q[0], q[1], floor(s[i]), head); one('jbpost', q[0], q[1], 0, head, { high: floor(s[i]) - 0.35 }); }
    else { const u = Math.max(0.5, 1 - 5 / L), x = p[0] + (q[0] - p[0]) * u, z = p[1] + (q[1] - p[1]) * u; one('jblift', x, z, 0.6, head, { high: floor(s[i - 1] + L * u) + 0.5 }); one('jbbogie', x, z, 0, head); }
  }
  one('jbcab', end[0], end[1], sill, a); return out;
}
interface Made { k: string; m: THREE.Matrix4; own: number }
/** How far a cab draws off before a plane is pushed back, in metres. */
const DRAWN = 4.5;

export class Bridges {
  group = new THREE.Group(); private rows: BridgeRow[] = []; private batch = new Map<string, Batch>(); private C = new THREE.Color('#ffffff'); private made: Made[][] = [];
  constructor(private en: Engine, /** the ones that stand off from their plane now, and how far, 0 to 1 */ private away: () => Map<number, number> = () => new Map()) { this.group.visible = false; en.scene.add(this.group); }
  load(rows: BridgeRow[]) { this.rows = rows; this.made = []; this.en.city.clearDecks(rows.map((r) => r[0].map((v) => v / 10))); }
  private b(k: string) { let b = this.batch.get(k); if (!b) this.batch.set(k, (b = new Batch(MODELS[k].geo, false, this.group, (o) => this.en.casters.push(o)))); return b; }
  private make(i: number, k: number): Made[] { const Q = new THREE.Quaternion(), E = new THREE.Euler(0, 0, 0, 'YXZ'), r = this.rows[i]; return pieces(r, k * DRAWN).map((q) => ({ k: q.k, own: (i * 0.618) % 1, m: new THREE.Matrix4().compose(new THREE.Vector3(q.x, this.en.city.height(q.x, q.z) + q.y, q.z), Q.setFromEuler(E.set(q.pitch, -q.head, 0)).clone(), new THREE.Vector3(1, q.high, q.long)) })); }
  update() {
    const en = this.en, p = en.rig.pose, more = en.city.more, show = this.rows.length > 0 && !!en.city.heightData && en.mpp < 4 * more; this.group.visible = show; if (!show) return;
    if (!this.made.length) this.made = this.rows.map((_, i) => this.make(i, 0));
    const reach = Math.min(9000 * more, p.dist * 1.6 + 400), off = en.mpp < 1.8 * more ? this.away() : null; this.rows.forEach(([pts], i) => { if (Math.abs(pts[0] / 10 - p.x) > reach || Math.abs(pts[1] / 10 - p.z) > reach) return; const k = off?.get(i) ?? 0; for (const q of k ? this.make(i, k) : this.made[i]) this.b(q.k).add(q.m, this.C, q.own, 0); }); for (const b of this.batch.values()) b.flush();
  }
}
