import * as THREE from 'three';
import { expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { Towers } from '../web/src/live/towers.ts';

const engine = () => ({ scene: new THREE.Scene(), frameMs: 16, turn: () => true, city: { heightData: [0], height: () => 0 } }) as any, until = (t: Towers, n: number) => { let k = 0; while (t.own.length !== n && k++ < 1e5) t.update(); t.update(); return k; }, steel = (t: Towers) => (t.group.children[0] as THREE.Mesh).geometry;
/** Kansas City has a hundred masts of thousands of bars: made in one frame they stopped the picture for a second on a phone. */
it.runIf(!!CITY.towers?.length)('builds the towers over several frames, keeps the old ones until the new are ready, and gives every bar', () => {
  const set = CITY.towers!, t = new Towers(engine(), set.slice(0, 1)); until(t, 1); const one = steel(t); expect(one.getAttribute('position').count).toBeGreaterThan(0);
  const more = Array.from({ length: 120 }, (_, i) => ({ ...set[0], name: `m${i}` })); t.add(more); t.update(); expect(t.own.length).toBe(1); expect(steel(t)).toBe(one); expect(until(t, 121)).toBeGreaterThan(1);
  const g = steel(t), n = one.getAttribute('position').count; expect(g.getAttribute('position').count).toBe(n * 121); expect(g.index!.count).toBe(one.index!.count * 121); expect(t.group.children.length).toBe(3); for (const a of ['to', 'look', 'lit', 'tint', 'mid']) expect(g.getAttribute(a).count).toBe(n * 121);
  for (const a of ['to', 'look', 'lit', 'tint']) expect([...g.getAttribute(a).array.slice(0, 400)]).toEqual([...one.getAttribute(a).array.slice(0, 400)]);
});
