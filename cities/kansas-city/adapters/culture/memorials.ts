import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/** Memorials, monuments and historical markers from play/memorials.json (OpenStreetMap, by bake/memorials.py): what one is called, its kind and where it stands. What is written on it is not copied. */
export interface Row { id: string; name: string; type: string; at: string; year?: string; lat: number; lon: number; url?: string; /** the map only says that it is a historical marker */ bare?: boolean }
export function toEntity(r: Row, asOf: string): Entity | null {
  const label = plain(r.name, 110); if (!label || !inBounds(r.lat, r.lon)) return null;
  const props = { type: r.type, year: r.year, at: r.at, note: r.bare ? 'OpenStreetMap does not say what this marker is about' : undefined, from: 'OpenStreetMap', lastUpdated: updated(asOf), url: r.url };
  return { id: `kc-memorials:${r.id}`, kind: 'place', source: 'kc-memorials', basis: 'observed', label, lat: r.lat, lon: r.lon, t: Date.parse(asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(new URL('../../play/memorials.json', import.meta.url), 'utf8')) as { asOf: string; places: Row[] };

export default defineAdapter({
  id: 'kc-memorials',
  version: 1,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.places.map((r) => toEntity(r, d.asOf)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('memorials.json holds no usable places');
    ctx.setEntities(out);
  },
});
