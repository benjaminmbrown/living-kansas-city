import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from '../culture/_updated.ts';

/**
 * Power and water facilities, police stations, fire stations, city halls and places where waste goes, from facilities/facilities.json (OpenStreetMap, by
 * bake/facilities.py, which says what is left out). Each names its layer: power, water, police, fire, cityhall or waste.
 */
export interface Facility { id: string; layer: string; type: string; name: string; unnamed?: boolean; lat: number; lon: number; at?: string; operator?: string; voltage?: string; runsOn?: string; pumps?: string; status?: string; from?: string; updated?: string; output?: string; url?: string; path?: [number, number][] }
const COLOR: Record<string, string> = { power: '#e0a02e', water: '#3f93c9', waste: '#7d8f4a' };
export function toEntity(f: Facility, asOf: string): Entity | null {
  const label = plain(f.name, 100); if (!label || !inBounds(f.lat, f.lon)) return null;
  const props = { type: f.type, at: f.at, runBy: f.operator, voltage: f.voltage, runsOn: f.runsOn, whatItPumps: f.pumps, output: f.output, status: f.status, name: f.unnamed ? 'Not recorded on the map' : undefined, from: f.from ?? 'OpenStreetMap', lastUpdated: updated(f.updated ?? asOf), layer: `facility-${f.layer}`, url: f.url, color: COLOR[f.layer], path: f.path };
  return { id: `kc-facilities:${f.id}`, kind: 'place', source: 'kc-facilities', basis: 'observed', label, lat: f.lat, lon: f.lon, t: Date.parse(asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(new URL('../../facilities/facilities.json', import.meta.url), 'utf8')) as { asOf: string; places: Facility[] };

export default defineAdapter({
  id: 'kc-facilities',
  version: 3,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.places.map((f) => toEntity(f, d.asOf)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('facilities.json holds no usable places');
    ctx.setEntities(out);
  },
});
