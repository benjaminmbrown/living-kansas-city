import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/** The rides, slides, food and shops of the theme park and its water park, from play/rides.json (OpenStreetMap, by tools/bake/rides.py). Heights of the tracks were measured in the public laser survey. */
export interface Row { id: string; name: string; type: string; lat: number; lon: number; edited: string; /** least height of a rider in inches */ rider?: number; /** metres of track */ length?: number; /** metres over the ground */ height?: number; share?: number; /** 1 if the hills on the map are made up */ made?: number; path?: [number, number][] }
export interface File { asOf: string; at: string; surveyed: string; places: Row[] }
const OLD = 5 * 365.25 * 86400e3;
/** outlines in static/parks/grounds.json, lit while one of its places is picked */ export const PARK = 'park-r7088215', WATER = 'park-w835694503';
/** tracks with loops, which a survey from above cannot show */ const LOOPS = new Set(['Boomerang', 'Patriot']);
const feet = (m: number) => Math.round(m * 3.28084).toLocaleString('en-US');
export function toEntity(r: Row, d: File): Entity | null {
  const label = plain(r.name, 80); if (!label || !inBounds(r.lat, r.lon)) return null; const t = Date.parse(r.edited), old = Date.parse(d.asOf) - t > OLD, coaster = r.type === 'Roller coaster', wet = r.type === 'Water slide' || r.type === 'Lazy river';
  const note = coaster ? (r.made ? `The hills drawn are assumed: this track is newer than the ${d.surveyed} laser survey` : LOOPS.has(r.name) ? 'The loops are drawn as hills. The train is simulated' : 'The train is simulated') : r.type === 'Ride' || r.type === 'Railroad' || r.type === 'Ferris wheel' ? 'What moves on the map is simulated, and small rides have a usual shape, not their own' : old ? 'Mapped some years ago. It may have moved or closed since' : undefined;
  const props = { type: r.type, at: d.at, track: r.length ? `About ${feet(r.length)} ft, as mapped` : undefined, highestPoint: r.height ? `About ${feet(r.height)} ft over the ground, measured in the ${d.surveyed} laser survey` : undefined, riders: r.rider ? `At least ${r.rider} in tall, as mapped. Check with the park` : undefined, note, from: 'OpenStreetMap', lastUpdated: updated(r.edited), path: r.path, url: 'https://worldsoffun.enchantedparks.com', ground: wet ? WATER : PARK, layer: 'themepark' };
  return { id: `kc-rides:${r.id}`, kind: 'place', source: 'kc-rides', basis: 'observed', label, lat: r.lat, lon: r.lon, t, props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}
export const load = () => JSON.parse(readFileSync(new URL('../../play/rides.json', import.meta.url), 'utf8')) as File;

export default defineAdapter({
  id: 'kc-rides',
  version: 1,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = load(), out = d.places.map((r) => toEntity(r, d)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('rides.json holds no usable places');
    ctx.setEntities(out);
  },
});
