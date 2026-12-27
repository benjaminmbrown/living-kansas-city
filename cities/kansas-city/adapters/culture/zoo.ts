import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/** The animals, buildings and rides of the zoo, from play/zoo.json (OpenStreetMap, by tools/bake/zoo.py). Each has the day its own mapping was last edited: some are old, and animals move. */
export interface Row { id: string; name: string; type: string; species?: string; lat: number; lon: number; edited: string; path?: [number, number][]; paths?: [number, number][][] }
export interface File { asOf: string; at: string; places: Row[] }
/** Older than this at the time of the extract, a card says so. */ const OLD = 5 * 365.25 * 86400e3;
/** the outline of the zoo in static/parks/grounds.json, lit while one of its places is picked */ export const GROUND = 'park-w502838784';
export function toEntity(r: Row, d: File): Entity | null {
  const label = plain(r.name, 80); if (!label || !inBounds(r.lat, r.lon)) return null; const t = Date.parse(r.edited), old = Date.parse(d.asOf) - t > OLD;
  const moves = ['Miniature railway', 'Sky Safari', 'Kenyan Cruise'].includes(r.name);
  const props = { type: r.type, at: d.at, species: r.species, note: moves ? 'What moves along it on the map is simulated' : old ? 'Mapped some years ago. It may have moved or closed since' : undefined, from: 'OpenStreetMap', lastUpdated: updated(r.edited), path: r.path, paths: r.paths, url: 'https://kansascityzoo.org/', ground: GROUND, layer: 'zoo' };
  return { id: `kc-zoo:${r.id}`, kind: 'place', source: 'kc-zoo', basis: 'observed', label, lat: r.lat, lon: r.lon, t, props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(new URL('../../play/zoo.json', import.meta.url), 'utf8')) as File;

export default defineAdapter({
  id: 'kc-zoo',
  version: 2,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.places.map((r) => toEntity(r, d)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('zoo.json holds no usable places');
    ctx.setEntities(out);
  },
});
