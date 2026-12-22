import { METRIC } from '../../../shared/units.ts';

export const COMP = (d: number) => ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'][Math.round((((d % 360) + 360) % 360) / 45) % 8];
/** Numbers only a tracking program wants. */
const HIDE = new Set(['azRate', 'elRate', 'norad', 'elementsAgeH']);
const km = (v: number) => (METRIC ? `${Math.round(v).toLocaleString('en-US')} km` : `${(v / 1.609344 < 10 ? Math.round(v / 0.1609344) / 10 : Math.round(v / 1.609344)).toLocaleString('en-US')} miles`);
const pct = (v: number) => `${Math.round(v * 100)}%`;
const SAY: Record<string, [string, (v: number) => string]> = {
  az: ['Look toward', (v) => COMP(v)], el: ['Above the horizon', (v) => `${Math.round(v)}°`], rangeKm: ['Distance', km], depthKm: ['Depth', km], km: ['Distance', km],
  mag: ['Magnitude', String], zhr: ['Meteors an hour at best', String], moonlight: ['Moonlight', pct], illumination: ['Lit', pct],
};
/** One extra property of an entity as a card row, in words; null when it is not worth a row. Unknown names are only spaced out. */
export function fact(k: string, v: string | number): [string, string] | null {
  if (HIDE.has(k)) return null;
  const s = SAY[k]; if (s && typeof v === 'number') return [s[0], s[1](v)];
  return [k.replace(/([A-Z])/g, ' $1').toLowerCase().replace(/^./, (c) => c.toUpperCase()), String(v)];
}
