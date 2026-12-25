/** The planets, beside the Sun and Moon of shared/astro.ts: to a few arcminutes. */
import { D2R as D, equ, T, wrap as mod, type Pos } from '../../../../shared/astro.ts';
export * from '../../../../shared/astro.ts';
const sin = (d: number) => Math.sin(d * D), cos = (d: number) => Math.cos(d * D);

// JPL approximate elements, 1800–2050: a, e, i, L, peri, node and rates per century
const EL: Record<string, number[]> = {
  Mercury: [0.38709927, 0.20563593, 7.00497902, 252.2503235, 77.45779628, 48.33076593, 0.00000037, 0.00001906, -0.00594749, 149472.67411175, 0.16047689, -0.12534081],
  Venus: [0.72333566, 0.00677672, 3.39467605, 181.9790995, 131.60246718, 76.67984255, 0.0000039, -0.00004107, -0.0007889, 58517.81538729, 0.00268329, -0.27769418],
  Earth: [1.00000261, 0.01671123, -0.00001531, 100.46457166, 102.93768193, 0, 0.00000562, -0.00004392, -0.01294668, 35999.37244981, 0.32327364, 0],
  Mars: [1.52371034, 0.0933941, 1.84969142, -4.55343205, -23.94362959, 49.55953891, 0.00001847, 0.00007882, -0.00813131, 19140.30268499, 0.44441088, -0.29257343],
  Jupiter: [5.202887, 0.04838624, 1.30439695, 34.39644051, 14.72847983, 100.47390909, -0.00011607, -0.00013253, -0.00183714, 3034.74612775, 0.21252668, 0.20469106],
  Saturn: [9.53667594, 0.05386179, 2.48599187, 49.95424423, 92.59887831, 113.66242448, -0.0012506, -0.00050991, 0.00193609, 1222.49362201, -0.41897216, -0.28867794],
};
export const PLANETS = ['Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn'] as const;
function helio(n: string, t: number) {
  const k = EL[n], v = (i: number) => k[i] + k[i + 6] * t, a = v(0), e = v(1), i = v(2), w = v(4), O = v(5), M = mod(v(3) - w + 180) - 180; let E = M + (e / D) * sin(M);
  for (let j = 0; j < 8; j++) E += (M - (E - (e / D) * sin(E))) / (1 - e * cos(E));
  const x = a * (cos(E) - e), y = a * Math.sqrt(1 - e * e) * sin(E), p = w - O;
  return [(cos(p) * cos(O) - sin(p) * sin(O) * cos(i)) * x + (-sin(p) * cos(O) - cos(p) * sin(O) * cos(i)) * y, (cos(p) * sin(O) + sin(p) * cos(O) * cos(i)) * x + (-sin(p) * sin(O) + cos(p) * cos(O) * cos(i)) * y, sin(p) * sin(i) * x + cos(p) * sin(i) * y];
}
/** Geocentric place of date (with precession and light time), distance and rough visual magnitude. */
export function planet(n: string, ms: number): Pos & { mag: number; elong: number } {
  const t = T(ms); let tau = 0, v = [0, 0, 0], dist = 1; const e = helio('Earth', t); let h = e;
  for (let i = 0; i < 2; i++) { h = helio(n, t - tau / 36525); v = h.map((x, j) => x - e[j]); dist = Math.hypot(...v); tau = dist * 0.0057755; }
  const lon = Math.atan2(v[1], v[0]) / D + 1.396971 * t, lat = Math.asin(v[2] / dist) / D, r = Math.hypot(...h), R = Math.hypot(...e);
  const ph = Math.acos(Math.max(-1, Math.min(1, (r * r + dist * dist - R * R) / (2 * r * dist)))) / D, k = 5 * Math.log10(r * dist);
  const mag = n === 'Mercury' ? -0.36 + k + 0.027 * ph + 2.2e-13 * ph ** 6 : n === 'Venus' ? -4.34 + k + 0.013 * ph + 4.2e-7 * ph ** 3 : n === 'Mars' ? -1.51 + k + 0.016 * ph : n === 'Jupiter' ? -9.25 + k + 0.014 * ph : -8.9 + k + 0.044 * ph;
  const elong = Math.acos(Math.max(-1, Math.min(1, (R * R + dist * dist - r * r) / (2 * R * dist)))) / D;
  return { ...equ(mod(lon), lat, t), distKm: dist * 149597870.7, mag, elong };
}
