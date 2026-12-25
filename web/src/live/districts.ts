import * as THREE from 'three';
import { fillWay, strip, wayMesh } from './ways.ts';
import { unpack } from './golf.ts';
import type { MapCredit } from '../../../shared/city.ts';

/**
 * Districts drawn as outlines, for a city that ships them (city.json "districts": a file or several among its static files and the
 * layer's name), and golf courses (golf/edges.json), which show only the one pointed at or on the card. Clicking the ground inside one opens its card. The file is fetched the first time it is needed:
 * { asOf, districts: [{ id, name, sub, rows: [label, value][], rings: packed lines, holes among them }] }; one may have an asOf and a credit of its own
 */
export interface District { id: string; name: string; /** a word more, said when pointed at */ sub: string; rows: [string, string][]; rings: [number, number][][]; box: [number, number, number, number]; /** its own, or the file's */ asOf: string; /** who drew this one, when a file has several sources */ credit?: MapCredit }
interface Ground { height(x: number, z: number): number }
type Colour = [number, number, number, number];
const STEP = 90, SAG = 1.5, /** told apart from roads, trails and water by day and by night */ LINE: Colour = [0.93, 0.36, 0.72, 1];

/** Whether a point is inside: in an odd number of the rings, so that holes are left out. */
export function within(d: Pick<District, 'rings' | 'box'>, x: number, z: number): boolean {
  if (x < d.box[0] || x > d.box[2] || z < d.box[1] || z > d.box[3]) return false; let odd = false;
  for (const q of d.rings) for (let i = 1; i < q.length; i++) { const a = q[i - 1], b = q[i]; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd; }
  return odd;
}
export function read(d: any): District[] {
  return d.districts.map((r: any) => { const rings = r.rings.map(unpack), p = rings.flat() as [number, number][], b: District['box'] = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, z] of p) { b[0] = Math.min(b[0], x); b[1] = Math.min(b[1], z); b[2] = Math.max(b[2], x); b[3] = Math.max(b[3], z); } return { ...r, rings, box: b, asOf: r.asOf ?? d.asOf }; });
}
/** The lines to draw for some districts: a border two of them share comes once, though both files' rings run along it. */
export function borders(l: Pick<District, 'rings'>[]): [number, number][][] {
  const seen = new Set<string>(), out: [number, number][][] = [], at = (p: [number, number]) => `${p[0].toFixed(1)},${p[1].toFixed(1)}`;
  for (const d of l) for (const r of d.rings) {
    let run: [number, number][] = []; const k = r.map(at);
    for (let i = 1; i < r.length; i++) { const key = k[i - 1] < k[i] ? `${k[i - 1]} ${k[i]}` : `${k[i]} ${k[i - 1]}`; if (seen.has(key)) { if (run.length) out.push(run); run = []; continue; } seen.add(key); if (!run.length) run.push(r[i - 1]); run.push(r[i]); }
    if (run.length) out.push(run);
  }
  return out;
}
/** Of the evenly spaced points `c` that follow `from`, the ones needed to stay within SAG metres of the ground, and always the last. */
export function drape(from: [number, number, number], c: [number, number, number][]): [number, number, number][] {
  const all = [from, ...c], keep: [number, number, number][] = [];
  const go = (a: number, b: number) => { let far = SAG, m = 0; for (let i = a + 1; i < b; i++) { const e = Math.abs(all[i][1] - all[a][1] - ((all[b][1] - all[a][1]) * (i - a)) / (b - a)); if (e > far) { far = e; m = i; } } if (m) { go(a, m); go(m, b); } else keep.push(all[b]); };
  go(0, all.length - 1); return keep;
}
export class Districts {
  group = new THREE.Group(); list: District[] = []; selected: string | null = null; over: string | null = null;
  private lines = wayMesh(2, false, 36); private lit = wayMesh(4, false, 37); private wait: Promise<void> | null = null; private drawn = false; private key = '';
  constructor(private file: string | string[], private ground: Ground, private on: () => boolean, private get: (url: string) => Promise<any> = async (u) => { const r = await fetch(u, { priority: 'low' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }, /** only the one pointed at or picked is drawn, in this colour */ private one: Colour | null = null, private line: Colour = LINE) { this.group.add(this.lines, this.lit); this.group.visible = false; }
  load(): Promise<void> { return (this.wait ??= Promise.all([this.file].flat().map((f) => this.get(f))).then((l) => { this.list = l.flatMap(read); }, () => { setTimeout(() => (this.wait = null), 30000); })); }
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
    const P: number[] = [], C: number[] = [], O: number[] = [], laid: [number, number, number][][] = [], h = (x: number, z: number) => this.ground.height(x, z) + 4;
    for (const r of borders(l)) {
      const q: [number, number, number][] = [[r[0][0], h(...r[0]), r[0][1]]];
      for (let i = 1; i < r.length; i++) { const [a, b] = r[i - 1], [x, z] = r[i], n = Math.min(200, Math.ceil(Math.hypot(x - a, z - b) / STEP)), c = [...Array(n)].map((_, k): [number, number, number] => { const u = a + ((x - a) * (k + 1)) / n, v = b + ((z - b) * (k + 1)) / n; return [u, h(u, v), v]; }); if (n) q.push(...drape(q[q.length - 1], c)); }
      laid.push(q);
    }
    for (const q of laid) strip(q, edge, -w - 3, P, C, O); for (const q of laid) strip(q, c, w, P, C, O);
    fillWay(mesh, P, C, O);
  }
}
