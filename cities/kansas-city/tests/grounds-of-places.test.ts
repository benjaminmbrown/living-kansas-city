import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { load as gardens, toEntity as garden } from '../adapters/culture/gardens.ts';
import { toEntity as trail, walks } from '../adapters/culture/trails.ts';
import { load as zoo, toEntity as exhibit } from '../adapters/culture/zoo.ts';
import { GROUND } from '../adapters/culture/gardens.ts';

/** A picked garden, trail or exhibit lights the outline of the grounds it is in: that outline has to exist, under the id the adapters give, and be the right one. */
const all = new Map<string, string>(JSON.parse(readFileSync(new URL('../static/parks/grounds.json', import.meta.url), 'utf8')).districts.map((d: { id: string; name: string }) => [d.id, d.name]));
describe('the grounds that places light up', () => {
  it('are the arboretum for its gardens and trails', () => { const g = gardens(), w = walks(); for (const e of [...g.places.map((r) => garden(r, g.asOf)!), ...w.trails.map((t) => trail(t, w.asOf, GROUND)!)]) expect(all.get(String(e.props.ground)), e.label).toBe('Overland Park Arboretum and Botanical Gardens'); });
  it('are the zoo for its exhibits', () => { const d = zoo(); for (const r of d.places) expect(all.get(String(exhibit(r, d)!.props.ground)), r.name).toBe('Kansas City Zoo & Aquarium'); });
});
