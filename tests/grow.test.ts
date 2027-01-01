import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Grow } from '../web/src/engine/grow.ts';
import { Kit, type P3, type RGB } from '../web/src/live/pitches.ts';

describe('shapes put together without waste', () => {
  it('a growing list holds what a plain one does, past its first room', () => { const g = new Grow(4), l: number[] = []; for (let i = 0; i < 1000; i++) { g.push(i, i + 0.5, -i); l.push(i, i + 0.5, -i); } expect(g.length).toBe(3000); expect([...g.done()]).toEqual(l); g.push(...[]); expect(g.length).toBe(3000); });
  it('bars and boards are where vectors would put them, upright, level and slanting ones, and one of no length', () => {
    const c: RGB = [0.1, 0.2, 0.3], ends: [P3, P3][] = [[[1, 2, 3], [1, 5, 3]], [[1, 2, 3], [4, 2, 3]], [[1, 2, 3], [-2, 3, 9]], [[1, 2, 3], [1.2, 0, 3.1]], [[1, 2, 3], [1, 2, 3]]];
    for (const [a, b] of ends) {
      const kit = new Kit(), pos: number[] = [], nor: number[] = []; kit.bar(a, b, 0.5, c, 7); const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), up = Math.abs(d.y) > 0.9, u = new THREE.Vector3(up ? 1 : 0, up ? 0 : 1, 0).cross(d).normalize(), w = d.clone().cross(u);
      for (let s = 0; s < 7; s++) { const t = (s / 7) * Math.PI * 2, n = u.clone().multiplyScalar(Math.cos(t)).addScaledVector(w, Math.sin(t)); for (const p of [a, b]) { pos.push(p[0] + n.x * 0.5, p[1] + n.y * 0.5, p[2] + n.z * 0.5); nor.push(n.x, n.y, n.z); } }
      kit.pos.forEach((v, i) => expect(v).toBeCloseTo(pos[i], 9)); kit.nor.forEach((v, i) => expect(v).toBeCloseTo(nor[i], 9)); expect([kit.pos.length, kit.col.length, kit.idx.length]).toEqual([42, 42, 42]);
    }
    const kit = new Kit(), p: P3[] = [[0, 0, 0], [2, 0.5, 0], [2, 1, 3], [0, 0.4, 3]]; kit.board(p, c); const n = new THREE.Vector3(...p[1]).cross(new THREE.Vector3(...p[3])).normalize(); expect(kit.pos).toEqual(p.flat()); for (let i = 0; i < 4; i++) n.toArray().forEach((v, k) => expect(kit.nor[i * 3 + k]).toBeCloseTo(v, 9)); expect(kit.idx).toEqual([0, 1, 2, 0, 2, 3]);
  });
});
