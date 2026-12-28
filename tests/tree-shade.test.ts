import { expect, it } from 'vitest';
import { boughMaterial, foliageMaterial, treeMaterial } from '../web/src/engine/trees.ts';

/** A leaf faces away from the middle of its crown. The boughs of a tile are placed within the tile, so that middle has to be moved onto the map before it is compared
 * with the leaf's place there; when it was not, every tree of the middle distance was lit from one wrong side and a dark ring lay round the viewer. */
it('measures the middle of a crown where it measures its leaves', () => {
  for (const m of [boughMaterial, foliageMaterial]) { expect(m.vertexShader).toMatch(/vC=\(modelMatrix\*vec4\(foot/); expect(m.fragmentShader).toContain('normalize(vW-vC'); }
});
/** Near trees once glowed as if a lamp stood by each: in dark woods their trunks were orange. What is left of that light goes by where the city has lamps, and gives way to the lamps' own. */
it('lights no tree by lamps that are not there', () => {
  for (const m of [boughMaterial, foliageMaterial, treeMaterial]) { const body = m.fragmentShader.slice(m.fragmentShader.lastIndexOf('void main()')); expect(body).toContain('stray(alb,vW'); expect(body).not.toMatch(/uLamps\s*\*/); expect(m.fragmentShader).toMatch(/vec3 stray\([^}]*lightIn[^}]*[\s\S]*?uCityGlow/); }
});
