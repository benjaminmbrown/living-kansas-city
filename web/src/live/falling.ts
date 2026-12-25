import { echo, type Radar } from './clouds.ts';

/**
 * How hard it rains, snows, hails or blows at the place in view. The weather station says what is falling and roughly how hard; the radar
 * picture, where there is a recent one, says how hard just here, for a storm is rarely the same across a whole city. Amounts are in
 * millimetres an hour: of water for rain, of new depth for snow.
 */
export interface Reading { wx?: string; precipMmH?: number; snowMmH?: number; hail?: boolean; tempC?: number; windMps?: number; gustMps?: number; visibilityM?: number }
export interface Falling { rain: number; snow: number; hail: number; /** m/s */ wind: number; gust: number; /** how far one sees through what falls here, in metres */ sight: number }

/** Water an hour that a radar colour stands for (the usual relation of echo to rain: 20 dBZ is a sprinkle, 40 heavy, 50 a downpour). */
const RATES: [number, number][] = [[0, 0], [0.2, 0.2], [0.4, 0.8], [0.65, 5], [0.75, 12], [0.85, 24], [0.95, 50], [1, 75]];
const between = (t: [number, number][], x: number) => { for (let i = 1; i < t.length; i++) if (x <= t[i][0]) { const [a, p] = t[i - 1], [b, q] = t[i]; return p + ((q - p) * (x - a)) / (b - a); } return t[t.length - 1][1]; };

/** The rate radar shows at a place, the middle value of the picture's cells around it so that one stray cell says nothing; null outside the picture. */
export function radarRate(r: Radar | null, lat: number, lon: number): number | null {
  if (!r) return null; const b = r.bounds, u = Math.floor(((lon - b.west) / (b.east - b.west)) * r.w), v = Math.floor(((b.north - lat) / (b.north - b.south)) * r.h);
  if (u < 1 || v < 1 || u >= r.w - 1 || v >= r.h - 1) return null; const e: number[] = [];
  for (let y = v - 1; y <= v + 1; y++) for (let x = u - 1; x <= u + 1; x++) { const j = (y * r.w + x) * 4; e.push(echo(r.rgba[j], r.rgba[j + 1], r.rgba[j + 2], r.rgba[j + 3])); }
  return between(RATES, e.sort((a, c) => a - c)[4]);
}

/** What falls at the place in view. `here` is the radar's rate there, null when there is none to ask. */
export function falling(w: Reading, here: number | null): Falling {
  const snowy = (w.snowMmH ?? 0) > 0 || w.wx === 'snow', wet = (w.precipMmH ?? 0) > 0 || w.wx === 'rain' || w.wx === 'sleet' || snowy || !!w.hail, cold = snowy || (!wet && (w.tempC ?? 9) <= 1);
  let water = snowy ? (w.snowMmH ?? 0) / 10 || (w.precipMmH ?? 0) || 0.3 : wet ? w.precipMmH || 0.8 : 0;
  // Rain that the station does not have must be clear on radar, as faint echoes seldom reach the ground. Rain that it does have goes on, lightly, where radar shows none: drizzle and fine snow hardly show.
  if (here !== null) water = here >= 0.8 ? here : wet ? Math.min(water, Math.max(here, 0.6)) : 0;
  const rain = cold ? 0 : water, snow = cold ? water * 10 : 0, wind = w.windMps ?? 3;
  return { rain, snow, hail: w.hail && water > 0 ? 1 : 0, wind, gust: Math.max(wind, w.gustMps ?? wind * 1.3), sight: rain > 2 ? 24000 / rain ** 0.75 : snow > 1 ? 9000 / snow ** 0.75 : 16000 };
}

/** How full of drops the air is, 0..1, from a sprinkle to a downpour. */
export const drops = (mmH: number) => (mmH <= 0 ? 0 : Math.min(1, 0.16 + 0.24 * Math.log2(1 + mmH / 1.4)));
/** How full of flakes, 0..1, from flurries to snow in which one cannot see across the street. */
export const flakes = (mmH: number) => (mmH <= 0 ? 0 : Math.min(1, 0.14 + 0.22 * Math.log2(1 + mmH / 3)));
/** The wind just now: it rises to its gusts and falls back, never still for long. */
export const blowing = (wind: number, gust: number, t: number) => { const s = Math.sin(t * 0.37) + 0.6 * Math.sin(t * 0.83 + 1.7) + 0.4 * Math.sin(t * 1.9 + 0.6); return wind + (gust - wind) * Math.min(1, Math.max(0, s * 0.55 + 0.25)); };

/** Weather to try out, whatever it is like outside. */
const TRY = {
  clear: { name: 'Clear', cloud: 0.2 },
  drizzle: { name: 'Light rain', wx: 'rain', precipMmH: 0.9, cloud: 0.95, visibilityM: 11000, tempC: 11, windMps: 3 },
  rain: { name: 'Rain', wx: 'rain', precipMmH: 5, cloud: 1, visibilityM: 8000, tempC: 11, windMps: 6 },
  downpour: { name: 'Heavy rain', wx: 'thunder', precipMmH: 45, cloud: 1, visibilityM: 1800, tempC: 19, windMps: 11, gustMps: 18 },
  hail: { name: 'Hail', wx: 'thunder', precipMmH: 14, hail: true, cloud: 1, visibilityM: 3500, tempC: 17, windMps: 9, gustMps: 16 },
  flurries: { name: 'Light snow', wx: 'snow', snowMmH: 3, precipMmH: 0.3, cloud: 0.85, visibilityM: 9000, snowDepthM: 0.012, tempC: -2, windMps: 2 },
  snow: { name: 'Snow', wx: 'snow', snowMmH: 12, precipMmH: 1.2, cloud: 0.9, visibilityM: 4000, snowDepthM: 0.12, tempC: -3, windMps: 4 },
  blizzard: { name: 'Heavy snow', wx: 'snow', snowMmH: 45, precipMmH: 4.5, cloud: 1, visibilityM: 700, snowDepthM: 0.3, tempC: -7, windMps: 12, gustMps: 18 },
  gale: { name: 'High wind', cloud: 0.45, tempC: 9, windMps: 17, gustMps: 27 },
  fog: { name: 'Fog', wx: 'fog', visibilityM: 700, cloud: 1, tempC: 8, windMps: 1 },
};
export type Try = keyof typeof TRY;
export const TRIES: Record<Try, Reading & { name: string; cloud: number; snowDepthM?: number }> = TRY;
export const snowTry = (t: string | null) => t === 'flurries' || t === 'snow' || t === 'blizzard';
