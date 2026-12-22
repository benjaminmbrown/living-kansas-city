/**
 * Reading a satellite infrared picture as cloud cover. A feed puts `clouds` in the live data: { url, t, maxAgeMs, bounds, grey }.
 * Infrared shows temperature, so cloud is what is well below the air temperature at the ground. Cities with no such feed, and
 * any doubt (old picture, no temperature, the station's sky says otherwise), leave the drawn clouds as they are.
 */
export interface CloudFeed { url: string; t: number; maxAgeMs: number; bounds: { west: number; south: number; east: number; north: number }; grey: [number, number][] }

export const usable = (f: CloudFeed | undefined, now: number): f is CloudFeed => !!f?.url && !!f.bounds && f.grey?.length > 1 && now - f.t <= f.maxAgeMs;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** Brightness temperature of a grey level; `grey` runs from light (cold) to dark (warm). */
function kelvin(grey: [number, number][], g: number) {
  if (g >= grey[0][0]) return grey[0][1];
  for (let i = 1; i < grey.length; i++) if (g >= grey[i][0]) { const [g0, k0] = grey[i - 1], [g1, k1] = grey[i]; return k0 + ((g0 - g) / (g0 - g1)) * (k1 - k0); }
  return grey[grey.length - 1][1];
}

/** One byte of cloud per pixel, softened; null when most of the picture is blank. `airC` is the air temperature at the ground. */
export function cover(rgba: ArrayLike<number>, w: number, h: number, grey: [number, number][], airC: number): Uint8Array<ArrayBuffer> | null {
  const out = new Uint8Array(w * h), air = airC + 273.15; let seen = 0;
  for (let i = 0; i < w * h; i++) {
    const r = rgba[i * 4], g = rgba[i * 4 + 1], b = rgba[i * 4 + 2]; if (rgba[i * 4 + 3] < 128) continue; seen++;
    if (Math.max(r, g, b) - Math.min(r, g, b) > 40) out[i] = 255; // the color part of the ramp: colder than any grey
    // the ramp repeats its darker greys for ground above 300 K (27 C), so they count for less as the day warms, then not at all
    else out[i] = Math.round(255 * smooth(7, 16, air - kelvin(grey, r)) * (r > 120 ? 1 : 1 - smooth(17, 23, airC)));
  }
  return seen < (w * h) / 2 ? null : blur(blur(out, w, h, 4), w, h, 4);
}

function blur(a: Uint8Array<ArrayBuffer>, w: number, h: number, R: number) {
  const pass = (src: Uint8Array<ArrayBuffer>, n: number, m: number, step: number, line: number) => {
    const dst = new Uint8Array(src.length), at = (j: number, i: number) => src[j * line + Math.min(n - 1, Math.max(0, i)) * step];
    for (let j = 0; j < m; j++) { let s = 0; for (let i = -R; i <= R; i++) s += at(j, i); for (let i = 0; i < n; i++) { dst[j * line + i * step] = Math.round(s / (2 * R + 1)); s += at(j, i + R + 1) - at(j, i - R); } }
    return dst;
  };
  return pass(pass(a, w, h, 1, w), h, w, w, 1);
}

/**
 * False when the picture over the middle of the map flatly contradicts the observed sky (0..1): low cloud or fog near the
 * ground's temperature does not show, and cold or snowy ground can pass for cloud. `u`, `v` is the map centre in the picture.
 */
export function agrees(a: Uint8Array, w: number, h: number, u: number, v: number, observed: number | undefined) {
  if (observed === undefined) return true;
  let n = 0, c = 0;
  for (let y = Math.max(0, Math.round((v - 0.12) * h)); y < Math.min(h, (v + 0.12) * h); y++) for (let x = Math.max(0, Math.round((u - 0.1) * w)); x < Math.min(w, (u + 0.1) * w); x++) { n++; if (a[y * w + x] > 64) c++; }
  const seen = n ? c / n : 0;
  return !(observed >= 0.6 && seen < 0.25) && !(observed <= 0.15 && seen > 0.6);
}
