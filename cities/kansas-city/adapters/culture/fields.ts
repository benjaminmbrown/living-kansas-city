import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/**
 * Sports fields and courts of parks, colleges, clubs and churches one by one, and those in no named place, from play/fields.json (OpenStreetMap,
 * by bake/fields.py). School fields are school-fields.ts, two big complexes complexes.ts; no field is in two of them. Drawn and clicked the same way.
 */
const FILE = new URL('../../play/fields.json', import.meta.url);
export interface Row { id: string; name: string; type: string; at?: string; area?: string; mark: string; color: string; access?: string; sport?: string; surface?: string; lit?: boolean; lat: number; lon: number; path: [number, number][] }

export function toEntity(r: Row, asOf: string): Entity | null {
  const label = plain(r.name, 110); if (!label || !inBounds(r.lat, r.lon)) return null;
  const props = {
    type: r.type, at: r.at && plain(r.at, 80), area: r.area && `${r.area}${r.area === 'Middle' ? '' : ' side'} of the grounds`, access: r.access, sport: r.sport, surface: r.surface, lights: r.lit ? 'Yes' : undefined,
    from: 'OpenStreetMap', lastUpdated: updated(asOf), mark: r.mark, color: r.color, path: r.path, layer: 'sports-field',
  };
  return { id: `kc-fields:${r.id}`, kind: 'place', source: 'kc-fields', basis: 'observed', label, lat: r.lat, lon: r.lon, t: Date.parse(asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(FILE, 'utf8')) as { asOf: string; places: Row[] };

export default defineAdapter({
  id: 'kc-fields',
  version: 1,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.places.map((r) => toEntity(r, d.asOf)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('fields.json holds no usable places');
    ctx.setEntities(out);
  },
});
