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

/** How hard a radar pixel says it is raining, 0..1, from the usual colours: blue, green (deeper is heavier), yellow, red, then magenta and white. */
export function echo(r: number, g: number, b: number, a: number): number {
  if (a < 128) return 0;
  // Dull greys and tans are the bottom of the scale, about 10 dBZ and less: dust, insects and the ground round the radar on a clear day. White, at the very top, is brighter.
  if (Math.max(r, g, b) - Math.min(r, g, b) < 80 && Math.max(r, g, b) < 225) return 0;
  if (r > 180 && b > 120) return 1;
  if (r > 150) return g > 190 ? 0.75 : g > 90 ? 0.85 : 0.95;
  if (g > b + 40) return 0.4 + 0.25 * Math.min(1, Math.max(0, (230 - g) / 130));
  return 0.2;
}
/** A radar picture and the ground it covers. */
export interface Radar { rgba: ArrayLike<number>; w: number; h: number; bounds: CloudFeed['bounds'] }
/**
 * Where the cloud is deep: tops far colder than the ground, and wherever radar sees rain, which always falls from cloud. One byte a
 * pixel on the satellite picture's grid. Without it every overcast looks the same from end to end, storm or not.
 */
export function storm(rgba: ArrayLike<number>, w: number, h: number, grey: [number, number][], airC: number, bounds: CloudFeed['bounds'], radar?: Radar | null): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(w * h), air = airC + 273.15;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4, r = rgba[i], g = rgba[i + 1], b = rgba[i + 2]; let v = 0;
    if (rgba[i + 3] >= 128) v = Math.max(r, g, b) - Math.min(r, g, b) > 40 ? 0.55 : 0.45 * smooth(18, 32, air - kelvin(grey, r));
    if (radar) v *= 0.36; // a storm's cold top spreads far past its rain, so where there is radar the rain leads
    if (radar) {
      const lon = bounds.west + ((x + 0.5) / w) * (bounds.east - bounds.west), lat = bounds.north - ((y + 0.5) / h) * (bounds.north - bounds.south), q = radar.bounds;
      const u = Math.floor(((lon - q.west) / (q.east - q.west)) * radar.w), t = Math.floor(((q.north - lat) / (q.north - q.south)) * radar.h);
      if (u >= 0 && t >= 0 && u < radar.w && t < radar.h) { const j = (t * radar.w + u) * 4, e = echo(radar.rgba[j], radar.rgba[j + 1], radar.rgba[j + 2], radar.rgba[j + 3]); if (e) v = Math.max(v, 0.35 + 0.65 * e); }
    }
    out[y * w + x] = Math.round(255 * v);
  }
  return blur(out, w, h, 2);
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
