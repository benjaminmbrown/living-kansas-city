import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { lean, leanFile, leanPicture } from '../web/src/engine/lean.ts';
import { fillWay } from '../web/src/live/ways.ts';

/** Four shapes held 45 MB a second time on a phone, long after the graphics card had them. */
describe('a shape that is only drawn', () => {
  const sent = (g: THREE.BufferGeometry) => { for (const a of [...Object.values(g.attributes), g.index]) (a as any)?.onUploadCallback(); };
  it('keeps its numbers until they are uploaded, then only how many there were', () => {
    const g = lean(new THREE.BoxGeometry()), n = g.attributes.position.count, i = g.index!.count; expect(g.attributes.position.array.length).toBe(n * 3); sent(g);
    expect(g.attributes.position.array).toBe(null); expect(g.index!.array).toBe(null); expect([g.attributes.position.count, g.index!.count]).toEqual([n, i]); });
  it('is measured before that, as the renderer asks for its bounds after the upload', () => { const g = lean(new THREE.BoxGeometry(2, 2, 2)); sent(g); expect(g.boundingSphere!.radius).toBeCloseTo(Math.sqrt(3)); });
  it('trail lines give theirs up, and can be filled again', () => {
    const m = new THREE.Mesh(new THREE.BufferGeometry()); fillWay(m, [0, 0, 0], [1, 1, 1, 1], [0, 0, 0]); sent(m.geometry); expect(m.geometry.attributes.col.array).toBe(null);
    fillWay(m, [1, 2, 3], [1, 1, 1, 1], [0, 0, 0]); expect([...m.geometry.attributes.position.array]).toEqual([1, 2, 3]); });
  it('a picture from a file is let go once drawn, and still says its size', () => { let closed = 0; const t = leanFile(new THREE.Texture({ width: 5, height: 4, close: () => closed++ } as any)); expect(closed).toBe(0); t.onUpdate!(t); expect(closed).toBe(1); expect(t.image).toEqual({ width: 5, height: 4 }); expect(t.onUpdate).toBeNull(); });
  it('a picture keeps its size', () => { const t = leanPicture(new THREE.DataTexture(new Uint8Array(24), 3, 2)); t.onUpdate!(t); expect(t.image).toMatchObject({ width: 3, height: 2, data: null }); });
});
