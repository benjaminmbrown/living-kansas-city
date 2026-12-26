import { expect, it } from 'vitest';
import { boughMaterial, foliageMaterial } from '../web/src/engine/trees.ts';

/** A leaf faces away from the middle of its crown. The boughs of a tile are placed within the tile, so that middle has to be moved onto the map before it is compared
 * with the leaf's place there; when it was not, every tree of the middle distance was lit from one wrong side and a dark ring lay round the viewer. */
it('measures the middle of a crown where it measures its leaves', () => {
  for (const m of [boughMaterial, foliageMaterial]) { expect(m.vertexShader).toMatch(/vC=\(modelMatrix\*vec4\(foot/); expect(m.fragmentShader).toContain('normalize(vW-vC'); }
});
