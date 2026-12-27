import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { GROUND } from './gardens.ts';
import { updated } from './_updated.ts';

/**
 * Mountain bike trails, and the shared and bridle trails of parks mapped in detail, drawn along their lines in the colour of their rating, from play/trails.json (OpenStreetMap, by bake/trails.py, which
 * says where the ratings and rules come from). Each trail is one place with its lines in `paths`; its marker stands halfway along the longest.
 * Each trail system has a place of its own with how to get there. Whether a trail is open changes with the weather and is not known here, so
 * each card links the trail builder's status page for that system.
 */
const FILE = new URL('../../play/trails.json', import.meta.url), /** the walking trails of the arboretum, by bake/gardens.py */ GARDENS = new URL('../../play/gardens.json', import.meta.url);
/** the colours of the trail builder's own maps; a trail nobody has rated is tan */
export const COLOR: Record<string, string> = { 'Very easy': '#3fae5a', Easy: '#3fae5a', Challenging: '#3f8fd0', Difficult: '#e08a3a', 'Very difficult': '#c93a3a', 'Expert only': '#e3c52f' };
export const UNRATED = '#c9a878';
export interface Trail { id: string; name: string; system: string; url: string; rating?: string; grade?: string; rater?: 'map' | 'osm'; scale?: number; direction?: string; who?: string; ebike?: boolean; metres?: number; paths?: [number, number][][]; parking?: boolean; shared?: boolean; kind?: string; surface?: string; note?: string; /** the length its own park gives, where the map's is another */ stated?: string; head?: boolean; trails?: number; go?: string; missing?: string[]; lat?: number; lon?: number }

const miles = (m?: number) => { const n = (m ?? 0) / 1609.344; return n ? `${n < 0.095 ? n.toFixed(2) : n.toFixed(1)} miles` : undefined; };
export function toEntity(t: Trail, asOf: string, /** the outline of the grounds it lies in */ ground?: string): Entity | null {
  const line = t.paths?.[0], [lat, lon] = line?.length ? line[Math.floor(line.length / 2)] : [t.lat, t.lon], label = plain(t.name, 100);
  if (!label || lat == null || lon == null || !inBounds(lat, lon)) return null;
  const ride = 'Stay off when muddy or closed. Check the trail status first.', eBikes = t.ebike ? 'On Urban Trail Co\'s list of eBike trails' : undefined, end = { from: 'OpenStreetMap', lastUpdated: updated(asOf), layer: 'trail', url: t.url, ground };
  const props = t.parking ? { type: 'Trail parking', at: t.system, beforeYouRide: t.note, ...end }
    : t.head ? { type: 'Trail system', trails: t.trails, length: miles(t.metres), gettingThere: t.go, eBikes, notDrawn: t.missing?.join(', '), beforeYouRide: ride, ...end }
    : t.shared ? { type: t.kind ?? 'Shared trail', at: t.system, openTo: t.who, surface: t.surface, length: miles(t.metres), parkSays: t.stated, beforeYouGo: t.note, ...end, color: UNRATED, paths: t.paths }
    : { type: 'Mountain bike trail', at: t.system, difficulty: t.grade ?? t.rating ?? (t.scale != null ? `Not rated; ${t.scale} on the 0 to 6 singletrail scale` : 'Not rated'), direction: t.direction, openTo: t.who, eBikes, length: miles(t.metres), beforeYouRide: ride, ...end, color: t.rating ? COLOR[t.rating] : UNRATED, paths: t.paths };
  return { id: `kc-trails:${t.id}`, kind: 'place', source: 'kc-trails', basis: 'observed', label, lat, lon, t: Date.parse(asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
type File = { asOf: string; trails: Trail[] };
export const load = () => JSON.parse(readFileSync(FILE, 'utf8')) as File;
export const walks = () => JSON.parse(readFileSync(GARDENS, 'utf8')) as File;

export default defineAdapter({
  id: 'kc-trails',
  version: 9,
  intervalMs: 86400e3,
  async poll(ctx) {
    const out = [load(), walks()].flatMap((d, i) => d.trails.map((t) => toEntity(t, d.asOf, i ? GROUND : undefined))).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('trails.json holds no usable trails');
    ctx.setEntities(out);
  },
});
