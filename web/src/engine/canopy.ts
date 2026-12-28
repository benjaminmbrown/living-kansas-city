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
/** The index of the pictures of quarries: pixels a side of a square of 1000 metres, the pixels round it, squares in a row, and the squares by their place in tiles. */
export interface PitsFile { picture: string; n: number; pad: number; wide: number; at: [number, number][] }
/** Which place in the picture each square of the city has, counted from 1, and 0 where there is none; row by row from the north west one, which is at `x`, `z` in metres. */
export function pitsAt(f: PitsFile): { x: number; z: number; w: number; h: number; data: Uint8Array } {
  const X = f.at.map((q) => q[0]), Y = f.at.map((q) => q[1]), x0 = Math.min(...X), y1 = Math.max(...Y), w = Math.max(...X) - x0 + 1, h = y1 - Math.min(...Y) + 1, data = new Uint8Array(w * h); f.at.forEach(([x, y], i) => { data[(y1 - y) * w + x - x0] = i + 1; }); return { x: x0 * 1000, z: -(y1 + 1) * 1000, w, h, data };
}
/** What quarries look like from the air (city.json "pits", made by tools/bake/pits.py): rock, green banks, haul roads and ponds, where the map data has an outline alone. */
export async function loadPits(url: string): Promise<boolean> {
  const f = (await fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as PitsFile | null, r = f && (await fetch(url.replace(/[^/]*$/, f.picture)).catch(() => null)); if (!f || !r?.ok) return false;
  const t = new THREE.Texture(await createImageBitmap(await r.blob())); t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  const a = pitsAt(f), at = new THREE.DataTexture(a.data, a.w, a.h, THREE.RedFormat); at.unpackAlignment = 1; at.needsUpdate = true;
  U.uPits.value = leanFile(t); U.uPitsAt.value = at; U.uPitsBox.value.set(a.x, a.z, f.wide, 1); U.uPitsCut.value.set(f.n, f.pad); return true;
}
export async function loadCanopy(c: { url: string; small?: string; box: number[] }, little = false): Promise<boolean> {
  const r = await fetch((little && c.small) || c.url).catch(() => null); if (!r?.ok) return false;
  const t = new THREE.Texture(await createImageBitmap(await r.blob())); t.format = THREE.RedFormat; /* a quarter of the memory */ t.flipY = false; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  U.uCanopy.value = leanFile(t); U.uCanopyBox.value.set(c.box[0], c.box[1], c.box[2], c.box[3]); U.uCanopyOn.value = 1; return true;
}
