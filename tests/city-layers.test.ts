import { describe, expect, it, vi } from 'vitest';
import { check, CITY } from '../shared/city.ts';

/**
 * A city's own layers (city.json "layers") must win over the engine's for the sources they name. Otherwise a featured place
 * of kind 'place' lands in the engine's catch-all "Internet & radio" layer, which is off by default, and nobody sees it. And they
 * must not take entities from other sources.
 */
const OWN = [
  { id: 'featured', name: 'Featured', group: 'City life', kinds: ['place'], sources: '^featured-', icon: 'pin', color: '#d4a843' },
  { id: 'my-venues', name: 'Our venues', group: 'City life', kinds: ['venue'], sources: '^ours-', icon: 'venue', color: '#aa5500' },
];

async function layers(cityLayers: unknown) {
  vi.resetModules();
  vi.doMock('../shared/city.ts', async (orig) => { const m = await orig<typeof import('../shared/city.ts')>(); return { ...m, CITY: { ...m.CITY, layers: cityLayers } }; });
  return import('../web/src/live/layers.ts');
}
const ent = (kind: string, source: string) => ({ id: `${source}:1`, kind, source, basis: 'observed', label: 'x', lat: 0, lon: 0, t: 0, props: {} }) as any;

describe("a city's own layers", () => {
  it('take the entities of the sources they name, ahead of the engine layers for the same kind', async () => {
    const L = await layers(OWN);
    expect(L.layerOfEntity(ent('place', 'featured-kc'))?.id).toBe('featured');
    expect(L.layerOfEntity(ent('venue', 'ours-kc'))?.id).toBe('my-venues');
    expect(L.layer('featured').on).toBe(true);
  });

  it('carry their marker size, so a featured place can stand out when zoomed out', async () => {
    const L = await layers([{ ...OWN[0], size: 16 }, OWN[1]]);
    expect(L.layer('featured').size).toBe(16);
    expect(L.layer('my-venues').size).toBeUndefined();
  });

  it('carry the filled style, so featured markers do not blend into the paper-coloured map', async () => {
    const L = await layers([{ ...OWN[0], filled: true }, OWN[1]]);
    expect(L.layer('featured').filled).toBe(true);
    expect(L.layer('my-venues').filled).toBeUndefined();
    expect(() => check({ ...CITY, layers: [{ ...OWN[0], filled: 'yes' }] }, CITY.id)).toThrow(/layers/);
  });

  it('leave other sources to the engine layers', async () => {
    const L = await layers(OWN);
    expect(L.layerOfEntity(ent('place', 'wikidata-x'))?.id).toBe('infra');
    expect(L.layerOfEntity(ent('venue', 'venues-x'))?.id).toBe('venues');
  });

  it('change nothing for a city without them', async () => {
    const L = await layers(undefined);
    expect(L.layerOfEntity(ent('place', 'featured-kc'))?.id).toBe('infra');
    expect(L.LAYERS.some((l) => l.id === 'featured')).toBe(false);
  });
});

describe('checking layers and icons in city.json', () => {
  it('accepts well-formed ones', () => {
    expect(() => check({ ...CITY, layers: OWN, icons: { pin: 'M12 21s-6-5.3-6-10a6 6 0 0 1 12 0c0 4.7-6 10-6 10z' } }, CITY.id)).not.toThrow();
  });
  it('rejects an icon that is not path data, so nothing but a path reaches the canvas', () => {
    expect(() => check({ ...CITY, icons: { pin: '<script>alert(1)</script>' } }, CITY.id)).toThrow(/icons/);
  });
  it('rejects a layer with a bad colour, group or regular expression', () => {
    expect(() => check({ ...CITY, layers: [{ ...OWN[0], color: 'gold' }] }, CITY.id)).toThrow(/layers/);
    expect(() => check({ ...CITY, layers: [{ ...OWN[0], group: 'Shops' }] }, CITY.id)).toThrow(/layers/);
    expect(() => check({ ...CITY, layers: [{ ...OWN[0], sources: '([' }] }, CITY.id)).toThrow(/layers/);
    expect(() => check({ ...CITY, layers: [{ ...OWN[0], size: 100 }] }, CITY.id)).toThrow(/layers/);
  });
});
