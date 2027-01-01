import { LAMPS } from './lamps.ts';

/** The lamps of a tile, and its trees as they stand in the tile: rows of [x, height above the sea, z, tenths of a metre tall], and their crowns in tenths. */
export interface ShadeJob { lamps: { x: number; z: number; kind: number }[]; inst: Int16Array; crown?: Uint8Array; /** metres in a step of a tree's place */ unit: number }
/** The shade of a tile's trees; the tile worker does this. */
export function shadesOf({ lamps, inst, crown, unit }: ShadeJob) {
  const n = inst.length / 4, rows = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const h = inst[i * 4 + 3] * 0.1; rows[i * 4] = inst[i * 4] * unit; rows[i * 4 + 1] = inst[i * 4 + 2] * unit; rows[i * 4 + 2] = h; rows[i * 4 + 3] = crown?.[i] ? crown[i] * 0.1 : Math.min(h * 0.35, 6); }
  return shades(lamps, rows);
}
/** The shade each tree throws from the lamps near it: at most the two nearest lamps, which are the ones that matter. Lamps and trees in metres in
 * the tile's frame; `trees` rows of [x, z, height, crown radius]. */
export function shades(lamps: { x: number; z: number; kind: number }[], trees: ArrayLike<number>, most = 12000): { from: Float32Array; wide: Float32Array } {
  const C = 40, at = (a: number, b: number) => a * 4096 + b, grid = new Map<number, typeof lamps>(), from: number[] = [], wide: number[] = [];
  for (const l of lamps) { const k = at(Math.floor(l.x / C), Math.floor(l.z / C)); (grid.get(k) ?? grid.set(k, []).get(k)!).push(l); }
  for (let i = 0; i + 3 < trees.length && wide.length / 4 < most; i += 4) {
    const x = trees[i], z = trees[i + 1], h = trees[i + 2], r = trees[i + 3], near: [number, typeof lamps[0]][] = [];
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const l of grid.get(at(Math.floor(x / C) + a, Math.floor(z / C) + b)) ?? []) { const d = Math.hypot(x - l.x, z - l.z); if (d > 0.8 && d < LAMPS[l.kind].reach) near.push([d, l]); }
    for (const [d, l] of near.sort((p, q) => p[0] - q[0]).slice(0, 2)) {
      // the tip of a tree lower than the lamp shades as far as the line from the lamp over it reaches; a taller one to the end of the light
      const { height: H, reach } = LAMPS[l.kind], end = Math.min(reach, h >= H * 0.95 ? reach : (d * H) / (H - h)), len = end - d; if (len < 1) continue;
      from.push(x, z, ((x - l.x) / d) * len, ((z - l.z) / d) * len); wide.push(Math.min(r, 4), Math.min(3, len / d), 0, 0);
    }
  }
  return { from: new Float32Array(from), wide: new Float32Array(wide) };
}
