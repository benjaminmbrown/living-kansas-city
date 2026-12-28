import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { MIX } from '../web/src/live/cars.ts';
import { LAYERS } from '../web/src/live/layers.ts';
import { Streets } from '../web/src/live/outing.ts';
import { DRIVEN } from '../web/src/live/parked.ts';
import { Chase, pickMover, Seen, WORDS } from '../web/src/live/movers.ts';

const eye = () => { const c = new THREE.PerspectiveCamera(40, 1, 1, 5000); c.position.set(0, 100, 0); c.up.set(0, 0, -1); c.lookAt(0, 0, 0); c.updateMatrixWorld(true); c.updateProjectionMatrix(); return c; };
describe('following what moves', () => {
  it('stays with the one that was clicked when the order they are drawn in changes and another passes close by', () => {
    const l = new Seen('t'); l.clear(); l.add(1, 0, 0, 0, 5, 'Car'); l.add(2, 10, 0, 0, 5, 'Van'); const c = new Chase(l, 0);
    l.clear(); l.add(2, 1, 0, 0, 5, 'Van'); l.add(1, 2, 0, 0, 5, 'Car'); expect(c.pos()!.x).toBe(2); expect(c.what).toBe('Car');
  });
  it('waits a second for one that is not drawn and then gives up', () => {
    let t = 5000; const l = new Seen('t'); l.clear(); l.add(1, 3, 0, 0, 5, 'Boat'); const c = new Chase(l, 0, () => t); l.clear(); expect(c.pos()!.x).toBe(3); t += 1100; expect(c.pos()).toBeNull();
  });
  it('sets a followed car out on the road it is on, the way it goes, and not on one that crosses', () => {
    const road = (pts: number[][]) => ({ ways: Float64Array.from([0, pts.length, 30, 32, 2, 1]), at: Float32Array.from(pts.flatMap(([x, z], i) => [x, 0, z, i])) }), st = new Streets(() => [{ cx: 0, cz: 0, lanes: [road([[-100, 0], [100, 0]]), road([[0, -100], [0, 100]])] as any }]);
    const w = st.under(3, -1, -1, 0)!; expect(w.ux).toBeCloseTo(-1); expect(w.s).toBeCloseTo(103); const n = st.under(1, -3, 0, 1)!; expect(n.uz).toBeCloseTo(1); expect(n.s).toBeCloseTo(97); expect(st.under(50, 40, 1, 0)).toBeNull();
  });
  it('takes clicks as wide as a thing looks, so that a small one leaves the ground beside it alone', () => {
    const l = new Seen('t'); l.clear(); l.add(1, 0, 0, 0, 2, 'Person'); const at = (x: number) => pickMover(x, 300, 600, 600, eye(), 4, [l]); expect(at(300)?.i).toBe(0); expect(at(309)?.i).toBe(0); expect(at(318)).toBeNull(); l.clear(); l.add(1, 0, 0, 0, 20, 'Boat'); expect(at(340)?.i).toBe(0);
  });
  it('has a word for every kind of vehicle in traffic', () => { for (const k of [...Object.keys(MIX), 'plowing', ...Object.values(DRIVEN)]) expect(WORDS[k], k).toBeTruthy(); });
  it('names what leaves a parking stall by what it is once it drives', () => { const src = readFileSync(new URL('../web/src/live/parked.ts', import.meta.url), 'utf8'); expect(src).toContain('WORDS[DRIVEN[c.k]]'); });
  it('covers every layer of made-up things that move, so that a new one is not forgotten', () => {
    const src = ['main', ...['cars', 'boats', 'rounds', 'herds', 'sites', 'pushback', 'zoo', 'rides', 'parked', 'people'].map((f) => `live/${f}`)].map((f) => readFileSync(new URL(`../web/src/${f}.ts`, import.meta.url), 'utf8')).join('\n');
    for (const l of LAYERS.filter((q) => q.group === 'Moving' && /^simulated/.test(q.note ?? '') && !['trains', 'race'].includes(q.id))) expect(src.includes(`new Seen('${l.id}'`) || src.includes(`, '${l.id}')`) || src.includes(`layer = '${l.id}')`), l.id).toBe(true);
  });
});
