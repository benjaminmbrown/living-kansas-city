import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/**
 * School sports fields one by one, from play/schools.json (OpenStreetMap, by bake/school_fields.py, which says what was read by hand). A field's
 * edge is drawn on the ground, and clicking inside it opens its card. play.json counts the same fields per school and sport, for the layers of one sport.
 */
const FILE = new URL('../../play/schools.json', import.meta.url);
export interface Row { id: string; name: string; type: string; at: string; level: string; mark: string; color: string; area: string; surface?: string; lit?: boolean; /** the schools of one site */ shared?: string[]; lat: number; lon: number; path: [number, number][] }

export function toEntity(r: Row, asOf: string): Entity | null {
  const label = plain(r.name, 100); if (!label || !inBounds(r.lat, r.lon)) return null;
  const props = {
    type: r.type, at: r.at, area: `${r.area}${r.area === 'Middle' ? '' : ' side'} of the grounds`, sharedGrounds: r.shared && `With ${r.shared.filter((s) => s !== r.at).join(' and ')}. Which school uses this field is read from the layout.`, access: 'At a school: may be closed to the public',
    surface: r.surface, lights: r.lit ? 'Yes' : undefined, from: 'OpenStreetMap', lastUpdated: updated(asOf), mark: r.mark, color: r.color, path: r.path, layer: 'school-field',
  };
  return { id: `kc-schoolfields:${r.id}`, kind: 'place', source: 'kc-schoolfields', basis: 'observed', label, lat: r.lat, lon: r.lon, t: Date.parse(asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(FILE, 'utf8')) as { asOf: string; places: Row[] };

export default defineAdapter({
  id: 'kc-schoolfields',
  version: 1,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.places.map((r) => toEntity(r, d.asOf)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('schools.json holds no usable places');
    ctx.setEntities(out);
  },
});
