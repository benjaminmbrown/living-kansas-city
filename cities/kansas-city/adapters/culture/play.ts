import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/**
 * Courts, fields and courses from OpenStreetMap, one entity per site and sport ("Loose Park tennis courts", 6). The list is a file in
 * the repo, play/play.json, baked by bake/play.py, which holds the grouping rules and leaves out courts at people's homes.
 * props.topic picks the map layer.
 */
export const FILE = new URL('../../play/play.json', import.meta.url);
export interface Site { id: string; topic: string; type: string; name: string; lat: number; lon: number; count?: number; at?: string; access?: string; surface?: string; lit?: string; holes?: string; par?: string; website?: string }

export function toEntity(s: Site, asOf: string): Entity | null {
  const label = plain(s.name, 100); if (!label || !inBounds(s.lat, s.lon)) return null;
  const url = /^https?:\/\//.test(s.website ?? '') ? s.website : undefined, words = (v?: string) => v && plain(v.replace(/[_;]+/g, ' '), 40);
  const props = {
    type: s.type, howMany: s.count && s.count > 1 ? s.count : undefined, at: s.at && plain(s.at, 80), access: s.access, holes: s.holes, par: s.par, surface: words(s.surface),
    lights: s.lit === 'yes' ? 'Yes' : s.lit === 'no' ? 'No' : undefined, from: `OpenStreetMap, ${asOf}`, topic: s.topic, url,
  };
  return { id: `kc-play:${s.id}`, kind: 'place', source: 'kc-play', basis: 'observed', label, lat: s.lat, lon: s.lon, t: Date.parse(asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}

export default defineAdapter({
  id: 'kc-play',
  version: 1,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = JSON.parse(readFileSync(FILE, 'utf8')) as { asOf: string; places: Site[] };
    const out = d.places.map((s) => toEntity(s, d.asOf)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('play.json holds no usable places');
    ctx.setEntities(out);
    ctx.env('play', { places: out.length, asOf: d.asOf }, Date.parse(d.asOf));
  },
});
