import * as THREE from 'three';
import { expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { type Tank, Tanks } from '../web/src/live/tanks.ts';
import { Towers } from '../web/src/live/towers.ts';

const engine = () => ({ scene: new THREE.Scene(), frameMs: 16, turn: () => true, city: { heightData: [0], height: () => 0 } }) as any, until = (t: Towers, n: number) => { let k = 0; while (t.own.length !== n && k++ < 1e5) t.update(); t.update(); return k; }, steel = (t: Towers) => (t.group.children[0] as THREE.Mesh).geometry;
/** Kansas City has a hundred masts of thousands of bars: made in one frame they stopped the picture for a second on a phone. */
it.runIf(!!CITY.towers?.length)('builds the towers over several frames, keeps the old ones until the new are ready, and gives every bar', () => {
  const set = CITY.towers!, t = new Towers(engine(), set.slice(0, 1)); until(t, 1); const one = steel(t); expect(one.getAttribute('position').count).toBeGreaterThan(0);
  const more = Array.from({ length: 120 }, (_, i) => ({ ...set[0], name: `m${i}` })); t.add(more); t.update(); expect(t.own.length).toBe(1); expect(steel(t)).toBe(one); expect(until(t, 121)).toBeGreaterThan(1);
  const g = steel(t), n = one.getAttribute('position').count; expect(g.getAttribute('position').count).toBe(n * 121); expect(g.index!.count).toBe(one.index!.count * 121); expect(t.group.children.length).toBe(3); for (const a of ['to', 'look', 'lit', 'tint', 'mid']) expect(g.getAttribute(a).count).toBe(n * 121);
  for (const a of ['to', 'look', 'lit', 'tint']) expect([...g.getAttribute(a).array.slice(0, 400)]).toEqual([...one.getAttribute(a).array.slice(0, 400)]);
});

it('puts up tanks one after the other, and shows them when all are there', () => {
  const en = { ...engine(), casters: [], sDirty: false }, t = new Tanks(en, () => true), tank = (i: number) => ({ id: `t${i}`, name: `Tank ${i}`, kind: 'Water tower', lat: 39 + i / 1000, lon: -94.5, style: 'tank', height: 30, r: 8, paint: '#dddddd', rows: [], asOf: '2026-12-01' }) as unknown as Tank;
  t.add(Array.from({ length: 400 }, (_, i) => tank(i))); t.update(); expect(t.find('t0')).toBeNull(); expect(en.casters.length).toBe(0); let k = 1; while (!en.casters.length && k++ < 1e5) t.update();
  expect(k).toBeGreaterThan(1); expect(t.find('t399')).not.toBeNull(); const g = (en.casters[0] as THREE.Mesh).geometry, who = g.getAttribute('who').array; expect(who[0]).toBe(0); expect(who[who.length - 1]).toBe(399); expect(g.getAttribute('position').count % 400).toBe(0); t.update(); expect(en.casters.length).toBe(1);
});
