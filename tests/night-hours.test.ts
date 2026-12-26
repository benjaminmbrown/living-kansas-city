import { describe, expect, it } from 'vitest';
import { AWAKE_GLSL } from '../web/src/engine/lamps.ts';
import { sunMoon } from '../web/src/engine/sky.ts';

/** The shader's own text, run as script: what is tested is what is drawn. */
const awake = (() => {
  const body = AWAKE_GLSL.replace('float homeAwake(float own,float hour){', '').replace(/\}\s*$/, '').replace(/float /g, 'let ').replace(/(\d)\.(?!\d)/g, '$1');
  const fract = (x: number) => x - Math.floor(x), step = (a: number, x: number) => (x < a ? 0 : 1), smoothstep = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  return new Function('fract', 'step', 'smoothstep', 'max', 'sqrt', `return (own, hour) => {${body}}`)(fract, step, smoothstep, Math.max, Math.sqrt) as (own: number, hour: number) => number;
})();
/** The share of homes with any light on. */
const lit = (hour: number) => { let n = 0; for (let k = 0; k < 5000; k++) if (awake((k * 0.6180339887) % 1, hour) > 0.02) n++; return n / 5000; };

describe('windows of homes', () => {
  it('are nearly all dark in the middle of the night', () => { for (const h of [1.5, 2, 3, 4, 4.8]) { expect(lit(h), `at ${h}`).toBeLessThan(0.05); expect(lit(h), `at ${h}`).toBeGreaterThan(0.001); } });
  it('are lit in the evening and go out house by house', () => { expect(lit(20)).toBeGreaterThan(0.95); expect(lit(23)).toBeLessThan(0.7); expect(lit(23)).toBeGreaterThan(0.4); expect(lit(0.5)).toBeLessThan(0.25); });
  it('come back on a few at a time from five', () => { expect(lit(5.5)).toBeGreaterThan(0.01); expect(lit(5.5)).toBeLessThan(0.12); expect(lit(6.5)).toBeGreaterThan(lit(5.5)); expect(lit(7.5)).toBeGreaterThan(0.5); });
});

/** Sunrise and sunset at 39.0997, -94.5786 as the US Naval Observatory gives them (aa.usno.navy.mil, read 2026-12-26). */
const SUN: [string, number, string, string][] = [['2026-03-20', -5, '07:22', '19:30'], ['2026-06-21', -5, '05:53', '20:48'], ['2026-09-22', -5, '07:06', '19:15'], ['2026-12-26', -6, '07:36', '17:02']];
describe('the sun', () => {
  it.each(SUN)('rises and sets on %s when the Naval Observatory says it does', (day, tz, rise, set) => {
    const at = (hhmm: string) => Date.parse(`${day}T${hhmm}:00Z`) - tz * 3600e3, alt = (ms: number) => sunMoon(ms, 39.0997, -94.5786).sun.alt, HORIZON = -0.833; // the upper edge on the horizon, bent by the air
    expect(alt(at(rise) - 120e3)).toBeLessThan(HORIZON); expect(alt(at(rise) + 120e3)).toBeGreaterThan(HORIZON); expect(alt(at(set) - 120e3)).toBeGreaterThan(HORIZON); expect(alt(at(set) + 120e3)).toBeLessThan(HORIZON);
  });
});
