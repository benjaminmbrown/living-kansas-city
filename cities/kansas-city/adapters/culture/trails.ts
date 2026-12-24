import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/**
 * Mountain bike trails, drawn along their lines in the colour of their rating, from play/trails.json (OpenStreetMap, by bake/trails.py, which
 * says where the ratings and rules come from). Each trail is one place with a `path`; its marker stands halfway along.
 * Whether a trail is open changes with the weather and is not known here, so each card links the trail builder's status page.
 */
const FILE = new URL('../../play/trails.json', import.meta.url);
/** the colours of the trail builder's own map */
export const COLOR: Record<string, string> = { Easy: '#3fae5a', Challenging: '#3f8fd0', Difficult: '#e08a3a', 'Very difficult': '#c93a3a' };
export interface Trail { id: string; name: string; system: string; url: string; rating?: string; direction?: string; who?: string; metres?: number; path?: [number, number][]; parking?: boolean; lat?: number; lon?: number }

export function toEntity(t: Trail, asOf: string): Entity | null {
  const [lat, lon] = t.path?.length ? t.path[Math.floor(t.path.length / 2)] : [t.lat, t.lon], label = plain(t.name, 100);
  if (!label || lat == null || lon == null || !inBounds(lat, lon)) return null;
  const miles = t.metres ? t.metres / 1609.344 : 0;
  const props = {
    type: t.parking ? 'Trail parking' : 'Mountain bike trail', at: t.system, difficulty: t.rating, direction: t.direction, openTo: t.who, length: miles ? `${miles < 0.095 ? miles.toFixed(2) : miles.toFixed(1)} miles` : undefined,
    beforeYouRide: t.parking ? 'No parking on Holmes Road. Park here and ride the River Trail south.' : 'Stay off when muddy or closed. Check the trail status first.',
    from: 'OpenStreetMap', lastUpdated: updated(asOf), layer: 'trail', color: t.rating ? COLOR[t.rating] : undefined, path: t.path, url: t.url,
  };
  return { id: `kc-trails:${t.id}`, kind: 'place', source: 'kc-trails', basis: 'observed', label, lat, lon, t: Date.parse(asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(FILE, 'utf8')) as { asOf: string; trails: Trail[] };

export default defineAdapter({
  id: 'kc-trails',
  version: 2,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.trails.map((t) => toEntity(t, d.asOf)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('trails.json holds no usable trails');
    ctx.setEntities(out);
  },
});
