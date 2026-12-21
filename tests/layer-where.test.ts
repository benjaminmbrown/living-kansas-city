import { describe, expect, it, vi } from 'vitest';

/**
 * A topic layer gathers one kind of thing from many sources (city.json layer "where"), and an item that repeats one from another
 * source (props.same) hides while that one is on the map. Regression target: mushrooms from the engine's iNaturalist feed and a
 * city's own fungi feed shown twice, or fungi left in the general Wildlife layer.
 */
const MUSH = { id: 'mushrooms', name: 'Mushrooms', group: 'Nature', kinds: ['wildlife'], sources: '^(inaturalist|kc-fungi)$', where: { group: '^Fungus$' }, icon: 'dot', color: '#b07a4a' };
async function layers() {
  vi.resetModules();
  vi.doMock('../shared/city.ts', async (orig) => { const m = await orig<typeof import('../shared/city.ts')>(); return { ...m, CITY: { ...m.CITY, layers: [MUSH] } }; });
  return import('../web/src/live/layers.ts');
}
const ent = (id: string, source: string, props: Record<string, unknown>) => ({ id, kind: 'wildlife', source, basis: 'observed', label: 'x', lat: 0, lon: 0, t: 0, props }) as any;

describe('topic layers', () => {
  it('routes fungi from either source to the topic layer and leaves birds in Wildlife', async () => {
    const { layerOfEntity } = await layers();
    expect(layerOfEntity(ent('inaturalist:1', 'inaturalist', { group: 'Fungus' }))?.id).toBe('mushrooms');
    expect(layerOfEntity(ent('kc-fungi:mo:1', 'kc-fungi', { group: 'Fungus' }))?.id).toBe('mushrooms');
    expect(layerOfEntity(ent('inaturalist:2', 'inaturalist', { group: 'Bird' }))?.id).toBe('wildlife');
  });
  it('hides a repeat while the item it repeats is present, and shows it when that one is gone', async () => {
    const { layerOfEntity, setPresence } = await layers();
    const copy = ent('kc-fungi:inat:1', 'kc-fungi', { group: 'Fungus', same: 'inaturalist:1' });
    setPresence((id) => id === 'inaturalist:1');
    expect(layerOfEntity(copy)).toBeUndefined();
    setPresence(() => false);
    expect(layerOfEntity(copy)?.id).toBe('mushrooms');
  });
});
