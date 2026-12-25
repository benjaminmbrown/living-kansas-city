import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import { CloseTrees } from '../web/src/engine/tiles.ts';
import { treeUniforms } from '../web/src/engine/trees.ts';

/** A tile of trees at these spots, in metres from its middle at `x`. */
function tile(x: number, at: [number, number][], crown?: number[]): THREE.Mesh {
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('inst', new THREE.InstancedBufferAttribute(new Int16Array(at.flatMap(([e, s]) => [e * 16, 0, s * 16, 120])), 4, true));
  if (crown) g.setAttribute('crown', new THREE.InstancedBufferAttribute(new Uint8Array(crown), 1, false)); g.instanceCount = at.length; const o = new THREE.Mesh(g); o.position.set(x, 0, 0); return o;
}
const cam = new THREE.PerspectiveCamera(50, 1, 1, 5000), seen = new THREE.Frustum();
beforeEach(() => { cam.position.set(0, 20, 0); cam.lookAt(0, 0, -200); cam.updateMatrixWorld(); seen.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)); });
const count = (c: CloseTrees) => (c.mesh.geometry as THREE.InstancedBufferGeometry).instanceCount;

describe('the trees drawn leaf by leaf', () => {
  it('are the ones near by and in view: not those behind the eye, nor far off, where every leaf is wasted work', () => {
    const c = new CloseTrees(); c.pick(cam, seen, [tile(0, [[0, -100], [0, 100], [0, -480]], [31, 32, 33])], 1, 1);
    expect(count(c)).toBe(1); expect(c.mesh.geometry.getAttribute('crown').array[0]).toBe(31); expect(treeUniforms.uNearR.value).toBe(420);
  });
  it('are never more than the device is trusted with, nearest first, and the ring closes in to match, so that no tree is drawn twice or left out', () => {
    const many = Array.from({ length: 1500 }, (_, i): [number, number] => [(i % 30) - 15, -60 - Math.floor(i / 30) * 5]), c = new CloseTrees(); c.pick(cam, seen, [tile(0, many)], 1, 1);
    expect(count(c)).toBe(1000); const r = treeUniforms.uNearR.value, far = Math.max(...many.slice(0, 1000).map(([e, s]) => Math.hypot(e, 20, s))); expect(r).toBeLessThan(420); expect(Math.abs(r - far)).toBeLessThan(6);
    c.pick(cam, seen, [tile(0, many)], 0.4, 1); expect(count(c), 'a slower phone').toBe(Math.min(400, many.filter(([e, s]) => Math.hypot(e, 20, s) <= 168).length));
  });
  it('keep their own place when they come from different tiles, and go when the trees are switched off', () => {
    const c = new CloseTrees(); c.pick(cam, seen, [tile(0, [[0, -100]]), tile(1000, [[-990, -100]])], 1, 1); const o = c.mesh.geometry.getAttribute('org').array; expect(count(c)).toBe(2); expect([o[0], o[3]].sort((a, b) => a - b)).toEqual([0, 1000]);
    c.pick(cam, seen, [], 1, 1); expect([count(c), c.mesh.visible, treeUniforms.uNearR.value]).toEqual([0, false, 0]);
  });
});
