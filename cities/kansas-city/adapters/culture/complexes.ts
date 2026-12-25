import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/**
 * Sports complexes field by field, from play/complexes.json (OpenStreetMap, by bake/complexes.py, which says what was read by hand). A field's
 * marker carries its number, as the complex's own signs do, and its edge is drawn on the ground; clicking inside it opens its card.
 */
const FILE = new URL('../../play/complexes.json', import.meta.url);
export interface Row { id: string; name: string; mark: string; type: string; at: string; url: string; lat: number; lon: number; area?: string; color?: string; halves?: string; surface?: string; lit?: boolean; has?: string; approximate?: boolean; unnumbered?: boolean; path?: [number, number][]; /** a disc golf hole's lines, tee to basket, and how long each is */ paths?: [number, number][][]; feet?: number[] }

export function toEntity(r: Row, asOf: string): Entity | null {
  const label = plain(r.name, 100); if (!label || !inBounds(r.lat, r.lon)) return null;
  const props = {
    type: r.type, number: r.unnumbered ? 'None on the park\'s map' : undefined, at: r.at, area: r.area, facilities: r.has, length: r.feet ? `About ${r.feet.join(' or ')} feet, measured along the map` : undefined, splitsInto: r.halves, surface: r.surface, lights: r.lit ? 'Yes' : undefined, position: r.approximate ? 'Approximate' : undefined,
    from: r.approximate ? "The complex's map" : 'OpenStreetMap', lastUpdated: updated(asOf), mark: r.mark, color: r.color ?? (r.mark.length > 3 ? '#a9c4e0' : undefined), path: r.path, paths: r.paths, url: r.url, layer: 'complex',
  };
  return { id: `kc-complexes:${r.id}`, kind: 'place', source: 'kc-complexes', basis: r.approximate ? 'estimated' : 'observed', label, lat: r.lat, lon: r.lon, t: Date.parse(asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(FILE, 'utf8')) as { asOf: string; places: Row[] };

export default defineAdapter({
  id: 'kc-complexes',
  version: 6,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.places.map((r) => toEntity(r, d.asOf)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('complexes.json holds no usable places');
    ctx.setEntities(out);
  },
});
