import * as THREE from 'three';

/**
 * Something drawn for the first time needs a program built by the graphics driver, and a page that draws it at once stands still
 * until that is done: a second or more for a few layers on a good computer. So what is new waits out of sight, its program is
 * asked for in the background, and it is drawn when that is ready; the rest of the city keeps moving.
 */
type Drawn = THREE.Mesh & { isPoints?: boolean; isLine?: boolean; isSprite?: boolean; isInstancedMesh?: boolean; instanceColor?: unknown };
const drawn = (o: THREE.Object3D) => { const d = o as Drawn; return d.isMesh || d.isPoints || d.isLine; };
/** What three.js builds a separate program for, given one material. */
export const variant = (o: Drawn) => (o.geometry.attributes.normal ? 1 : 0) + (o.geometry.attributes.position ? 2 : 0) + (o.isInstancedMesh ? 4 : 0) + (o.isInstancedMesh && o.instanceColor ? 8 : 0) + (o.isPoints ? 16 : 0);
/** Longest that anything is kept waiting, ms: a driver that never answers must not hide it for good. */
export const PATIENCE = 4000;
export class Arrivals {
  /** things looked at, with the shape they had */ private seen = new WeakMap<THREE.Object3D, THREE.BufferGeometry>(); private built = new WeakMap<THREE.Material, Set<number>>(); private held = new Map<THREE.Object3D, number>();
  constructor(private compile: (o: THREE.Object3D) => Promise<unknown>, private onShown: () => void = () => {}) {}
  get waiting() { return this.held.size; }
  /** Looks through what is about to be drawn. */
  look(scene: THREE.Object3D) {
    let fresh: Drawn[] | null = null;
    const go = (o: THREE.Object3D) => { if (!o.visible) return; if (drawn(o)) { const d = o as Drawn; if (this.seen.get(o) !== d.geometry) { this.seen.set(o, d.geometry); if (!this.held.has(o) && this.lacks(d)) (fresh ??= []).push(d); } } for (const c of o.children) go(c); };
    for (const o of scene.children) go(o); if (!fresh) return;
    const by = new Map<THREE.Material, Drawn[]>(); for (const o of fresh as Drawn[]) { const m = Array.isArray(o.material) ? o.material[0] : o.material; by.set(m, [...(by.get(m) ?? []), o]); } for (const l of by.values()) this.hold(l); /* apart, so that none waits for a slower one */
  }
  /** These have their programs already, so what is like them need not wait, not even a frame. */
  learn(list: THREE.Object3D[]) { for (const o of list) if (drawn(o)) this.know(o as Drawn); }
  private know(o: Drawn) { for (const m of Array.isArray(o.material) ? o.material : [o.material]) { const s = this.built.get(m) ?? new Set(); s.add(variant(o)); this.built.set(m, s); } }
  private lacks(o: Drawn) { const v = variant(o); return (Array.isArray(o.material) ? o.material : [o.material]).some((m) => !this.built.get(m)?.has(v)); }
  private hold(list: Drawn[]) {
    const all = new THREE.Object3D(), casts = list.filter((o) => o.userData.depth && !o.isInstancedMesh).map((o) => new THREE.Mesh(o.geometry, o.userData.depth)); all.children = [...list, ...casts]; /* borrowed: they stay where they are in the scene */
    for (const o of list) { this.held.set(o, o.layers.mask); o.layers.mask = 0; }
    let over = false; const show = () => { if (over) return; over = true; for (const o of list) { o.layers.mask = this.held.get(o)!; this.held.delete(o); this.know(o); } this.onShown(); };
    setTimeout(show, PATIENCE); try { this.compile(all).then(show, show); } catch { show(); }
  }
}
