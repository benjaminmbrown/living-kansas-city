import { describe, expect, it, vi } from 'vitest';
import { check, CITY } from '../shared/city.ts';

/**
 * A city can choose which layers start switched on (city.json "layersOn"). Kansas City starts with all of them on; without the
 * setting the engine's own defaults hold (some layers start off). A visitor's saved choices still win over the city's.
 */
async function layers(layersOn: unknown) {
  vi.resetModules();
  vi.doMock('../shared/city.ts', async (orig) => { const m = await orig<typeof import('../shared/city.ts')>(); return { ...m, CITY: { ...m.CITY, layersOn } }; });
  return import('../web/src/live/layers.ts');
}
const store = new Map<string, string>();
globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), clear: () => store.clear(), removeItem: (k: string) => void store.delete(k), key: () => null, length: 0 } as any;

describe('layersOn', () => {
  it('leaves the engine defaults alone when unset, so some layers start off', async () => {
    const { LAYERS } = await layers(undefined);
    expect(LAYERS.some((l) => !l.on)).toBe(true);
  });
  it('"all" switches every layer on', async () => {
    const { LAYERS } = await layers('all');
    expect(LAYERS.filter((l) => !l.on).map((l) => l.id)).toEqual([]);
  });
  it('an object switches named layers on or off', async () => {
    const base = await layers(undefined), off = base.LAYERS.find((l) => !l.on)!.id, on = base.LAYERS.find((l) => l.on)!.id;
    const { LAYERS } = await layers({ [off]: true, [on]: false });
    expect(LAYERS.find((l) => l.id === off)!.on).toBe(true); expect(LAYERS.find((l) => l.id === on)!.on).toBe(false);
  });
  it("a visitor's saved choice beats the city's", async () => {
    const base = await layers(undefined), id = base.LAYERS[0].id;
    const mod = await layers('all'); mod.LAYERS[0].on = false; mod.saveLayers();
    const { LAYERS } = await (async () => { vi.resetModules(); vi.doMock('../shared/city.ts', async (orig) => { const m = await orig<typeof import('../shared/city.ts')>(); return { ...m, CITY: { ...m.CITY, layersOn: 'all' } }; }); return import('../web/src/live/layers.ts'); })();
    expect(LAYERS.find((l) => l.id === id)!.on).toBe(false);
  });
  // A misspelled group would silently keep the engine's heading (a river city showing "Harbor"), so it must be refused.
  it('renames only groups that exist', () => {
    expect(() => check({ ...CITY, groupNames: { 'Harbor & sky': 'Rivers & sky' } }, CITY.id)).not.toThrow();
    expect(() => check({ ...CITY, groupNames: { Harbor: 'Rivers' } }, CITY.id)).toThrow(/groupNames/);
    expect(() => check({ ...CITY, groupNames: { World: '' } }, CITY.id)).toThrow(/groupNames/);
  });
  it('rejects a malformed setting', () => {
    expect(() => check({ ...CITY, layersOn: ['a'] }, CITY.id)).toThrow(/layersOn/);
    expect(() => check({ ...CITY, layersOn: { a: 'yes' } }, CITY.id)).toThrow(/layersOn/);
    expect(() => check({ ...CITY, streams: 'yes' }, CITY.id)).toThrow(/streams/);
    expect(() => check({ ...CITY, layersOn: 'all', streams: true }, CITY.id)).not.toThrow();
  });
});
