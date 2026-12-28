import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/** What there is to see and do at the farmstead, from play/farmstead.json (tools/bake/farmstead.py): shapes from OpenStreetMap, facts from the city's pages in our own words. */
export interface Row { id: string; name: string; type: string; say?: string; /** if it can be visited only while the farmstead takes visitors */ season?: true; lat: number; lon: number; edited: string; path?: [number, number][] }
export interface File { asOf: string; read: string; at: string; url: string; places: Row[] }
/** the outline of the farmstead in static/parks/grounds.json, lit while one of its places is picked */ export const GROUND = 'park-w254375616';
export function toEntity(r: Row, d: File): Entity | null {
  const label = plain(r.name, 80); if (!label || !inBounds(r.lat, r.lon)) return null;
  const props = { type: r.type, at: d.at, note: r.say, season: r.season && 'April 1 to October 31, 9 AM to 5 PM', from: /^[wn]\d+$/.test(r.id) ? 'OpenStreetMap, City of Overland Park' : 'City of Overland Park. The place on the map is approximate', lastUpdated: updated(r.edited > d.read ? r.edited : d.read), path: r.path, url: d.url, ground: GROUND, layer: 'zoo' };
  return { id: `kc-farmstead:${r.id}`, kind: 'place', source: 'kc-farmstead', basis: 'observed', label, lat: r.lat, lon: r.lon, t: Date.parse(d.read), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(new URL('../../play/farmstead.json', import.meta.url), 'utf8')) as File;

export default defineAdapter({
  id: 'kc-farmstead',
  version: 2,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.places.map((r) => toEntity(r, d)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('farmstead.json holds no usable places');
    ctx.setEntities(out);
  },
});
