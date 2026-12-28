/**
 * Crowns no survey could have meant. A laser survey flown over bare trees with few points a square metre sees only the middle of each crown: the trees
 * come out as tall as their neighbours and half as wide, and a whole part of town looks thinned out, cut off along the edge of that survey. So a crown is never
 * much narrower than a tree of its height has in a town. tools/bake/canopy.py follows the same rule, or the ground from afar would not match the trees.
 */
/** the least radius of a crown for each metre of height, and how much of what is missing is made up */
export const SPREAD = 0.2, MADE_UP = 0.8;
export function crownOf(tall: number, crown: number): number { const least = tall * SPREAD; return crown > 0 && crown < least ? Math.min(255, Math.round(crown + (least - crown) * MADE_UP)) : crown; }
/** `t` rows of x, y, z and height, and `c` the radii, both in decimetres. */
export function widen(t: Int16Array, c: Uint8Array) { for (let i = 0; i < c.length; i++) c[i] = crownOf(t[i * 4 + 3], c[i]); }
