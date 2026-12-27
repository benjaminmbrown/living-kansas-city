import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/**
 * The arboretum garden by garden, from play/gardens.json (OpenStreetMap, by bake/gardens.py, which says what comes from the city's own map). A marker carries the number the place has on that map,
 * so that it can be used beside the paper one. The trails of the same file are drawn with the others, by trails.ts.
 */
export interface Row { id: string; name: string; type: string; about?: string; url: string; lat: number; lon: number; mark?: string; approximate?: boolean; path?: [number, number][] }
/** its outline in static/parks/grounds.json, lit while one of its places is picked */ export const GROUND = 'park-w132046510';
export const AT = 'Overland Park Arboretum & Botanical Gardens, Overland Park, Kansas';
export function toEntity(r: Row, asOf: string): Entity | null {
  const label = plain(r.name, 100); if (!label || !inBounds(r.lat, r.lon)) return null;
  const props = { type: r.type, at: AT, whatIsThere: r.about, numberOnTheMap: r.mark, position: r.approximate ? "Approximate, from the city's garden map" : undefined, from: 'OpenStreetMap and the City of Overland Park', lastUpdated: updated(asOf), mark: r.mark, path: r.path, url: r.url, ground: GROUND, layer: 'garden' };
  return { id: `kc-gardens:${r.id}`, kind: 'place', source: 'kc-gardens', basis: r.approximate ? 'estimated' : 'observed', label, lat: r.lat, lon: r.lon, t: Date.parse(asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(new URL('../../play/gardens.json', import.meta.url), 'utf8')) as { asOf: string; places: Row[] };

export default defineAdapter({
  id: 'kc-gardens',
  version: 3,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.places.map((r) => toEntity(r, d.asOf)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('gardens.json holds no usable places');
    ctx.setEntities(out);
  },
});
