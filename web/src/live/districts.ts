import * as THREE from 'three';
import { fillWay, strip, wayMesh } from './ways.ts';
import { unpack } from './golf.ts';
import type { MapCredit } from '../../../shared/city.ts';

/**
 * Districts drawn as outlines, for a city that ships them (city.json "districts": a file among its static files and the
 * layer's name), and golf courses (golf/edges.json), which show only the one pointed at or on the card. Clicking the ground inside one opens its card. The file is fetched the first time it is needed:
 * { asOf, districts: [{ id, name, sub, rows: [label, value][], rings: packed lines, holes among them }] }; one may have an asOf and a credit of its own
 */
export interface District { id: string; name: string; /** a word more, said when pointed at */ sub: string; rows: [string, string][]; rings: [number, number][][]; box: [number, number, number, number]; /** its own, or the file's */ asOf: string; /** who drew this one, when a file has several sources */ credit?: MapCredit }
interface Ground { height(x: number, z: number): number }
type Colour = [number, number, number, number];
const STEP = 90, /** told apart from roads, trails and water by day and by night */ LINE: Colour = [0.93, 0.36, 0.72, 1];

/** Whether a point is inside: in an odd number of the rings, so that holes are left out. */
export function within(d: Pick<District, 'rings' | 'box'>, x: number, z: number): boolean {
  if (x < d.box[0] || x > d.box[2] || z < d.box[1] || z > d.box[3]) return false; let odd = false;
  for (const q of d.rings) for (let i = 1; i < q.length; i++) { const a = q[i - 1], b = q[i]; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd; }
  return odd;
}
export function read(d: any): District[] {
  return d.districts.map((r: any) => { const rings = r.rings.map(unpack), p = rings.flat() as [number, number][], b: District['box'] = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, z] of p) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); } return { ...r, rings, box: b, asOf: r.asOf ?? d.asOf }; });
}
export class Districts {
  group = new THREE.Group(); list: District[] = []; selected: string | null = null; over: string | null = null;
  private lines = wayMesh(2, false, 36); private lit = wayMesh(4, false, 37); private wait: Promise<void> | null = null; private drawn = false; private key = '';
  constructor(private file: string, private ground: Ground, private on: () => boolean, private get: (url: string) => Promise<any> = async (u) => { const r = await fetch(u, { priority: 'low' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }, /** only the one pointed at or picked is drawn, in this colour */ private one: Colour | null = null, private line: Colour = LINE) { this.group.add(this.lines, this.lit); this.group.visible = false; }
  load(): Promise<void> { return (this.wait ??= this.get(this.file).then((d) => { this.list = read(d); }, () => { setTimeout(() => (this.wait = null), 30000); })); }
  find(id: string | null | undefined) { return id ? this.list.find((d) => d.id === id) : undefined; }
  at(x: number, z: number): District | null { return (this.on() && this.list.find((d) => within(d, x, z))) || null; }
  /** Call each frame. The layer shows them all; a card opened from a building shows its own with the layer off. */
  update(mpp: number) {
    const on = this.on(); this.group.visible = this.one ? !!(this.selected || (on && this.over)) : on || !!this.selected; if (!this.group.visible && !(this.one && on && !this.list.length)) return; if (!this.list.length) { void this.load(); return; }
    this.lines.material.uniforms.uMpp.value = this.lit.material.uniforms.uMpp.value = mpp;
    if (on && !this.drawn && !this.one) { this.drawn = true; this.fill(this.lines, this.list, this.line, this.line === LINE ? [0.16, 0.05, 0.16, 0.55] : [0.05, 0.05, 0.08, 0.55], 3); } const some = on && this.drawn; if (this.lines.visible !== some) this.lines.visible = some;
    const key = `${this.selected} ${on ? this.over : ''}`; if (key !== this.key) { this.key = key; this.fill(this.lit, this.list.filter((d) => d.id === this.selected || (on && d.id === this.over)), this.one ?? this.line, this.one ? [0.05, 0.14, 0.05, 0.7] : [1, 1, 1, 0.95], this.one ? 4 : 6); }
  }
  private fill(mesh: ReturnType<typeof wayMesh>, l: District[], c: Colour, edge: Colour, w: number) {
    // the edges first, then the lines, so that no line is under another's edge
    const P: number[] = [], C: number[] = [], O: number[] = [], laid: [number, number, number][][] = [];
    for (const d of l) for (const r of d.rings) { const q: [number, number, number][] = []; r.forEach(([x, z], i) => { if (i) { const [a, b] = r[i - 1], n = Math.min(200, Math.ceil(Math.hypot(x - a, z - b) / STEP)); for (let k = 1; k < n; k++) { const u = a + ((x - a) * k) / n, v = b + ((z - b) * k) / n; q.push([u, this.ground.height(u, v) + 4, v]); } } q.push([x, this.ground.height(x, z) + 4, z]); }); laid.push(q); }
    for (const q of laid) strip(q, edge, -w - 3, P, C, O); for (const q of laid) strip(q, c, w, P, C, O);
    fillWay(mesh, P, C, O);
  }
}
