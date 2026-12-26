import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/**
 * Sports complexes field by field, from play/complexes.json (OpenStreetMap, by bake/complexes.py, which says what was read by hand). A field's
 * marker carries its number, as the complex's own signs do, and its edge is drawn on the ground; clicking inside it opens its card. Disc golf
 * courses hole by hole come from play/disc_golf.json (bake/disc_golf.py), some of them read from the park district's own course maps.
 */
const FILES = ['complexes.json', 'disc_golf.json'].map((f) => new URL(`../../play/${f}`, import.meta.url));
export interface Row { id: string; name: string; mark: string; type: string; at: string; url: string; lat: number; lon: number; area?: string; color?: string; halves?: string; surface?: string; lit?: boolean; has?: string; approximate?: boolean; unnumbered?: boolean; path?: [number, number][]; /** a disc golf hole's lines, tee to basket, and how long each is */ paths?: [number, number][][]; feet?: number[]; /** where a row is from and its day, if not the file's */ source?: string; asOf?: string; /** lengths printed on that map, in feet */ printed?: number[] }

export function toEntity(r: Row, asOf: string): Entity | null {
  const label = plain(r.name, 100), day = r.asOf ?? asOf; if (!label || !inBounds(r.lat, r.lon)) return null;
  const props = {
    type: r.type, number: r.unnumbered ? 'None on the park\'s map' : undefined, at: r.at, area: r.area, facilities: r.has, length: r.printed ? `${r.printed.join(' or ')} feet, as printed on the map` : r.feet ? `About ${r.feet.length > 2 ? `${r.feet[0]} to ${r.feet.at(-1)}` : r.feet.join(' or ')} feet, measured along the map` : undefined, splitsInto: r.halves, surface: r.surface, lights: r.lit ? 'Yes' : undefined, position: r.approximate ? 'Approximate' : undefined,
    from: r.source ?? (r.approximate ? "The complex's map" : 'OpenStreetMap'), lastUpdated: updated(day), mark: r.mark, color: r.color ?? (r.mark.length > 3 ? '#a9c4e0' : undefined), path: r.path, paths: r.paths, url: r.url, layer: 'complex',
  };
  return { id: `kc-complexes:${r.id}`, kind: 'place', source: 'kc-complexes', basis: r.approximate ? 'estimated' : 'observed', label, lat: r.lat, lon: r.lon, t: Date.parse(day), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => FILES.map((f) => JSON.parse(readFileSync(f, 'utf8')) as { asOf: string; places: Row[] });

export default defineAdapter({
  id: 'kc-complexes',
  version: 9,
  intervalMs: 86400e3,
  async poll(ctx) {
    const out = load().flatMap((d) => d.places.map((r) => toEntity(r, d.asOf))).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('complexes.json and disc_golf.json hold no usable places');
    ctx.setEntities(out);
  },
});
