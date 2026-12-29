/** Pins of one layer do not all come at one height of the eye, which looks like a sheet of them switched on: each has its own, spread about the layer's. */
export function own(id: string): number { let h = 2166136261; for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619); h = Math.imul(h ^ (h >>> 15), 2246822507); return ((h ^ (h >>> 13)) >>> 0) / 4294967296; }
/** From half as far out as the layer says to a third farther. */
export const spread = (far: number, own: number) => far * (0.5 + 0.83 * own);
/** How many times farther off a place is than what the view looks at, for a camera `dist` metres from that; near enough to it, 1. In a slanting view it would otherwise count as near all the way to the horizon, and symbols stand there in a row. */
export function away(d: number, dist: number): number { return d > Math.max(4000, dist * 20) ? 1e9 : Math.max(1, d / (dist * 2.5)); }
/** How much of a pin shows at a scale of `mpp` metres a pixel: it fades in over the last fifth before it is all there. */
export const shows = (mpp: number, far: number) => (far === Infinity ? 1 : Math.min(1, Math.max(0, (far - mpp) / (far * 0.2))));
