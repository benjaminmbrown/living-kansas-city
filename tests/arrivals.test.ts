import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Arrivals, PATIENCE } from '../web/src/engine/arrivals.ts';

/** The page stood still for 1.4 s, on a fast computer, when the monuments and stadiums were first drawn. */
describe('something new in the scene', () => {
  afterEach(() => { vi.useRealTimers(); });
  const set = () => { const scene = new THREE.Scene(), city = new THREE.Group(); scene.add(city); const asked: { o: THREE.Object3D; ready: () => void }[] = []; let shown = 0; const a = new Arrivals((o) => new Promise<void>((ready) => asked.push({ o, ready })), () => shown++); return { scene, city, asked, a, look: () => a.look(scene, city), shown: () => shown }; };
  const box = (m: THREE.Material = new THREE.MeshBasicMaterial()) => new THREE.Mesh(new THREE.BoxGeometry(), m), seen = (o: THREE.Object3D) => o.layers.test(new THREE.Layers()), tick = () => new Promise((r) => setTimeout(r));
  it('is not drawn until its program is ready, and then is', async () => { const s = set(), b = box(); s.scene.add(b); s.look(); expect(seen(b)).toBe(false); s.look(); expect(s.asked.length).toBe(1); s.asked[0].ready(); await tick(); expect(seen(b)).toBe(true); expect(s.shown()).toBe(1); });
  it('does not wait for a slower one that came with it', async () => { const s = set(), a = box(), b = box(); s.scene.add(a, b); s.look(); s.asked[1].ready(); await tick(); expect([seen(a), seen(b)]).toEqual([false, true]); });
  it('does not wait when one like it was drawn before', async () => { const s = set(), a = box(), b = box(a.material as THREE.Material); s.scene.add(a); s.look(); s.asked[0].ready(); await tick(); s.scene.add(b); s.look(); expect(seen(b)).toBe(true); expect(s.asked.length).toBe(1); });
  it('waits again when the same material gets a shape that needs another program', async () => { const s = set(), a = box(); s.scene.add(a); s.look(); s.asked[0].ready(); await tick(); a.geometry = new THREE.BoxGeometry(); s.look(); expect(seen(a)).toBe(true); a.geometry = new THREE.BoxGeometry().deleteAttribute('normal'); s.look(); expect(seen(a)).toBe(false); });
  it('is left alone while its layer is off', () => { const s = set(), g = new THREE.Group(), b = box(); g.add(b); g.visible = false; s.scene.add(g); s.look(); expect(s.asked.length).toBe(0); g.visible = true; s.look(); expect(s.asked.length).toBe(1); });
  it('the city itself is not touched: it prepares its own', () => { const s = set(), b = box(); s.city.add(b); s.look(); expect(seen(b)).toBe(true); });
  it('also asks for the program its shadow needs', () => { const s = set(), b = box(), d = new THREE.ShaderMaterial(); b.userData.depth = d; s.scene.add(b); s.look(); expect(s.asked[0].o.children.map((c) => (c as THREE.Mesh).material)).toContain(d); expect(b.parent).toBe(s.scene); });
  it('is shown in the end even if the driver never answers', () => { vi.useFakeTimers(); const s = set(), b = box(); s.scene.add(b); s.look(); vi.advanceTimersByTime(PATIENCE + 1); expect(seen(b)).toBe(true); });
});
