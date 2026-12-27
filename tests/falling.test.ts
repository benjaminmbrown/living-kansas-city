import { describe, expect, it } from 'vitest';
import type { Radar } from '../web/src/live/clouds.ts';
import { blowing, drops, falling, flakes, radarRate, TRIES } from '../web/src/live/falling.ts';

/** A radar picture over one degree, dry but for the western half in one colour. */
const picture = (c: [number, number, number]): Radar => { const w = 20, h = 20, rgba = new Uint8ClampedArray(w * h * 4); for (let i = 0; i < w * h; i++) if (i % w < 10) rgba.set([...c, 255], i * 4); return { w, h, rgba, bounds: { west: -95, east: -94, south: 39, north: 40 } }; };
const RED: [number, number, number] = [200, 20, 20], GREEN: [number, number, number] = [20, 200, 30], BLUE: [number, number, number] = [60, 90, 220];

describe('how hard it falls at the place in view', () => {
  it('follows the radar from place to place: a downpour on one side of town, dry on the other', () => {
    const p = picture(RED), west = falling({ wx: 'rain', precipMmH: 5, tempC: 20 }, radarRate(p, 39.5, -94.8)), east = falling({ wx: 'cloudy', tempC: 20 }, radarRate(p, 39.5, -94.2));
    expect(west.rain).toBeGreaterThan(25); expect(east.rain).toBe(0); expect(west.sight).toBeLessThan(3000); expect(falling({ wx: 'rain', precipMmH: 5 }, radarRate(p, 39.5, -94.2)).rain).toBeLessThan(1);
  });
  it('rains where radar shows rain though the station is dry, but not for a faint echo, which seldom reaches the ground', () => { expect(falling({ wx: 'cloudy', tempC: 15 }, radarRate(picture(GREEN), 39.5, -94.8)).rain).toBeGreaterThan(0.7); expect(falling({ wx: 'cloudy', tempC: 15 }, radarRate(picture(BLUE), 39.5, -94.8)).rain).toBe(0); });
  it('is dry where a radar shows only the grey and tan haze round itself on a clear day, which once read as a cloudburst; pink and white still are one', () => {
    for (const c of [[210, 212, 180], [192, 196, 180], [199, 202, 166], [189, 190, 148], [140, 149, 179]] as [number, number, number][]) { const f = falling({ wx: 'clear', tempC: 2 }, radarRate(picture(c), 39.5, -94.8)); expect(f.rain).toBe(0); expect(f.sight).toBe(16000); }
    for (const c of [[255, 255, 255], [230, 60, 220]] as [number, number, number][]) expect(falling({ wx: 'thunder', precipMmH: 9, tempC: 20 }, radarRate(picture(c), 39.5, -94.8)).rain).toBeGreaterThan(50);
  });
  it('keeps the drizzle and flurries a station reports though radar shows none', () => { const p = picture(RED); expect(falling({ wx: 'rain', precipMmH: 1.2 }, radarRate(p, 39.5, -94.2)).rain).toBeGreaterThan(0.3); expect(falling({ wx: 'snow', snowMmH: 3 }, radarRate(p, 39.5, -94.2)).snow).toBeGreaterThan(1); });
  it('is snow below freezing, never both', () => { const f = falling({ wx: 'cloudy', tempC: -4 }, 2); expect(f.snow).toBe(20); expect(f.rain).toBe(0); });
  it('says nothing outside the picture, or with none, and then the station decides', () => { expect(radarRate(picture(RED), 45, -94.8)).toBeNull(); expect(radarRate(null, 39.5, -94.8)).toBeNull(); expect(falling({ wx: 'rain', precipMmH: 5 }, null).rain).toBe(5); });
  it('hails only when hail is reported, and only where something falls', () => { expect(falling({ wx: 'thunder', precipMmH: 10 }, 60).hail).toBe(0); expect(falling({ wx: 'thunder', precipMmH: 10, hail: true }, 30).hail).toBe(1); });
});
describe('strength that shows', () => {
  it('goes up step by step from light to heavy, for rain, snow and wind', () => {
    const rain = (['clear', 'drizzle', 'rain', 'downpour'] as const).map((k) => drops(falling(TRIES[k], null).rain)), snow = (['clear', 'flurries', 'snow', 'blizzard'] as const).map((k) => flakes(falling(TRIES[k], null).snow));
    for (const l of [rain, snow]) for (let i = 1; i < l.length; i++) expect(l[i] - l[i - 1]).toBeGreaterThan(0.15); expect(falling(TRIES.gale, null).gust).toBeGreaterThan(falling(TRIES.rain, null).gust * 2);
  });
  it('blows between its steady speed and its gusts', () => { const v = Array.from({ length: 400 }, (_, i) => blowing(8, 16, i * 0.5)); expect(Math.min(...v)).toBeGreaterThanOrEqual(8); expect(Math.max(...v)).toBeGreaterThan(14); expect(Math.max(...v)).toBeLessThanOrEqual(16); });
});
