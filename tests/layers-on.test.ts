import { describe, expect, it, vi } from 'vitest';
import { check, CITY } from '../shared/city.ts';

/**
 * A city can choose which layers start switched on (city.json "layersOn"). Kansas City starts with all of them on; without the
 * setting the engine's own defaults hold (some layers start off). A visitor's saved choices still win over the city's.
 */
async function layers(layersOn: unknown, layersOffAtStart?: string[]) {
  vi.resetModules();
  vi.doMock('../shared/city.ts', async (orig) => { const m = await orig<typeof import('../shared/city.ts')>(); return { ...m, CITY: { ...m.CITY, layersOn, layersOffAtStart } }; });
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
  // Clouds and rain hide the city. A visitor who once changed any layer has all of them saved, so the default alone would not clear the view.
  it('opens without the layers that cover the city, even when they were left on', async () => {
    store.clear(); const off = ['clouds', 'radar'], on = (m: any) => off.map((id) => m.layer(id).on);
    const first = await layers('all', off); expect(on(first)).toEqual([false, false]); expect(first.LAYERS.filter((l) => !l.on)).toHaveLength(2);
    for (const id of off) first.layer(id).on = true; first.layer('bus').on = false; first.saveLayers();
    const again = await layers('all', off); expect(on(again)).toEqual([false, false]); expect(again.layer('bus').on).toBe(false);
    expect(on(await layers('all'))).toEqual([true, true]); store.clear();
  });
  it('Kansas City opens with a clear view', async () => {
    if (CITY.id !== 'kansas-city') return; const { LAYERS } = await layers('all'); expect(CITY.layersOffAtStart).toEqual(['rails', 'highways', 'clouds', 'radar', 'districts', 'lotlines', 'school-elementary', 'school-middle', 'school-high', 'school-districts', 'hoas', 'zoning', 'landuse', 'crime-violent', 'crime-property', 'survey']); for (const id of CITY.layersOffAtStart!) expect(LAYERS.some((l) => l.id === id), id).toBe(true);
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
    expect(() => check({ ...CITY, layersOffAtStart: 'clouds' }, CITY.id)).toThrow(/layersOffAtStart/);
    expect(() => check({ ...CITY, streams: 'yes' }, CITY.id)).toThrow(/streams/);
    expect(() => check({ ...CITY, layersOn: 'all', streams: true }, CITY.id)).not.toThrow();
  });
});

describe('the order of the panel', () => {
  it('goes by the alphabet whatever the case, so a layer can be found by its name', async () => {
    const { byName } = await import('../web/src/live/layers.ts'); expect(['Trees', 'aircraft', 'EV charging', 'Ambient traffic', '311 requests', 'Easements'].sort(byName)).toEqual(['311 requests', 'aircraft', 'Ambient traffic', 'Easements', 'EV charging', 'Trees']);
  });
});

describe('the fun section', () => {
  it('holds what is made up for the joy of it, and nothing real', async () => {
    if (CITY.id !== 'kansas-city') return; const { LAYERS } = await layers('all'), fun = LAYERS.filter((l) => l.group === 'Fun'), ids = fun.map((l) => l.id);
    expect(ids.filter((id) => id !== 'decor')).toEqual([]); expect(fun.every((l) => l.note === 'simulated')).toBe(true); expect(LAYERS.find((l) => l.id === 'decor')?.group ?? 'Fun').toBe('Fun'); // no lights between seasons
  });
});
describe('the moving section', () => {
  it('holds all that is animated, and says which of it is simulated', async () => {
    if (CITY.id !== 'kansas-city') return; const { LAYERS } = await layers('all'), moving = LAYERS.filter((l) => l.group === 'Moving');
    expect(moving.map((l) => l.id)).toEqual(expect.arrayContaining(['trains', 'people', 'boats', 'herds', 'rides', 'zoolife', 'sites', 'airports', 'fleets', 'race', 'waste', 'traffic']));
    for (const l of moving) { const live = !!(l.kinds?.length || l.events?.length); expect(/^simulated/.test(l.note ?? ''), l.id).toBe(!live); } // a real bus or plane must not be called made up
  });
});
describe('boundaries and statistics', () => {
  it('have a section of their own, apart from what goes on in the city', async () => {
    if (CITY.id !== 'kansas-city') return; const { LAYERS, LINES } = await layers('all'), of = (id: string) => LAYERS.find((l) => l.id === id)!.group;
    for (const id of ['districts', 'lotlines', 'school-districts', 'school-high', 'zoning', 'landuse', 'crime-violent', 'crime-property']) expect(of(id), id).toBe(LINES);
    expect(LAYERS.filter((l) => l.group === LINES)).toHaveLength((CITY.outlines ?? []).length + (CITY.areas ?? []).length + 2);
  });
});
