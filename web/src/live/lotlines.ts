import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { U } from '../engine/env.ts';
import { fillWay, strip, wayMesh } from './ways.ts';

/**
 * The edges of real lots as thin lines on the ground, for a city that ships them (city.json "lots", the files that lawns end by, and "lotLines", the layer's name).
 * They come a square of the map at a time and only close up. A tree or a house in front leaves them faint. Shapes only: a line says nothing of whose land it is.
 */
type P3 = [number, number, number];
/** metres: a square of the map, and the most between two points that follow the ground */ const SIZE = 1000, STEP = 12;
/** metres per pixel: beyond it there is nothing to see, and from here on they fade */ const FAR = 1.5, FADE = 1.0;
const KEPT = 30, WHITE: [number, number, number, number] = [1, 0.97, 0.82, 1], EDGE: [number, number, number, number] = [0.04, 0.05, 0.08, 0.5];

/** The sides of a square's lots, [x0, z0, x1, z1] in the map's metres. A lot on the edge is in the files of both squares, and a side two lots have in common is on both: each comes once. */
export function sides(outlines: number[][], tx: number, ty: number): [number, number, number, number][] {
  const out: [number, number, number, number][] = [], seen = new Set<string>(), X = tx * SIZE + SIZE / 2, Z = -(ty * SIZE + SIZE / 2), H = SIZE * 5;
  for (const l of outlines) for (let i = 0; i < l.length; i += 2) {
    const j = (i + 2) % l.length, [a, b, c, d] = [l[i], l[i + 1], l[j], l[j + 1]], mx = (a + c) / 2, mz = (b + d) / 2; if (mx < -H || mx >= H || mz < -H || mz >= H) continue;
    const at = (x: number, z: number) => `${Math.round(x / 3)},${Math.round(z / 3)}`, p = at(a, b), q = at(c, d), k = p < q ? `${p} ${q}` : `${q} ${p}`; if (p === q || seen.has(k)) continue; seen.add(k);
    out.push([X + a / 10, Z + b / 10, X + c / 10, Z + d / 10]);
  }
  return out;
}

export class LotLines {
  group = new THREE.Group(); private tiles: Set<string> | null = null; private asked = false; private built = new Map<string, { mesh: THREE.Mesh[]; used: number }>(); private wait = new Set<string>(); private got: [string, number[][]][] = []; private frame = 0;
  private clear = wayMesh(2, true, 34); private behind = wayMesh(2, false, 33, 0.3);
  constructor(private en: Engine, private folder: string, private on: () => boolean, /** told the day of the data */ private told: (asOf: string) => void) { this.group.visible = false; en.scene.add(this.group); }
  private async json(f: string) { const r = await fetch(`${this.folder}/${f}.json`, { priority: 'low' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }
  private make(k: string, l: number[][]) {
    const [tx, ty] = k.split('_').map(Number), up = (x: number, z: number) => this.en.city.height(x, z) + 0.25, P: number[] = [], C: number[] = [], O: number[] = [];
    const laid = sides(l, tx, ty).map(([a, b, c, d]) => { const n = Math.max(1, Math.ceil(Math.hypot(c - a, d - b) / STEP)); return Array.from({ length: n + 1 }, (_, i): P3 => { const x = a + ((c - a) * i) / n, z = b + ((d - b) * i) / n; return [x, up(x, z), z]; }); });
    for (const q of laid) strip(q, EDGE, -0.3, P, C, O); for (const q of laid) strip(q, WHITE, 0.15, P, C, O);
    const mesh = [this.behind, this.clear].map((like) => { const m = new THREE.Mesh(new THREE.BufferGeometry(), like.material); m.renderOrder = like.renderOrder; m.matrixAutoUpdate = false; return m; });
    fillWay(mesh[0], P, C, O); mesh[1].geometry.dispose(); mesh[1].geometry = mesh[0].geometry; if (P.length) mesh[0].geometry.computeBoundingSphere(); for (const m of mesh) { m.visible = false; if (P.length) this.group.add(m); }
    this.built.set(k, { mesh, used: this.frame });
  }
  update() {
    this.frame++; const en = this.en, far = FAR * en.city.more, show = this.on() && en.mpp < far && !!en.city.heightData; this.group.visible = show;
    if (this.on() && !this.asked) { this.asked = true; this.json('index').then((d) => { this.tiles = new Set(d.tiles); this.told(d.updated); }).catch(() => setTimeout(() => (this.asked = false), 30000)); }
    if (!show || !this.tiles) return;
    const g = this.got.shift(); if (g) this.make(...g); // one square a frame
    const k = Math.min(1, (far - en.mpp) / (far - FADE * en.city.more)); for (const [m, s] of [[this.clear, 1], [this.behind, 0.3]] as const) { const u = m.material.uniforms; u.uMpp.value = en.mpp; u.uDay.value = 0; u.uFaint.value = s * k * (1 - 0.65 * U.uLamps.value); }
    const p = en.rig.pose, reach = Math.min(1600, p.dist * 1.6 + 200), lo = (v: number) => Math.floor((v - reach) / SIZE), hi = (v: number) => Math.floor((v + reach) / SIZE);
    for (const b of this.built.values()) for (const m of b.mesh) m.visible = false;
    for (let x = lo(p.x); x <= hi(p.x); x++) for (let y = lo(-p.z); y <= hi(-p.z); y++) {
      const n = `${x}_${y}`; if (!this.tiles.has(n)) continue; const b = this.built.get(n); if (b) { b.used = this.frame; for (const m of b.mesh) m.visible = true; continue; }
      if (this.wait.has(n) || this.wait.size > 3) continue; this.wait.add(n); this.json(n).then((d) => { this.got.push([n, d.l]); this.wait.delete(n); }).catch(() => setTimeout(() => this.wait.delete(n), 30000));
    }
    if (this.built.size > KEPT) for (const [n, b] of [...this.built].sort((a, c) => a[1].used - c[1].used).slice(0, this.built.size - KEPT)) { if (b.used === this.frame) break; for (const m of b.mesh) this.group.remove(m); b.mesh[0].geometry.dispose(); this.built.delete(n); }
  }
}
