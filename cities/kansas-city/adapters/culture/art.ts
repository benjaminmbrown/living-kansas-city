import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/** Public art from play/art.json (OpenStreetMap, by bake/art.py): what a work is called, who made it and where it stands. The works themselves are not drawn. */
export interface Row { id: string; name: string; type: string; at: string; artist?: string; year?: string; medium?: string; lat: number; lon: number; url?: string; /** the map gives it no name */ unnamed?: boolean }
export function toEntity(r: Row, asOf: string): Entity | null {
  const label = plain(r.name, 100); if (!label || !inBounds(r.lat, r.lon)) return null;
  const props = { type: r.type, artist: r.artist, year: r.year, medium: r.medium, at: r.at, note: r.unnamed ? 'OpenStreetMap has no name for this work' : undefined, from: 'OpenStreetMap', lastUpdated: updated(asOf), url: r.url };
  return { id: `kc-art:${r.id}`, kind: 'art', source: 'kc-art', basis: 'observed', label, lat: r.lat, lon: r.lon, t: Date.parse(asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(new URL('../../play/art.json', import.meta.url), 'utf8')) as { asOf: string; works: Row[] };

export default defineAdapter({
  id: 'kc-art',
  version: 2,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.works.map((r) => toEntity(r, d.asOf)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('art.json holds no usable works');
    ctx.setEntities(out);
  },
});
