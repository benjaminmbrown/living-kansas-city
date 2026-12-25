import { readFileSync } from 'node:fs';
import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/** Survey markers in Johnson County, Kansas, read from the county's published survey map by bake/aims.py. Each point is [kind, latitude, longitude]. */
export const FILE = new URL('../../static/aims/survey.json', import.meta.url);
export const KINDS: Record<string, [name: string, type: string]> = {
  g: ['Section corner', 'Section corner, located by GPS'], d: ['Section corner', 'Section corner, position derived or mapped'], m: ['Section corner', 'Section corner, missing, a center point or not searched for'],
  h: ['Horizontal control point', 'Horizontal control point'], v: ['Benchmark', 'Vertical control point (benchmark)'], b: ['Survey control point', 'Horizontal and vertical control point'],
};
export interface Survey { asOf: string; points: [string, number, number][] }

export const entities = (d: Survey): Entity[] => d.points.flatMap(([k, lat, lon]) => {
  const kind = KINDS[k]; if (!kind || !inBounds(lat, lon)) return [];
  return [{ id: `kc-survey:${k}${lat.toFixed(5)},${lon.toFixed(5)}`, kind: 'place', source: 'kc-survey', basis: 'observed', label: kind[0], lat, lon, t: Date.parse(d.asOf), props: { type: kind[1], from: 'Johnson County AIMS', lastUpdated: updated(d.asOf), note: 'Read from the county map. Not for surveying.', url: 'https://aims.jocogov.org' } } as Entity];
});

export default defineAdapter({
  id: 'kc-survey',
  version: 1,
  intervalMs: 86400e3,
  async poll(ctx) {
    const d = JSON.parse(readFileSync(FILE, 'utf8')) as Survey, out = entities(d);
    if (!out.length) throw new Error('survey.json holds no usable points');
    ctx.setEntities(out);
  },
});
