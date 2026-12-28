import * as THREE from 'three';
import { U } from './env.ts';
import { leanFile } from './lean.ts';

/**
 * Trees from afar. Single trees are drawn only near by; the ground beyond takes their colour, whatever it is that season, from one small picture of
 * how much of it lies under crowns (city.json "canopy", made by tools/bake/canopy.py). It is fetched once the city stands, and without it the ground is as it was.
 */
/** The same for the street lamps at night (city.json "glow", made by tools/bake/lampglow.py): light on the ground wherever single lamps are too far off. */
export async function loadGlow(c: { url: string; box: number[] }): Promise<boolean> {
  const r = await fetch(c.url).catch(() => null); if (!r?.ok) return false;
  const t = new THREE.Texture(await createImageBitmap(await r.blob())); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  U.uCityGlow.value = leanFile(t); U.uGlowBox.value.set(c.box[0], c.box[1], c.box[2], c.box[3]); U.uGlowOn.value = 1; return true;
}
export async function loadCanopy(c: { url: string; small?: string; box: number[] }, little = false): Promise<boolean> {
  const r = await fetch((little && c.small) || c.url).catch(() => null); if (!r?.ok) return false;
  const t = new THREE.Texture(await createImageBitmap(await r.blob())); t.format = THREE.RedFormat; /* a quarter of the memory */ t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  U.uCanopy.value = leanFile(t); U.uCanopyBox.value.set(c.box[0], c.box[1], c.box[2], c.box[3]); U.uCanopyOn.value = 1; return true;
}
