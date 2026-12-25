/** The Sun and the Moon as seen from a place, for the server's almanac and the page's sky. From Meeus, "Astronomical Algorithms" (truncated): Moon to about 0.01 to 0.02°, Sun 0.01°. */
const D = Math.PI / 180, TAU = 2 * Math.PI, wrap = (x: number, m = 360) => ((x % m) + m) % m, sin = (d: number) => Math.sin(d * D), cos = (d: number) => Math.cos(d * D);
export const D2R = D;
export { wrap };
/** Julian date */
export const jd = (ms: number) => ms / 864e5 + 2440587.5;
export function gmst(ms: number): number {
  const T = (jd(ms) - 2451545) / 36525, sec = 67310.54841 + (876600 * 3600 + 8640184.812866) * T + 0.093104 * T * T - 6.2e-6 * T ** 3;
  return ((((sec % 86400) / 240) * D) % TAU + TAU) % TAU;
}
const DT = 69.2e3; // TT − UTC, ms, good for this decade
export const T = (ms: number) => (jd(ms + DT) - 2451545) / 36525;
export interface Pos { ra: number; dec: number; distKm: number }

export function obliquity(t: number) { return 23.4392911 - 0.0130042 * t + 0.00256 * cos(125.04 - 1934.136 * t); }
const nutLon = (t: number) => -0.00478 * sin(125.04 - 1934.136 * t);
export const equ = (lon: number, lat: number, t: number) => {
  const e = obliquity(t); return { ra: wrap(Math.atan2(sin(lon) * cos(e) - Math.tan(lat * D) * sin(e), cos(lon)) / D), dec: Math.asin(sin(lat) * cos(e) + cos(lat) * sin(e) * sin(lon)) / D };
};
/** Apparent ecliptic longitude (°) and distance (AU). */
export function sunEcl(ms: number) {
  const t = T(ms), L = 280.46646 + 36000.76983 * t + 0.0003032 * t * t, M = 357.52911 + 35999.05029 * t - 0.0001537 * t * t, e = 0.016708634 - 0.000042037 * t;
  const C = (1.914602 - 0.004817 * t) * sin(M) + (0.019993 - 0.000101 * t) * sin(2 * M) + 0.000289 * sin(3 * M);
  return { lon: wrap(L + C - 0.00569 + nutLon(t)), r: (1.000001018 * (1 - e * e)) / (1 + e * cos(M + C)), geo: wrap(L + C) };
}
export function sun(ms: number): Pos { const s = sunEcl(ms); return { ...equ(s.lon, 0, T(ms)), distKm: s.r * 149597870.7 }; }

// D, M, M', F, Σl (1e-6°), Σr (1e-3 km)
const LR: number[][] = [[0, 0, 1, 0, 6288774, -20905355], [2, 0, -1, 0, 1274027, -3699111], [2, 0, 0, 0, 658314, -2955968], [0, 0, 2, 0, 213618, -569925], [0, 1, 0, 0, -185116, 48888], [0, 0, 0, 2, -114332, -3149], [2, 0, -2, 0, 58793, 246158], [2, -1, -1, 0, 57066, -152138], [2, 0, 1, 0, 53322, -170733], [2, -1, 0, 0, 45758, -204586], [0, 1, -1, 0, -40923, -129620], [1, 0, 0, 0, -34720, 108743], [0, 1, 1, 0, -30383, 104755], [2, 0, 0, -2, 15327, 10321], [0, 0, 1, 2, -12528, 0], [0, 0, 1, -2, 10980, 79661], [4, 0, -1, 0, 10675, -34782], [0, 0, 3, 0, 10034, -23210], [4, 0, -2, 0, 8548, -21636], [2, 1, -1, 0, -7888, 24208], [2, 1, 0, 0, -6766, 30824], [1, 0, -1, 0, -5163, -8379], [1, 1, 0, 0, 4987, -16675], [2, -1, 1, 0, 4036, -12831], [2, 0, 2, 0, 3994, -10445], [4, 0, 0, 0, 3861, -11650], [2, 0, -3, 0, 3665, 14403], [0, 1, -2, 0, -2689, -7003], [2, 0, -1, 2, -2602, 0], [2, -1, -2, 0, 2390, 10056], [1, 0, 1, 0, -2348, 6322], [2, -2, 0, 0, 2236, -9884], [0, 1, 2, 0, -2120, 5751], [0, 2, 0, 0, -2069, 0], [2, -2, -1, 0, 2048, -4950], [2, 0, 1, -2, -1773, 4130], [2, 0, 0, 2, -1595, 0], [4, -1, -1, 0, 1215, -3958], [0, 0, 2, 2, -1110, 0], [3, 0, -1, 0, -892, 3258]];
const B: number[][] = [[0, 0, 0, 1, 5128122], [0, 0, 1, 1, 280602], [0, 0, 1, -1, 277693], [2, 0, 0, -1, 173237], [2, 0, -1, 1, 55413], [2, 0, -1, -1, 46271], [2, 0, 0, 1, 32573], [0, 0, 2, 1, 17198], [2, 0, 1, -1, 9266], [0, 0, 2, -1, 8822], [2, -1, 0, -1, 8216], [2, 0, -2, -1, 4324], [2, 0, 1, 1, 4200], [2, 1, 0, -1, -3359], [2, -1, -1, 1, 2463], [2, -1, 0, 1, 2211], [2, -1, -1, -1, 2065], [0, 1, -1, -1, -1870], [4, 0, -1, -1, 1828], [0, 1, 0, 1, -1794], [0, 0, 0, 3, -1749], [0, 1, -1, 1, -1565], [1, 0, 0, 1, -1491], [0, 1, 1, 1, -1475], [0, 1, 1, -1, -1410], [0, 1, 0, -1, -1344], [1, 0, 0, -1, -1335]];
export function moonEcl(ms: number) {
  const t = T(ms), Lp = 218.3164477 + 481267.88123421 * t - 0.0015786 * t * t, d = 297.8501921 + 445267.1114034 * t - 0.0018819 * t * t, m = 357.5291092 + 35999.0502909 * t, mp = 134.9633964 + 477198.8675055 * t + 0.0087414 * t * t, f = 93.272095 + 483202.0175233 * t - 0.0036539 * t * t;
  const E = 1 - 0.002516 * t, a1 = 119.75 + 131.849 * t, a2 = 53.09 + 479264.29 * t, a3 = 313.45 + 481266.484 * t; let l = 3958 * sin(a1) + 1962 * sin(Lp - f) + 318 * sin(a2), r = 0, b = -2235 * sin(Lp) + 382 * sin(a3) + 175 * sin(a1 - f) + 175 * sin(a1 + f) + 127 * sin(Lp - mp) - 115 * sin(Lp + mp);
  for (const [x, y, z, w, sl, sr] of LR) { const a = x * d + y * m + z * mp + w * f, k = E ** Math.abs(y); l += sl * k * sin(a); r += sr * k * cos(a); }
  for (const [x, y, z, w, sb] of B) b += sb * E ** Math.abs(y) * sin(x * d + y * m + z * mp + w * f);
  return { lon: wrap(Lp + l / 1e6 + nutLon(t)), lat: b / 1e6, distKm: 385000.56 + r / 1000 };
}
export function moon(ms: number): Pos { const m = moonEcl(ms); return { ...equ(m.lon, m.lat, T(ms)), distKm: m.distKm }; }
/** Moon minus Sun in ecliptic longitude, 0..360. 0 new, 90 first quarter, 180 full. */
export const elongation = (ms: number) => wrap(moonEcl(ms).lon - sunEcl(ms).lon);
/** Topocentric azimuth/elevation (°, no refraction). */
export function altaz(p: Pos, ms: number, lat: number, lon: number) {
  const { ra, dec } = topo(p, ms, lat, lon), H = gmst(ms) / D + lon - ra;
  return { el: Math.asin(sin(lat) * sin(dec) + cos(lat) * cos(dec) * cos(H)) / D, az: wrap(Math.atan2(sin(H), cos(H) * sin(lat) - Math.tan(dec * D) * cos(lat)) / D + 180) };
}
export function topo(p: Pos, ms: number, lat: number, lon: number): Pos {
  const u = Math.atan(0.99664719 * Math.tan(lat * D)), rs = 0.99664719 * Math.sin(u), rc = Math.cos(u), th = gmst(ms) / D + lon;
  const x = p.distKm * cos(p.dec) * cos(p.ra) - 6378.14 * rc * cos(th), y = p.distKm * cos(p.dec) * sin(p.ra) - 6378.14 * rc * sin(th), z = p.distKm * sin(p.dec) - 6378.14 * rs, d = Math.hypot(x, y, z);
  return { ra: wrap(Math.atan2(y, x) / D), dec: Math.asin(z / d) / D, distKm: d };
}
export const separation = (a: Pos, b: Pos) => { const h = Math.sin(((b.dec - a.dec) * D) / 2) ** 2 + cos(a.dec) * cos(b.dec) * Math.sin(((b.ra - a.ra) * D) / 2) ** 2; return (2 * Math.asin(Math.sqrt(h))) / D; };
/** Bisect a continuous angular function for target degrees. */
export function crossing(f: (t: number) => number, target: number, a: number, b: number): number {
  const g = (t: number) => wrap(f(t) - target + 180) - 180; let x = a, y = b; const s = g(x);
  for (let i = 0; i < 50 && y - x > 500; i++) { const m = (x + y) / 2; if (g(m) * s > 0) x = m; else y = m; }
  return Math.round((x + y) / 2);
}
/** What the Moon is called at this elongation. */
export const phaseName = (e: number) => (e < 7 || e > 353 ? 'New moon' : e < 83 ? 'Waxing crescent' : e < 97 ? 'First quarter' : e < 173 ? 'Waxing gibbous' : e < 187 ? 'Full moon' : e < 263 ? 'Waning gibbous' : e < 277 ? 'Last quarter' : 'Waning crescent');
/** Next rise and set within 26 h; h0 is the standard altitude. */
export function riseSet(f: (t: number) => number, now: number, h0: number) {
  let rise: number | undefined, set: number | undefined, prev = f(now) - h0;
  for (let t = now + 5 * 60e3; t < now + 26 * 3600e3 && !(rise && set); t += 5 * 60e3) {
    const cur = f(t) - h0;
    if ((prev < 0) !== (cur < 0)) { const x = Math.round((t - 5 * 60e3 + (5 * 60e3 * prev) / (prev - cur)) / 60e3) * 60e3; if (cur > 0) rise ??= x; else set ??= x; }
    prev = cur;
  }
  return { rise, set };
}

/**
 * Moonlight against that of a full moon at its mean distance, outside the air (after Allen, "Astrophysical Quantities"). A half moon gives
 * about a tenth and not half: its low sun throws long shadows over the rough ground we see.
 */
export function moonlight(phaseAngle: number, distKm: number) { const p = Math.abs(phaseAngle); return 10 ** (-0.4 * (0.026 * p + 4e-9 * p ** 4)) * (384400 / distKm) ** 2; }
/** Where the Moon stands over a place, and how it looks from there. */
export function moonAt(ms: number, lat: number, lon: number) {
  const m = moon(ms), s = sun(ms), h = altaz(m, ms, lat, lon), sh = altaz(s, ms, lat, lon), e = elongation(ms), sep = separation(s, m), distKm = topo(m, ms, lat, lon).distKm;
  return { alt: h.el, az: h.az, /** the way to the Sun, which lights it */ sunAlt: sh.el, sunAz: sh.az, elongation: e, name: phaseName(e), illum: (1 - Math.cos(sep * D)) / 2, distKm, /** degrees from its middle to its edge */ radius: Math.asin(1737.4 / distKm) / D, light: moonlight(180 - sep, distKm) };
}
/** The Moon's middle at rise and set, seen from the ground: half its width and what the air bends (34') below the horizon. */
export const MOON_H0 = -0.833;
/** Next moonrise and moonset. */
export const moonTimes = (ms: number, lat: number, lon: number) => riseSet((t) => altaz(moon(t), t, lat, lon).el, ms, MOON_H0);
/** Days from `ms`, whole ones so that the hour stays, to the nearest night with this elongation: 0 new, 90 first quarter, 180 full, 270 last quarter. */
export function daysToPhase(ms: number, target: number) { let best = 0, off = 999; for (let d = -15; d <= 15; d++) { const x = Math.abs(wrap(elongation(ms + d * 864e5) - target + 180) - 180); if (x < off) { off = x; best = d; } } return best; }
