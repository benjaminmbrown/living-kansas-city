import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { table, U } from '../web/src/engine/env.ts';
import { groundMaterial, MATS } from '../web/src/engine/ground.ts';

// A list of vectors is packed into numbers by three.js each time it is sent, and the ground's are sent for every square of the map that is drawn, hundreds in a picture.
describe('tables for the shaders', () => {
  it('are plain numbers in the ground, not lists of vectors', () => { for (const m of ['base', 'overlay', 'far', 'faroverlay'] as const) for (const [k, u] of Object.entries(groundMaterial(m).uniforms)) expect(Array.isArray(u.value), k).toBe(false); });
  it('keep their order: each ground has its own three numbers, where the shader looks for them', () => { const c = new THREE.Color('#b56a50'), at = MATS.track! * 3, p = groundMaterial('base').uniforms.uPal!.value as Float32Array; expect(p.length).toBe(44 * 3); [c.r, c.g, c.b].forEach((v, i) => expect(p[at + i]).toBeCloseTo(v, 5)); });
  it('have the length the shader asks for', () => { expect((U.uAreaPal.value as Float32Array).length).toBe(24 * 3); expect([...table([new THREE.Vector4(1, 2, 3, 4), new THREE.Vector4(5, 6, 7, 8)])]).toEqual([1, 2, 3, 4, 5, 6, 7, 8]); });
});
