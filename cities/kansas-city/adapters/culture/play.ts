import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/**
 * Courts, fields and courses, one entity per site and sport ("Loose Park tennis courts", 6), from three files in the repo:
 * play/play.json, from OpenStreetMap by bake/play.py, which holds the grouping rules and labels courts that are private or whose access is unknown; and
 * play/venues.json, from Overture Maps by bake/venues.py: checked places the first one lacks. Two files because the licences differ.
 * play/disc_courses.json, by bake/disc_golf.py: disc golf courses the first one lacks.
 * props.layer picks the map layer.
 */
export const FILES = [['play.json', 'OpenStreetMap'], ['venues.json', 'Overture Maps'], ['disc_courses.json', 'OpenStreetMap']].map(([f, from]) => ({ url: new URL(`../../play/${f}`, import.meta.url), from }));
export interface Site { id: string; topic: string; type: string; name: string; lat: number; lon: number; count?: number; at?: string; access?: string; surface?: string; lit?: string; holes?: string; par?: string; website?: string; source?: string; asOf?: string }

export function toEntity(s: Site, asOf: string, from = 'OpenStreetMap'): Entity | null {
  const label = plain(s.name, 100); if (!label || !inBounds(s.lat, s.lon)) return null;
  const url = /^https?:\/\//.test(s.website ?? '') ? s.website : undefined, words = (v?: string) => v && plain(v.replace(/[_;]+/g, ' '), 40);
  const props = {
    type: s.type, howMany: s.count && s.count > 1 ? s.count : undefined, at: s.at && plain(s.at, 80), access: s.access, holes: s.holes, par: s.par, surface: words(s.surface),
    lights: s.lit === 'yes' ? 'Yes' : s.lit === 'no' ? 'No' : undefined, from: s.source ?? from, lastUpdated: updated(s.asOf ?? asOf), layer: s.topic, url,
  };
  return { id: `kc-play:${s.id}`, kind: 'place', source: 'kc-play', basis: 'observed', label, lat: s.lat, lon: s.lon, t: Date.parse(s.asOf ?? asOf), props: Object.fromEntries(Object.entries(props).filter(([, v]) => v != null)) as Entity['props'] };
}

/** The files, each with the name of the source its cards give. */
export const load = () => FILES.map((f) => { const d = JSON.parse(readFileSync(f.url, 'utf8')) as { asOf: string; places: Site[] }; return { asOf: d.asOf, places: d.places, from: f.from }; });
export const entities = (files = load()) => files.flatMap((d) => d.places.map((s) => toEntity(s, d.asOf, d.from))).filter(Boolean) as Entity[];

export default defineAdapter({
  id: 'kc-play',
  version: 6,
  intervalMs: 86400e3,
  async poll(ctx) {
    const files = load(), out = entities(files);
    if (!out.length) throw new Error('play.json, venues.json and disc_courses.json hold no usable places');
    ctx.setEntities(out);
    ctx.env('play', { places: out.length, asOf: files[0].asOf }, Date.parse(files[0].asOf));
  },
});
