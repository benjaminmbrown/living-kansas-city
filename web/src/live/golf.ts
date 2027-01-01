import { Grow } from '../engine/grow.ts';
import * as THREE from 'three';
import { lean } from '../engine/lean.ts';
import type { Place } from '../ui/labels.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { turfMaterial } from '../engine/turf.ts';
import { fillWay, strip, wayMesh } from './ways.ts';
import { away, type Line } from './waters.ts';

/**
 * Golf courses hole by hole, for a city that ships them (city.json "golf", a folder among its static files, made by
 * cities/kansas-city/bake/golf.py, which gives the format). A course is fetched once the view is close to it. Holes and a course's cart paths
 * can be pointed at; greens, tees and fairways are only drawn, and a hole answers along its whole line.
 */
export type HoleRow = [number: number | null, loop: string | null, par: number | null, handicap: number | null, yards: number | null, line: number[]];
export interface CourseFile { holes: HoleRow[]; greens: number[][]; tees: number[][]; fairways: number[][]; carts: number[][]; /** waters among the holes */ ponds?: number[][] }
/** One thing to click: a hole, or all of a course's cart paths. */
export interface Links { id: string; name: string; course: string; kind: 'Golf hole' | 'Cart paths'; rows: [string, string][]; lines: Line[]; at: [number, number]; asOf: string }
interface Course { id: string; name: string; box: [number, number, number, number]; holes: number; carts: number; /** its holes were numbered by matching the scorecard to the mapped greens and tees */ fitted?: boolean; /** what a closed course's cards say first */ status?: string; /** where it is from, if not only OpenStreetMap */ from?: string; items?: Links[]; group?: THREE.Group }
type P2 = [number, number];

/** A packed line, [lat, lon, dlat, dlon, ...] in hundred-thousandths of a degree, in metres on the map. */
export function unpack(s: number[]): P2[] { let a = 0, b = 0; const q: P2[] = []; for (let i = 0; i + 1 < s.length; i += 2) { a += s[i]; b += s[i + 1]; q.push([toX(b / 1e5), toZ(a / 1e5)]); } return q; }
const asLine = (q: P2[], w: number): Line => ({ w, hidden: false, q, box: [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))] });
const long = (q: P2[]) => q.reduce((s, p, i) => (i ? s + Math.hypot(p[0] - q[i - 1][0], p[1] - q[i - 1][1]) : 0), 0);
/** What a hole's card says. Yards measured along the line are said to be that: a scorecard's come from the tee markers. */
export function holeRows(h: HoleRow, course: string): [string, string][] {
  const [, loop, par, hcp, yards, line] = h, rows: [string, string][] = [['Course', course]]; if (loop) rows.push(['Part', loop]);
  if (par) rows.push(['Par', String(par)]); if (hcp) rows.push(['Handicap', String(hcp)]);
  rows.push(['Length', yards ? `${yards} yards` : `About ${Math.round((long(unpack(line)) * 1.0936) / 5) * 5} yards, measured along the map`]); return rows;
}
/** The things to click on a course, from its file. */
export function links(c: { id: string; name: string; carts: number; holes: number; fitted?: boolean; status?: string; from?: string }, d: CourseFile, asOf: string): Links[] {
  const end: [string, string][] = [...(c.holes % 9 && c.holes > 9 && c.holes !== 19 ? [['Holes on the map', `${c.holes} so far`] as [string, string]] : []), ...(c.status ? [['Status', c.status] as [string, string]] : []), ['From', c.from ?? 'OpenStreetMap']];
  const out: Links[] = d.holes.map((h, i) => { const q = unpack(h[5]); return { id: `${c.id}:${i}`, name: h[0] ? `Hole ${h[0]}` : 'Hole without a number', course: c.name, kind: 'Golf hole', rows: [...holeRows(h, c.name), ...(c.fitted ? [['Hole number', 'Matched from the scorecard'] as [string, string]] : []), ...end], lines: [asLine(q, 14)], at: q[q.length - 1], asOf }; });
  if (d.carts.length) { const l = d.carts.map((s) => asLine(unpack(s), 2.6)); out.push({ id: `${c.id}:carts`, name: 'Cart paths', course: c.name, kind: 'Cart paths', rows: [['Course', c.name], ['Length', `${(c.carts / 1609.344).toFixed(1)} miles in all`], ...end], lines: l, at: l[0].q[l[0].q.length >> 1], asOf }); }
  return out;
}
/** Triangles over an outline, none with a side much over `max` metres, so that they lie on sloping ground. */
export function tiles(q: P2[], max: number): P2[][] {
  const p = q.length > 1 && q[0][0] === q[q.length - 1][0] && q[0][1] === q[q.length - 1][1] ? q.slice(0, -1) : q; if (p.length < 3) return [];
  const v = p.map(([x, z]) => new THREE.Vector2(x, z)), todo = THREE.ShapeUtils.triangulateShape(v, []).map((t) => t.map((i) => p[i])), out: P2[][] = [];
  while (todo.length) {
    const t = todo.pop()!, side = [0, 1, 2].map((i) => Math.hypot(t[i][0] - t[(i + 1) % 3][0], t[i][1] - t[(i + 1) % 3][1])), i = side.indexOf(Math.max(...side)); if (side[i] <= max) { out.push(t); continue; }
    const a = t[i], b = t[(i + 1) % 3], c = t[(i + 2) % 3], m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; todo.push([a, m, c], [m, b, c]);
  }
  return out;
}

/** An outline with its corners cut twice, as mowers leave it; small steps in the mapped line go too. */
export function round(q: P2[], times = 2): P2[] {
  let p = q.length > 1 && q[0][0] === q[q.length - 1][0] && q[0][1] === q[q.length - 1][1] ? q.slice(0, -1) : q; if (p.length < 4) return p;
  for (; times > 0 && p.length < 400; times--) p = p.flatMap((a, i): P2[] => { const b = p[(i + 1) % p.length]; return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]]; }); return p;
}
/** The same outline, so many metres farther out from its middle. */
export function wider(q: P2[], by: number): P2[] { const x = q.reduce((s, p) => s + p[0], 0) / q.length, z = q.reduce((s, p) => s + p[1], 0) / q.length; return q.map(([a, b]) => { const r = Math.hypot(a - x, b - z) || 1; return [a + ((a - x) / r) * by, b + ((b - z) / r) * by]; }); }
const FAIRWAY = [0.225, 0.315, 0.105, 0.94], GREEN = [0.255, 0.365, 0.145, 1], COLLAR = [0.17, 0.26, 0.085, 1], TEE = [0.21, 0.31, 0.105, 1], CART = [0.565, 0.5, 0.4, 1];
/** metres per pixel up to which the holes are numbered */
const NAMED = 2.6;
interface Ground { height(x: number, z: number): number }
/** ms of laying shapes in one frame */ const SLICE = 3;
const frame = () => new Promise<void>((r) => { if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => r()); else r(); });
export class Golf {
  group = new THREE.Group(); courses: Course[] = []; private by = new Map<string, Links>(); private lit = wayMesh(4, false, 40); private mat = turfMaterial(); private guide = wayMesh(1.1, true, 39); private asOf = ''; private names: Place[] = []; private named = true; private busy = false; private wait = 0; private litKey = ''; private guideKey = '';
  selected: string | null = null; over: string | null = null;
  constructor(private base: string, private ground: Ground, private letter: (l: Place[]) => void, private on: () => boolean = () => true, private get: (url: string) => Promise<any> = async (u) => { const r = await fetch(u, { priority: 'low' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }) { this.group.add(this.guide, this.lit); }
  find(id: string | null | undefined): Links | undefined { return id ? this.by.get(id) : undefined; }
  async load(): Promise<void> {
    const d = await this.get(`${this.base}/index.json`); this.asOf = d.asOf;
    this.courses = d.courses.map((c: any) => ({ ...c, box: [toX(c.box[1]), toZ(c.box[2]), toX(c.box[3]), toZ(c.box[0])] }));
  }
  /** Call each frame: metres per pixel, and where the view looks, in metres. */
  update(now: number, mpp: number, x: number, z: number, dist: number) {
    const show = this.on() && mpp < 9; this.group.visible = show; const on = this.on(); if (on !== this.named) { this.named = on; for (const n of this.names) n.hi = on ? NAMED : -1; } if (!show) return;
    this.lit.material.uniforms.uMpp.value = this.guide.material.uniforms.uMpp.value = mpp; this.light(); this.guide.visible = mpp > 0.12;
    /* courses left behind are let go and laid again on coming back: twenty took some 58 MB in the page alone */ const near = (c: Course, r: number) => x > c.box[0] - r && x < c.box[2] + r && z > c.box[1] - r && z < c.box[3] + r, r = Math.min(dist * 1.2, 9000);
    for (const c of this.courses) if (c.group) { c.group.visible = near(c, Math.max(r, 3000)); if (!near(c, Math.max(r, 3000) + 2000)) this.drop(c); }
    if (mpp < 6 && !this.busy && now > this.wait) { const c = this.courses.find((q) => !q.group && near(q, r)); if (c) void this.open(c, now); }
    const key = mpp < 4 ? this.courses.filter((c) => c.group?.visible).map((c) => c.id).join() : ''; if (key !== this.guideKey) { this.guideKey = key; this.lines(key ? this.courses.filter((c) => c.group?.visible) : []); }
  }
  async open(c: Course, now = 0): Promise<void> {
    this.busy = true;
    try {
      const d: CourseFile = await this.get(`${this.base}/${c.id}.json`); if (c.items) { await this.build(c, d); return; } c.items = links(c, d, this.asOf); for (const i of c.items) this.by.set(i.id, i); await this.build(c, d);
      const l: Place[] = c.items.filter((i) => i.kind === 'Golf hole' && /\d/.test(i.name)).map((i) => ({ n: i.name.slice(5), x: i.at[0], z: i.at[1], rank: 40, cls: 'hole', lo: 0, hi: this.named ? NAMED : -1, pad: 3, open: { kind: 'Golf hole', golf: i.id } })); this.names.push(...l); this.letter(l);
    } catch { this.wait = now + 30000; } finally { this.busy = false; }
  }
  private drop(c: Course) { for (const o of c.group!.children) (o as THREE.Mesh).geometry.dispose(); this.group.remove(c.group!); c.group = undefined; }
  /** A whole course takes a fifth of a second to lay on the ground, so it is done a few shapes a frame and shown when it is complete. */
  private async build(c: Course, d: CourseFile) {
    const P = new Grow(65536), C = new Grow(65536), O = new Grow(65536), M = new Grow(16384), F = new Grow(16384); let since = performance.now(); const rest = async () => { if (performance.now() - since > SLICE) { await frame(); since = performance.now(); } };
    const area = async (l: number[][], col: number[], max: number, up: number, mown: number, by = 0) => { for (const s of l) { const q = round(unpack(s)); for (const t of tiles(by ? wider(q, by) : q, max)) for (const [x, z] of t) { P.push(x, this.ground.height(x, z) + up, z); C.push(...col); O.push(0, 0, 0); M.push(mown); F.push(up); } await rest(); } };
    await area(d.fairways, FAIRWAY, 12, 1, 1); for (const s of d.carts) { strip(this.laid(unpack(s), 1.2, 8), CART as [number, number, number, number], 2.6, P, C, O); await rest(); } while (M.length < P.length / 3) { M.push(0); F.push(1.2); } await area(d.tees, TEE, 6, 1.3, 3); await area(d.greens, COLLAR, 6, 1.25, 2.5, 1.6); await area(d.greens, GREEN, 6, 1.3, 2);
    await rest(); const g = new THREE.BufferGeometry(); for (const [n, a, k] of [['position', P, 3], ['col', C, 4], ['off', O, 3], ['mown', M, 1], ['lift', F, 1]] as const) { if (n === 'col') { /* 16 bits a part: no step to be seen, half the room */ const q = new Uint16Array(a.length); for (let i = 0; i < q.length; i++) q[i] = Math.round(a.get(i) * 65535); g.setAttribute(n, new THREE.BufferAttribute(q, k, true)); } else g.setAttribute(n, new THREE.BufferAttribute(a.done(), k)); await rest(); } c.group = new THREE.Group(); this.group.add(c.group); if (!P.length) return;
    lean(g); const m = new THREE.Mesh(g, this.mat); m.renderOrder = 1.4; c.group.add(m);
  }
  /** On the ground, with a point at least every `step` metres so that it follows the slope. */
  private laid(q: P2[], up: number, step = 25): [number, number, number][] {
    const out: [number, number, number][] = []; q.forEach(([x, z], i) => { if (i) { const [a, b] = q[i - 1], n = Math.min(60, Math.ceil(Math.hypot(x - a, z - b) / step)); for (let k = 1; k < n; k++) { const u = a + ((x - a) * k) / n, v = b + ((z - b) * k) / n; out.push([u, this.ground.height(u, v) + up, v]); } } out.push([x, this.ground.height(x, z) + up, z]); }); return out;
  }
  /** A faint line down each hole, from tee to green. */
  private lines(cs: Course[]) { const P: number[] = [], C: number[] = [], O: number[] = []; for (const c of cs) for (const i of c.items ?? []) if (i.kind === 'Golf hole') strip(this.laid(i.lines[0].q, 2.6), [1, 1, 0.94, 0.3], 1.2, P, C, O); fillWay(this.guide, P, C, O); }
  /** The hole or cart path at a point on the ground, within `reach` metres; the nearer line wins, and a cart path only when it is under the pointer. */
  pick(x: number, z: number, reach: number): Links | null {
    if (!this.group.visible) return null; let best: Links | null = null, near = Infinity;
    for (const c of this.courses) { if (!c.items || !c.group?.visible) continue; for (const i of c.items) for (const l of i.lines) { const d = away(l, x, z, reach); if (d < near) { near = d; best = i; } } }
    return best;
  }
  private light() {
    const key = `${this.selected} ${this.over}`; if (key === this.litKey) return; this.litKey = key; const P: number[] = [], C: number[] = [], O: number[] = [];
    for (const id of new Set([this.selected, this.over])) { const w = this.find(id); if (!w) continue; const sel = id === this.selected, wide = w.kind === 'Golf hole' ? 5 : 2.6, laid = w.lines.map((l) => this.laid(l.q, 2.8)); for (const q of laid) strip(q, [1, 1, 1, sel ? 0.95 : 0.6], -wide - 3, P, C, O); for (const q of laid) strip(q, w.kind === 'Golf hole' ? [0.95, 0.72, 0.2, 1] : [0.86, 0.5, 0.25, 1], wide, P, C, O); }
    fillWay(this.lit, P, C, O);
  }
}
