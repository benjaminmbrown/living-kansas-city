import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { makeNoise } from '../web/src/engine/env.ts';

describe('the noise the ground is made with', () => {
  const t = makeNoise(64);
  it('is read from one of its sizes at a time: blending two doubled the cost of the ground', () => { expect(t.minFilter).toBe(THREE.LinearMipmapNearestFilter); expect(t.anisotropy).toBe(1); });
  it('still has its smaller sizes, or the ground would glitter from afar', () => { expect(t.generateMipmaps).toBe(true); });
  it('repeats without a seam', () => { const d = t.image.data as Uint8Array; let most = 0; for (let y = 0; y < 64; y++) most = Math.max(most, Math.abs(d[y * 64]! - d[y * 64 + 63]!)); expect(most).toBeLessThan(70); expect(t.wrapS).toBe(THREE.RepeatWrapping); });
});
