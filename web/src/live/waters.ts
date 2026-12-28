import * as THREE from 'three';
import type { Place } from '../ui/labels.ts';
import { lean } from '../engine/lean.ts';
import { creekMaterial } from '../engine/water.ts';
import { fillWay, strip, wayMesh } from './ways.ts';

/**
 * Rivers and creeks, for a city that ships them (city.json "waters", a folder among its static files, made by
 * cities/kansas-city/bake/waters.py, which gives the format). The tiles draw water mapped as areas; this draws what is mapped as a line, letters
 * both, and finds the one under the pointer. Streams without a name come by square, only once the view is close enough to show them.
 */
export type Segment = number[];
export interface Water { id: string; name: string; kind: string; miles: number; spots: [number, number][]; url?: string; lines: Line[]; asOf: string }
/** Points in metres, x east and z south; `w` metres wide; `hidden` where the tiles hold the water already. */
export interface Line { w: number; hidden: boolean; q: [number, number][]; box: [number, number, number, number] }

export function line(s: Segment): Line {
  let x = s[2], z = s[3]; const q: [number, number][] = [[x, z]], box: Line['box'] = [x, z, x, z];
  for (let i = 4; i + 1 < s.length; i += 2) { x += s[i]; z += s[i + 1]; q.push([x, z]); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); }
  return { w: s[0], hidden: !!s[1], q, box };
}
/** What to call it on a card: creeks are often mapped as rivers, so the name decides when it can. */
export const kindOf = (name: string, kind: string) => (/\bRiver\b/.test(name) ? 'River' : /\b(Creek|Branch|Run|Fork)\b/.test(name) ? 'Creek' : { river: 'River', canal: 'Canal' }[kind] ?? 'Stream');
/** Metres from a point to a line's middle, less half its width, and Infinity beyond `reach`. */
export function away(l: Line, x: number, z: number, reach: number): number {
  const r = reach + l.w / 2; if (x < l.box[0] - r || x > l.box[2] + r || z < l.box[1] - r || z > l.box[3] + r) return Infinity; let best = Infinity;
  for (let i = 1; i < l.q.length; i++) { const [ax, az] = l.q[i - 1], [bx, bz] = l.q[i], dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz, t = L ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)) : 0; best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z)); }
  best = Math.max(0, best - l.w / 2); return best <= reach ? best : Infinity;
}
/** The names along a water, about 3 km apart: more of them the closer the view, so that they stay some 700 pixels apart. */
export function lettering(w: Water): Place[] {
  const full = w.miles > 60 ? 60 : w.miles > 30 ? 26 : w.miles > 15 ? 11 : w.miles > 5 ? 6 : 3, mid = w.spots.length >> 1;
  return w.spots.map(([x, z], i) => { let step = 1; const d = Math.abs(i - mid); if (!d) step = 1e9; else while (d % (step * 4) === 0) step *= 4; return { n: w.name, x, z, rank: w.miles > 30 ? 12 : w.miles > 10 ? 30 : 54, cls: 'water', lo: 0, hi: Math.min(full, (3000 * step) / 700), pad: 2, open: { kind: w.kind, water: w.id } }; });
}

/** Corners cut twice where a line turns sharply, once where it bends, so that a creek mapped with few points still winds. The ends stay where they are. */
export function rounded(q: [number, number][]): [number, number][] {
  let out = q; for (let pass = 0; pass < 2; pass++) {
    const p = out, next: [number, number][] = [p[0]];
    for (let i = 1; i < p.length - 1; i++) {
      const [ax, az] = p[i - 1], [x, z] = p[i], [bx, bz] = p[i + 1], u = Math.hypot(x - ax, z - az), v = Math.hypot(bx - x, bz - z), turn = u && v ? ((x - ax) * (bx - x) + (z - az) * (bz - z)) / (u * v) : 1;
      if (turn > (pass ? 0.94 : 0.985) || Math.min(u, v) < 3) next.push([x, z]); else next.push([x + (ax - x) * 0.27, z + (az - z) * 0.27], [x + (bx - x) * 0.27, z + (bz - z) * 0.27]);
    }
    if (p.length > 1) next.push(p[p.length - 1]); out = next;
  }
  return out;
}

interface Ground { height(x: number, z: number): number }
export class Waters {
  group = new THREE.Group(); named: Water[] = []; private by = new Map<string, Water>(); private lit = wayMesh(4, false, 40); private big = creekMaterial(2.4); private small = creekMaterial(0);
  private cells: { size: number; keys: Set<string> } | null = null; private have = new Set<string>(); private busy = false; private wait = 0; private asOf = ''; selected: string | null = null; over: string | null = null; private litKey = '';
  constructor(private base: string, private ground: Ground, private letter: (l: Place[]) => void, private get: (url: string) => Promise<any> = async (u) => { const r = await fetch(u, { priority: 'low' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }) { this.group.add(this.lit); }
  find(id: string | null | undefined): Water | undefined { return id ? this.by.get(id) : undefined; }
  async load(): Promise<void> {
    const d = await this.get(`${this.base}/named.json`); this.asOf = d.asOf;
    this.named = (d.waters as [string, string, number, [number, number][], string | null, Segment[]][]).map(([name, kind, miles, spots, url, segs], i) => ({ id: `n${i}`, name, kind: kindOf(name, kind), miles, spots, url: url ?? undefined, lines: segs.map(line), asOf: d.asOf }));
    for (const w of this.named) this.by.set(w.id, w); this.draw(this.named.flatMap((w) => w.lines), this.big); this.letter(this.named.flatMap(lettering));
  }
  /** Call each frame: metres per pixel, and where the view looks, in metres. */
  update(now: number, mpp: number, x: number, z: number, dist: number) {
    this.big.uniforms.uMpp.value = this.small.uniforms.uMpp.value = this.lit.material.uniforms.uMpp.value = mpp; this.light();
    if (mpp < 7 && !this.busy && now > this.wait && this.asOf) void this.near(now, x, z, Math.min(dist * 1.3, 14000));
  }
  private async near(now: number, x: number, z: number, r: number) {
    this.busy = true; this.wait = now + 500;
    try {
      if (!this.cells) { const m = await this.get(`${this.base}/meta.json`); this.cells = { size: m.cell, keys: new Set(m.cells) }; }
      const { size, keys } = this.cells; for (let i = Math.floor((x - r) / size); i <= Math.floor((x + r) / size); i++) for (let k = Math.floor((z - r) / size); k <= Math.floor((z + r) / size); k++) {
        const c = `${i}_${k}`; if (!keys.has(c) || this.have.has(c)) continue; const segs: Segment[] = await this.get(`${this.base}/${c}.json`); this.have.add(c);
        const lines = segs.map(line); lines.forEach((l, j) => { const m = l.q[l.q.length >> 1], id = `${c}:${j}`; this.by.set(id, { id, name: 'Unnamed stream', kind: 'Stream', miles: 0, spots: [m], lines: [l], asOf: this.asOf }); }); this.draw(lines, this.small);
      }
    } catch { this.wait = now + 30000; } finally { this.busy = false; }
  }
  private draw(lines: Line[], mat: THREE.ShaderMaterial) {
    const P: number[] = [], O: number[] = [], I: number[] = [];
    for (const l of lines) {
      if (l.hidden) continue; const q = this.laid(l), n0 = P.length / 3;
      q.forEach(([x, y, z], i) => { const a = q[Math.max(0, i - 1)], b = q[Math.min(q.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, nx = -(b[2] - a[2]) / L, nz = (b[0] - a[0]) / L; for (const s of [l.w, -l.w]) { P.push(x, y - 1, z); O.push(nx, nz, s); } if (i) { const k = n0 + i * 2; I.push(k - 2, k - 1, k, k - 1, k + 1, k); } });
    }
    if (!I.length) return; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('off', new THREE.Float32BufferAttribute(O, 3)); g.setIndex(I); g.computeBoundingSphere(); g.boundingSphere!.radius += 200; lean(g);
    const m = new THREE.Mesh(g, mat); m.renderOrder = 1.5; this.group.add(m);
  }
  /** On the ground, with a point at least every 40 m so that it follows the slope. */
  private laid(l: Line): [number, number, number][] {
    const out: [number, number, number][] = [], r = l.hidden ? l.q : rounded(l.q); r.forEach(([x, z], i) => { if (i) { const [a, b] = r[i - 1], n = Math.min(40, Math.ceil(Math.hypot(x - a, z - b) / 40)); for (let k = 1; k < n; k++) { const u = a + ((x - a) * k) / n, v = b + ((z - b) * k) / n; out.push([u, this.ground.height(u, v) + 2.5, v]); } } out.push([x, this.ground.height(x, z) + 2.5, z]); }); return out;
  }
  /** The water at a point on the ground, within `reach` metres; one with a name wins over one without. */
  pick(x: number, z: number, reach: number, mpp: number): Water | null {
    let best: Water | null = null, near = Infinity; for (const w of this.by.values()) { if (!w.miles && w.lines[0].w < 0.55 * mpp) continue; for (const l of w.lines) { const d = away(l, x, z, reach) + (w.miles ? 0 : 0.5); if (d < near) { near = d; best = w; } } } return best;
  }
  private light() {
    const key = `${this.selected} ${this.over}`; if (key === this.litKey) return; this.litKey = key; const P: number[] = [], C: number[] = [], O: number[] = [];
    for (const id of new Set([this.selected, this.over])) { const w = this.find(id); if (!w) continue; const sel = id === this.selected, laid = w.lines.map((l) => this.laid(l)); w.lines.forEach((l, i) => strip(laid[i], [1, 1, 1, sel ? 0.9 : 0.55], -Math.min(l.w, 14) - 4, P, C, O)); w.lines.forEach((l, i) => strip(laid[i], [0.13, 0.55, 0.85, 1], Math.min(l.w, 14), P, C, O)); }
    fillWay(this.lit, P, C, O);
  }
}
