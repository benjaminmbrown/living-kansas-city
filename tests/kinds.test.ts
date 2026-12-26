import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { fit, kindsOf, plural, type Raw, sortKinds, typed } from '../web/src/live/kinds.ts';

const at = (kind: string, name: string, x: number, z: number, many?: number): Raw => ({ kind, name, sub: '', x, z, many, open: () => {} });
const best = (q: string, l: Raw[]) => typed(q, sortKinds(l).values()).map((t) => t.kind.name);

describe('kinds of place in the search', () => {
  const l = [at('Skate park', 'A', 0, 0), at('Skate park', 'B', 5000, 0), at('Library', 'C', 0, 9000), at('Place of worship', 'D', 0, 0), at('Off-leash dog area', 'E', 0, 0), at('Dog park', 'F', 900, 0), at('Disc golf course', 'G', 0, 0), at('Golf course', 'H', 0, 0), at('Park', 'I', 0, 0)];
  it('are found however people type them', () => {
    for (const q of ['skate park', 'Skate Parks', 'skatepark', 'skateparks', 'skate']) expect(best(q, l)[0], q).toBe('Skate park');
    expect(best('libraries', l)[0]).toBe('Library'); expect(best('churches', l)[0]).toBe('Place of worship'); expect(best('dog parks', l)[0]).toBe('Dog park');
    expect(best('golf', l)).toEqual(['Golf course', 'Disc golf course']); expect(best('parks', l)[0]).toBe('Park'); expect(best('mission', l)).toEqual([]); expect(best('sk', l)).toEqual([]);
  });
  it('keeps places without a name of their own apart, though all are called the same', () => {
    const site = (x: number, plain: boolean): Raw => ({ kind: 'Building site', name: 'Building site', plain, sub: '', x, z: 0, open() {} }), n = (l: Raw[]) => sortKinds(l).get('Building site')!.spots.length;
    expect(n([site(0, true), site(400, true), site(430, true)])).toBe(2); expect(n([site(0, false), site(400, false)])).toBe(1);
  });
  it('join two words for one thing, and put a field for two sports under both', () => {
    expect(sortKinds(l).get('Dog park')!.spots.map((s) => s.name)).toEqual(['E', 'F']);
    expect(kindsOf('Soccer and football field')).toEqual(['Soccer field', 'Football field']); expect(kindsOf('Tennis, pickleball and basketball field')).toEqual(['Tennis court', 'Pickleball court', 'Basketball court']); expect(kindsOf('Baseball & softball field')).toEqual(['Baseball field', 'Softball field']); expect(kindsOf('Skate park')).toEqual(['Skate park']);
  });
  it('pin a row of courts once, and a place two lists have once, but not two places that share a name', () => {
    const k = sortKinds([at('Tennis court', 'Court 1', 0, 0), at('Tennis court', 'Loose Park courts', 30, 20, 5), at('Tennis court', 'Far', 4000, 0), at('Golf course', 'River', 0, 0), at('Golf course', 'River', 700, 0), at('Golf course', 'River', 30000, 0)]);
    expect(k.get('Tennis court')!.spots.map((s) => s.name)).toEqual(['Loose Park courts', 'Far']); expect(k.get('Golf course')!.spots.length).toBe(2);
  });
  it('have a plural people would say', () => { for (const [a, b] of [['Library', 'Libraries'], ['Place of worship', 'Places of worship'], ['Skate park', 'Skate parks'], ['Mini golf', 'Mini golf'], ['Restrooms', 'Restrooms'], ['Batting cage', 'Batting cages'], ['Bowling alley', 'Bowling alleys']]) expect(plural(a)).toBe(b); });
  it('all fit in the part of the map that nothing covers', () => {
    const W = 1200, H = 800, right = 350, p = [{ x: -20000, z: 9000 }, { x: 24000, z: -15000 }, { x: 3000, z: 2000 }];
    for (const [w, h, r, top, near] of [[W, H, right, 40, 1], [390, 844, 0, 130, 1]]) {
      const l = p.map((q) => ({ x: q.x * near, z: q.z * near })), v = fit(l, w, h, 20, r, top), cam = new THREE.PerspectiveCamera(20, w / h, 10, 900000), t = (v.tilt * Math.PI) / 180; cam.position.set(v.x, v.dist * Math.sin(t), v.z + v.dist * Math.cos(t)); cam.lookAt(v.x, 0, v.z); cam.updateMatrixWorld();
      for (const q of l) { const s = new THREE.Vector3(q.x, 0, q.z).project(cam), x = ((s.x + 1) / 2) * w, y = ((1 - s.y) / 2) * h; expect(x).toBeGreaterThan(8); expect(x).toBeLessThan(w - r - 8); expect(y).toBeGreaterThan(top); expect(y).toBeLessThan(h - 8); }
    }
  });
});
