/**
 * The ground as numbers, 1/16 m, row by row from the south. The full grid is megabytes, and nothing can be drawn without the ground, so the server also makes a rough
 * one from it: every few points, in steps of half a metre. The page opens on that, and takes the full one once the first view is there (web/src/engine/tiles.ts).
 */
const LBH3 = 0x4c424833, ROUGH = 0x4c424852; // "LBH3", "LBHR"
/** Undoes "each height less a plane through its left, lower and lower left neighbours". */
function planes(src: Uint8Array, at: number, w: number, h: number, step: number): Int16Array {
  const n = w * h, out = new Int16Array(n);
  for (let r = 0, i = 0; r < h; r++) for (let c = 0, left = 0, corner = 0; c < w; c++, i++) { const z = src[at + i] | (src[at + n + i] << 8), up = r ? out[i - w] : 0; left = out[i] = up + left - corner + ((z >>> 1) ^ -(z & 1)); corner = up; }
  if (step > 1) for (let i = 0; i < n; i++) out[i] *= step; return out;
}
/** The full grid as tools/bake/codec.py packs it, or null when it is an older packing. */
export function fullHeights(buf: ArrayBuffer, w: number, h: number): Int16Array | null { const d = new DataView(buf); return d.getUint32(0) === LBH3 ? planes(new Uint8Array(buf), 8, w, h, d.getUint32(4, true)) : null; }

/** Every `every`th point of a grid, in steps of `step`/16 m. */
export function packRough(full: Int16Array, w: number, h: number, every = 4, step = 8): Uint8Array {
  const rw = Math.floor((w - 1) / every) + 1, rh = Math.floor((h - 1) / every) + 1, n = rw * rh, q = new Int16Array(n), out = new Uint8Array(12 + 2 * n), d = new DataView(out.buffer); d.setUint32(0, ROUGH); d.setUint32(4, step, true); d.setUint32(8, every, true);
  for (let r = 0, i = 0; r < rh; r++) for (let c = 0; c < rw; c++, i++) { const v = (q[i] = Math.round(full[r * every * w + c * every] / step)), up = r ? q[i - rw] : 0, e = v - (up + (c ? q[i - 1] : 0) - (r && c ? q[i - rw - 1] : 0)), z = ((e << 1) ^ (e >> 31)) & 65535; out[12 + i] = z & 255; out[12 + n + i] = z >> 8; }
  return out;
}
export interface Rough { every: number; w: number; h: number; at: Int16Array }
export function unpackRough(buf: ArrayBuffer, w: number, h: number): Rough {
  const d = new DataView(buf); if (buf.byteLength < 12 || d.getUint32(0) !== ROUGH) throw new Error('not rough heights'); const every = d.getUint32(8, true), rw = Math.floor((w - 1) / every) + 1, rh = Math.floor((h - 1) / every) + 1; if (buf.byteLength !== 12 + 2 * rw * rh) throw new Error('rough heights of another city');
  return { every, w: rw, h: rh, at: planes(new Uint8Array(buf), 12, rw, rh, d.getUint32(4, true)) };
}

/** Heights in metres, and as half floats from the north for the graphics card; `half` holds the half float of every number of sixteenths. */
export function ready(h: Int16Array, w: number, rows: number, half: Uint16Array): { data: Float32Array; tex: Uint16Array } {
  const data = new Float32Array(h.length), tex = new Uint16Array(h.length); for (let r = 0; r < rows; r++) for (let c = 0; c < w; c++) { const v = h[r * w + c]; data[r * w + c] = v / 16; tex[(rows - 1 - r) * w + c] = half[v & 65535]; } return { data, tex };
}
