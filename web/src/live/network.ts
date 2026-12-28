import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { drape } from './districts.ts';
import { fillWay, strip, wayMesh } from './ways.ts';
import type { PowerFile } from './power.ts';

/**
 * Networks drawn as lines at every zoom, so that one can see how they hang together across the whole map: train tracks, and power lines when
 * they are highlighted. Colours tell the kinds apart, and the line pointed at or on the card is drawn once more, wider.
 */
export interface NetLine { /** its number in the file */ id: number; /** east, south, and metres above the ground */ q: [number, number, number][]; color: string; /** thinner than the rest, and drawn under them */ minor: boolean; /** what it is part of: all lines that share one of these numbers are lit together */ whole?: number[] }
type Colour = [number, number, number, number];
const rgb = (c: string, a = 1): Colour => [...([1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255) as [number, number, number]), a];

/** Voltage in colours, the highest first; a line of at least so many kV has the colour. */
export const VOLTS: [number, string, string][] = [[300, '#ff4d5e', '345 kV: long distance'], [150, '#ff9a2e', '161 kV'], [100, '#ffd83d', '115 and 138 kV'], [1, '#4fd1ff', '69 kV and less'], [0, '#c9b8ff', 'Voltage not recorded']];
export const voltColor = (kv: number) => VOLTS.find((v) => kv >= v[0])![1];
export function powerNet(f: PowerFile): NetLine[] {
  return f.lines.map(([kv, , , small, l], id) => ({ id, color: voltColor(kv), minor: !!small, q: l.map((s): [number, number, number] => [f.s[s * 5], f.s[s * 5 + 1], (f.s[s * 5 + 2] / 10) * 0.8]) }));
}

export interface RailFile { asOf: string; ops: string[]; names: string[]; /** kind, name, operator, miles an hour, line */ lines: [number, number, number, number, number[]][] }
/** Colours of their own, as tracks and power lines are often shown together and run side by side. */
export const RAILS: [string, string, string][] = [['#ff3fc8', 'Main lines', 'Main line track'], ['#ff9ccf', 'Branch lines', 'Branch line track'], ['#b8328f', 'Yards, sidings and spurs', 'Yard, siding or spur track'], ['#2fe6a4', 'Streetcar', 'Streetcar track']];
export function railNet(f: RailFile, toX: (lon: number) => number, toZ: (lat: number) => number): NetLine[] {
  return f.lines.map(([kind, , , , l], id) => { const q: [number, number, number][] = []; let a = 0, b = 0; for (let i = 0; i < l.length; i += 2) { a += l[i]; b += l[i + 1]; q.push([toX(b / 1e5), toZ(a / 1e5), 0]); } return { id, q, color: RAILS[kind][0], minor: kind === 2 }; });
}
export const railName = (f: RailFile, i: number) => { const [kind, name] = f.lines[i]; return name >= 0 ? f.names[name] : RAILS[kind][2]; };
export function railRows(f: RailFile, i: number, metric: boolean): [string, string][] {
  const [kind, , op, mph] = f.lines[i]; return [['Kind', RAILS[kind][2]], ['Run by', op >= 0 ? f.ops[op] : 'Not recorded'], ...(mph ? [['Top speed', metric ? `${Math.round(mph * 1.609)} km/h` : `${mph} miles an hour`] as [string, string]] : []), ['From', 'OpenStreetMap contributors']];
}
/** The line nearest to a spot, within `far` metres. */
export function nearest(l: NetLine[], x: number, z: number, far: number): { line: NetLine; at: number } | null {
  let best: { line: NetLine; at: number } | null = null, d = far;
  for (const line of l) { const q = line.q; for (let i = 1; i < q.length; i++) { const [a, b] = q[i - 1], [c, e] = q[i]; if (Math.min(a, c) - d > x || Math.max(a, c) + d < x || Math.min(b, e) - d > z || Math.max(b, e) + d < z) continue; const dx = c - a, dz = e - b, u = Math.max(0, Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1))), m = Math.hypot(a + dx * u - x, b + dz * u - z); if (m < d) { d = m; best = { line, at: u > 0.5 ? i : i - 1 }; } } }
  return best;
}
export class Network {
  group = new THREE.Group(); lines: NetLine[] = []; hover = -1; selected = -1; asOf = ''; private thin = wayMesh(1, false, 38); private wide = wayMesh(2, false, 39); private lit = wayMesh(6, false, 40); private asked = false; private key = ''; private built = false; /** also there to be picked, and lit when picked, while the layer is off */ quiet = false;
  constructor(private en: Engine, private on: () => boolean, /** highlighted: wider */ private big: () => boolean, private load: () => Promise<{ lines: NetLine[]; asOf: string }>) { this.group.add(this.thin, this.wide, this.lit); this.group.visible = false; en.scene.add(this.group); }
  /** Laid over the ground, with a point more wherever the ground bends away from the straight line. */
  private lay(l: NetLine): [number, number, number][] {
    const h = (x: number, z: number, up: number) => Math.max(0, this.en.city.height(x, z)) + up + 1.5, out: [number, number, number][] = [[l.q[0][0], h(...l.q[0]), l.q[0][1]]];
    for (let i = 1; i < l.q.length; i++) { const [a, b, u] = l.q[i - 1], [x, z, v] = l.q[i], n = Math.min(60, Math.ceil(Math.hypot(x - a, z - b) / 120)); if (n) out.push(...drape(out[out.length - 1], [...Array(n)].map((_, k): [number, number, number] => { const t = (k + 1) / n, X = a + (x - a) * t, Z = b + (z - b) * t; return [X, h(X, Z, u + (v - u) * t), Z]; }))); }
    return out;
  }
  private fill(m: ReturnType<typeof wayMesh>, l: NetLine[], w: number, edge: Colour) { const P: number[] = [], C: number[] = [], O: number[] = [], laid = l.map((x) => [this.lay(x), rgb(x.color)] as const); for (const [q] of laid) strip(q, edge, -w - 2, P, C, O); for (const [q, c] of laid) strip(q, c, w, P, C, O); fillWay(m, P, C, O); }
  private coming: Promise<void> = Promise.resolve();
  /** Asks for the lines, once: for a search, which needs their names before any is shown. */
  want(): Promise<void> { if (!this.asked) { this.asked = true; this.coming = this.load().then((d) => { this.lines = d.lines; this.asOf = d.asOf; }, () => { setTimeout(() => (this.asked = false), 30000); }); } return this.coming; }
  update() {
    const on = this.on(), show = on || (this.quiet && this.selected >= 0), early = this.quiet && performance.now() > 15000; if (this.group.visible !== show) this.group.visible = show; if (!(show || early) || !this.en.city.heightData) return;
    this.want(); if (!this.lines.length || !show) return; this.thin.visible = this.wide.visible = on;
    if (!this.built && on) { this.built = true; const dark: Colour = [0.05, 0.05, 0.08, 0.6]; this.fill(this.thin, this.lines.filter((l) => l.minor), 1.6, dark); this.fill(this.wide, this.lines.filter((l) => !l.minor), 2.4, dark); }
    const key = `${this.selected} ${this.hover}`; if (key !== this.key) { this.key = key; this.fill(this.lit, this.lines.filter((l) => (l.whole ? l.whole.includes(this.selected) || l.whole.includes(this.hover) : l.id === this.selected || l.id === this.hover)), 5, [1, 1, 1, 0.95]); }
    const mpp = this.en.mpp, big = this.big(), far = mpp > 25; for (const [m, px] of [[this.thin, big ? (far ? 1.1 : 1.8) : far ? 0.7 : 1.1], [this.wide, big ? (far ? 2.6 : 3.6) : far ? 1.5 : 2], [this.lit, 6]] as const) { const u = m.material.uniforms; u.uMpp.value = mpp; u.uMin.value = px; u.uDay.value = (1 - U.uLamps.value) * 0.55; }
  }
  /** What a click right on it finds with the layer off. */
  under(x: number, z: number) { return this.quiet && this.lines.length && this.en.mpp < 60 ? nearest(this.lines, x, z, Math.max(14, 4 * this.en.mpp)) : null; }
  /** The line under a spot on the ground, within so many pixels. */
  at(x: number, z: number, px: number) { return this.on() && this.lines.length ? nearest(this.lines, x, z, Math.max(3, px * this.en.mpp)) : null; }
}
