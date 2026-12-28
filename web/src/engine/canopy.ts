import * as THREE from 'three';
import { U } from './env.ts';

/**
 * Trees from afar. Single trees are drawn only near by; the ground beyond takes their colour, whatever it is that season, from one small picture of
 * how much of it lies under crowns (city.json "canopy", made by tools/bake/canopy.py). It is fetched once the city stands, and without it the ground is as it was.
 */
export async function loadCanopy(c: { url: string; box: number[] }): Promise<boolean> {
  const r = await fetch(c.url).catch(() => null); if (!r?.ok) return false;
  const t = new THREE.Texture(await createImageBitmap(await r.blob())); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  U.uCanopy.value = t; U.uCanopyBox.value.set(c.box[0], c.box[1], c.box[2], c.box[3]); U.uCanopyOn.value = 1; return true;
}
