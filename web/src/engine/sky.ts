import * as THREE from 'three';
import { CENTER } from '../../../shared/model.ts';
import { moonAt } from '../../../shared/astro.ts';
import { CITY, type City } from '../../../shared/city.ts';
import { U } from './env.ts';

const R = Math.PI / 180;
/** Where the Sun (better than 0.1°) and the Moon (about 0.02°) stand. */
export function sunMoon(ms: number, lat: number = CENTER.lat, lon: number = CENTER.lon) {
  const d = ms / 86400000 - 10957.5, g = (357.529 + 0.98560028 * d) * R, q = 280.459 + 0.98564736 * d, L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * R, e = (23.439 - 0.00000036 * d) * R;
  const lst = ((18.697374558 + 24.06570982441908 * d) * 15 + lon) * R, hz = (ra: number, dec: number) => { const H = lst - ra, f = lat * R, alt = Math.asin(Math.sin(f) * Math.sin(dec) + Math.cos(f) * Math.cos(dec) * Math.cos(H)), az = Math.atan2(-Math.sin(H), Math.tan(dec) * Math.cos(f) - Math.sin(f) * Math.cos(H)); return { alt: alt / R, az: ((az / R) % 360 + 360) % 360 }; };
  const eq = (lam: number, b: number) => [Math.atan2(Math.sin(lam) * Math.cos(e) - Math.tan(b) * Math.sin(e), Math.cos(lam)), Math.asin(Math.sin(b) * Math.cos(e) + Math.cos(b) * Math.sin(e) * Math.sin(lam))] as const;
  const m = moonAt(ms, lat, lon); return { sun: hz(...eq(L, 0)), moon: m, phase: m.elongation / 360, illum: m.illum };
}
const dir = (alt: number, az: number, o: THREE.Vector3) => o.set(Math.cos(alt * R) * Math.sin(az * R), Math.sin(alt * R), -Math.cos(alt * R) * Math.cos(az * R));
const S = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** How strongly a full moon high in a clear sky lights the city, for the picture. */
const MOON = 1.35;
/** The way to the Moon, kept clear of the horizon as the Sun's is, for the shadows it casts. */
export const moonShadow = new THREE.Vector3(0, 1, 0);
export interface WeatherLike { tempC?: number; cloud?: number; precipMmH?: number; snowMmH?: number; snowDepthM?: number; visibilityM?: number; windMps?: number; windDir?: number; wx?: string }
/** A keyframe palette by solar altitude, then bent by the actual weather. */
const KEYS: { a: number; sun: number[]; sky: number[]; gnd: number[]; hor: number[]; zen: number[] }[] = [
  { a: -20, sun: [0, 0, 0], sky: [0.014, 0.021, 0.042], gnd: [0.016, 0.014, 0.016], hor: [0.020, 0.026, 0.046], zen: [0.004, 0.008, 0.020] },
  { a: -11, sun: [0, 0, 0], sky: [0.024, 0.035, 0.070], gnd: [0.024, 0.023, 0.032], hor: [0.060, 0.064, 0.115], zen: [0.012, 0.022, 0.058] },
  { a: -5, sun: [0.10, 0.055, 0.07], sky: [0.085, 0.115, 0.215], gnd: [0.05, 0.043, 0.055], hor: [0.46, 0.27, 0.25], zen: [0.05, 0.09, 0.22] },
  { a: -0.5, sun: [2.1, 0.86, 0.36], sky: [0.12, 0.165, 0.30], gnd: [0.12, 0.085, 0.075], hor: [0.95, 0.5, 0.3], zen: [0.11, 0.2, 0.44] },
  { a: 4, sun: [4.2, 2.05, 0.92], sky: [0.185, 0.235, 0.295], gnd: [0.185, 0.135, 0.100], hor: [0.98, 0.70, 0.49], zen: [0.22, 0.36, 0.58] },
  { a: 12, sun: [3.5, 2.45, 1.55], sky: [0.31, 0.37, 0.46], gnd: [0.22, 0.19, 0.17], hor: [0.90, 0.80, 0.68], zen: [0.28, 0.47, 0.70] },
  { a: 28, sun: [2.95, 2.48, 1.92], sky: [0.38, 0.46, 0.56], gnd: [0.27, 0.245, 0.215], hor: [0.80, 0.85, 0.88], zen: [0.28, 0.51, 0.77] },
  { a: 60, sun: [2.7, 2.46, 2.1], sky: [0.45, 0.55, 0.66], gnd: [0.30, 0.28, 0.25], hor: [0.78, 0.86, 0.92], zen: [0.26, 0.50, 0.78] },
];
/**
 * For a city with "daylight" in its city.json: the light of a clear day as photographs from the air have it, held against them surface by surface. The sun high up is
 * nearly white, the sky brighter than anything on the ground, grass and leaves darker than any pavement, and what is pale in the sun comes near white. By `k`, 0 at sunset and at night.
 */
export const DAYLIGHT = { green: [0.385, 0.44, 0.475], /** the sun's own colour */ sun: [1.05, 1, 0.92], white: 0.8, horizon: 1.0, zenith: 0.55, /** the sky as it is looked at, over the one that water and windows mirror */ see: [1.5, 1.7, 2.05], /** how much brighter the haze over far land is */ haze: 1.0, /** and what the sky and the ground give back into the shade */ shade: 0.35, fog: 2.2, /** the exposure and the display curve */ expo: 1.06, lift: 0.55 };
export interface SkyState { /** how far the light of day is in, see DAYLIGHT */ day: number; alt: number; night: number; sunAlt: number; phase: number }
export function applySky(ms: number, w: WeatherLike, season: { leaf: number; autumn: number; spring: number; grass: number; snow: number; wet: number }, moonMs = ms): SkyState {
  const { sun } = sunMoon(ms), moon = moonAt(moonMs, CENTER.lat, CENTER.lon), a = sun.alt; let i = 0; while (i < KEYS.length - 2 && KEYS[i + 1].a < a) i++;
  const k0 = KEYS[i], k1 = KEYS[i + 1], t = Math.min(1, Math.max(0, (a - k0.a) / (k1.a - k0.a))), dark = 1 - (1 - (CITY.night ?? 1)) * S(-3, -13, a), mix = (n: 'sun' | 'sky' | 'gnd' | 'hor' | 'zen') => k0[n].map((v, j) => (v + (k1[n][j] - v) * t) * dark);
  const cl = Math.min(1, w.cloud ?? 0.25), ov = S(0.55, 1, cl), thick = Math.max(ov, Math.min(1, (w.precipMmH ?? 0) * 0.35)), s = mix('sun'), sk = mix('sky'), gd = mix('gnd'), ho = mix('hor'), ze = mix('zen');
  const day = S(-4, 10, a), lum = (c: number[]) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11, gray = (c: number[], k: number, m = 1) => { const l = lum(c); return c.map((v, j) => (v + (l * [0.96, 1, 1.05][j] - v) * k) * m); };
  // the visible disc shifts lower in the sky get a floor so shadows stay long but readable
  dir(Math.max(a, 3.2), sun.az, U.uSunDir.value); dir(a, sun.az, U.uSunSee.value); U.uDusk.value = S(11, 1.5, a) * S(-8, -1.5, a) * (1 - thick * 0.8); const sunK = 1 - thick * 0.86; U.uSunCol.value.fromArray(gray(s, thick * 0.8, sunK));
  const skB = 1 + thick * 0.5 * day; U.uSkyCol.value.fromArray(gray(sk, thick * 0.75, skB)); U.uGndCol.value.fromArray(gray(gd, thick * 0.6, 1 + thick * 0.25)); U.uHorizon.value.fromArray(gray(ho, thick * 0.85, 1 - thick * 0.2)); U.uZenith.value.fromArray(gray(ze, thick * 0.85, 1 + thick * 0.2 * day));
  /* at twilight the distance goes blue, not pink, so warm light in the foreground stands against it */ const tw = 0.34 * S(9, 1, a) * S(-12, -4, a);
  const fogc = gray(ho, thick * 0.8 + 0.1, 0.92 - thick * 0.12).map((v, j) => v * (0.72 - tw) + ze[j] * (0.28 + tw)); U.uFogCol.value.fromArray(fogc);
  const vis = w.visibilityM ?? 16000; U.uHaze.value = Math.min(0.9, S(9000, 400, vis) * 0.85 + (w.wx === 'fog' ? 0.15 : 0)); U.uFogDen.value = 0.000016 + S(12000, 500, vis) * 0.00022 + thick * 0.000008;
  dir(moon.alt, moon.az, U.uMoonDir.value); dir(moon.sunAlt, moon.sunAz, U.uMoonSun.value); U.uMoonRad.value = moon.radius * R;
  // By its phase, its distance and the air it comes through. The eye, opening up in the dark, sees differences in light far smaller than they are, and so does this: by the square root.
  const air = 1 / (Math.sin(Math.max(0, moon.alt) * R) + 0.15 * (Math.max(0, moon.alt) + 3.885) ** -1.253), moonNow = Math.sqrt(moon.light * 10 ** (-0.08 * air)) * S(-0.8, 1.5, moon.alt) * (1 - thick * 0.9) * dark;
  U.uMoon.value = moonNow * MOON * (1 - day); U.uMoonSh.value = S(-6, -9, a); dir(Math.max(moon.alt, 6), moon.az, moonShadow); U.uMoonUp.value = (1 - thick * 0.95) * (1 - 0.8 * day);
  const wash = moonNow * S(-6, -14, a); [0.004, 0.0055, 0.0095].forEach((v, j) => { U.uSkyCol.value.setComponent(j, U.uSkyCol.value.getComponent(j) + v * wash); U.uZenith.value.setComponent(j, U.uZenith.value.getComponent(j) + v * wash * 0.4); });
  const lampThr = S(3.5, -3.5, a + (thick > 0.6 ? -2.5 : 0)); /* the city lights up through sunset, earlier under heavy cloud */ U.uLamps.value = lampThr; U.uNight.value = S(0, -10, a); U.uCloud.value = cl;
  U.uLeaf.value = season.leaf; U.uAutumn.value = season.autumn; U.uSpring.value = season.spring; U.uGrass.value = season.grass; U.uSnow.value = season.snow; U.uWet.value = season.wet;
  U.uWave.value = Math.min(1, (w.windMps ?? 3) / 13); const wd = ((w.windDir ?? 230) + 180) * R; U.uWind.value.set(Math.sin(wd), -Math.cos(wd));
  const full = CITY.daylight ? S(3, 22, a) * (1 - thick * 0.6) : 0, D = DAYLIGHT; if (full > 0) {
    const c = U.uSunCol.value, l = c.x * 0.3 + c.y * 0.59 + c.z * 0.11, w = full * D.white; c.set(c.x + (l * D.sun[0] - c.x) * w, c.y + (l * D.sun[1] - c.y) * w, c.z + (l * D.sun[2] - c.z) * w);
    U.uHorizon.value.multiplyScalar(1 + D.horizon * full); U.uZenith.value.multiplyScalar(1 + D.zenith * full); U.uFogCol.value.multiplyScalar(1 + D.haze * full); U.uFogDen.value *= 1 + (D.fog - 1) * full; U.uSkyCol.value.multiplyScalar(1 + D.shade * full); U.uGndCol.value.multiplyScalar(1 + D.shade * full);
  }
  const open = full * (1 - thick); U.uSkySee.value.set(1 + (D.see[0] - 1) * open, 1 + (D.see[1] - 1) * open, 1 + (D.see[2] - 1) * open); // under a closed cover of cloud the sky stays grey
  U.uGreen.value.set(D.green[0], D.green[1], D.green[2], CITY.daylight ? S(-4, 8, a) : 0);
  return { day: full, alt: a, night: U.uNight.value, sunAlt: a, phase: moon.elongation / 360 };
}
/**
 * Phenology for a northern temperate city (tuned on Boston) by day of year (leaf-out late April, peak colour ~Oct 20, bare by late November).
 * A city's `seasons` moves it: "south" is the same calendar six months on, and "evergreen" is always in leaf.
 */
export function phenology(ms: number, seasons: City['seasons'] = CITY.seasons ?? 'north') {
  if (seasons === 'evergreen') return { leaf: 1, autumn: 0, spring: 0, grass: 1 };
  const d = new Date(ms); let doy = (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1;
  if (seasons === 'south') doy = (doy + 182) % 365 + 1;
  const out = S(108, 140, doy), fall = 1 - S(298, 332, doy);
  return { leaf: Math.max(0.0, Math.min(out, fall)), autumn: S(262, 292, doy), spring: S(104, 118, doy) * (1 - S(125, 148, doy)), grass: Math.min(S(88, 122, doy), 1 - S(305, 345, doy) * 0.85) };
}

export type SeasonName = 'spring' | 'summer' | 'autumn' | 'winter';
/** The day of the year the fields are at: of the season a visitor chose, or today. Not of the weather chosen, as snow does not cut the corn. The
 * days are picked to show the most: shoots in spring beside ground still bare, everything tall in summer, half of it cut in autumn. */
const FIELD_DAY = { spring: 145, summer: 208, autumn: 283, winter: 15 };
export function fieldDay(ms: number, season: SeasonName | null, seasons: City['seasons'] = CITY.seasons ?? 'north') {
  if (season) return (FIELD_DAY[season] + (seasons === 'south' ? 182 : 0)) % 365; // dates in city.json are the calendar's, so a southern summer is in January
  const d = new Date(ms); return Math.min(365, (Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) - Date.UTC(d.getUTCFullYear(), 0, 1)) / 864e5 + 1);
}
const LOOK = { spring: { leaf: 0.7, autumn: 0, spring: 1, grass: 0.9 }, summer: { leaf: 1, autumn: 0, spring: 0, grass: 1 }, autumn: { leaf: 0.95, autumn: 1, spring: 0, grass: 0.8 }, winter: { leaf: 0, autumn: 0, spring: 0, grass: 0.35 } };
/** The leaves and grass to show: of the season a visitor chose, whatever the weather chosen with it; or bare for a preview of snow alone; or of today. */
export const leaves = (season: SeasonName | null, weather: string | null, today: ReturnType<typeof phenology>) => (season ? LOOK[season] : weather === 'flurries' || weather === 'snow' || weather === 'blizzard' ? { leaf: 0, autumn: 1, spring: 0, grass: 0.2 } : today);
