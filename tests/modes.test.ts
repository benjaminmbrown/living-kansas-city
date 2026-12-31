import { beforeEach, describe, expect, it, vi } from 'vitest';
import { CITY } from '../shared/city.ts';

/** A phone must open light, and nobody may lose the layers they chose by trying the other way of seeing the city. */
const store = new Map<string, string>();
globalThis.localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), clear: () => store.clear(), removeItem: (k: string) => void store.delete(k), key: () => null, length: 0 } as any;
const open = async (phone: boolean) => { vi.resetModules(); vi.stubGlobal('matchMedia', (q: string) => ({ matches: phone && q.includes('coarse') })); return import('../web/src/live/layers.ts'); };
describe.runIf(CITY.id === 'kansas-city')('normal and sim', () => {
  beforeEach(() => store.clear());
  it('starts a phone without made-up life and a computer with it; what is live and what is built is on in both', async () => {
    const p = await open(true); expect(p.mode()).toBe('normal'); expect(p.simulated().length).toBeGreaterThan(8); expect(p.simulated().filter((l) => l.on)).toEqual([]);
    const c = await open(false); expect(c.mode()).toBe('sim'); expect(c.simulated().filter((l) => !l.on)).toEqual([]);
    for (const id of ['air', 'bus', 'traffic', 'rides', 'zoolife', 'trees', 'parkland', 'venues']) { expect(p.layer(id).on, id).toBe(true); expect(p.simulated().some((l) => l.id === id), id).toBe(false); }
  });
  it('stays in sim where nothing is made up, as there would be no button to leave normal by', async () => {
    vi.resetModules(); vi.stubGlobal('matchMedia', () => ({ matches: true })); vi.doMock('../shared/city.ts', async (orig) => { const m = await orig<typeof import('../shared/city.ts')>(); const bare: any = { ...m.CITY }; for (const k of ['trains', 'boats', 'stalls', 'people', 'herds', 'rides', 'zoo', 'sites', 'airports', 'waste', 'fleets', 'raceway']) delete bare[k]; return { ...m, CITY: bare }; });
    try { const p = await import('../web/src/live/layers.ts'); expect(p.twoModes()).toBe(false); expect(p.mode()).toBe('sim'); } finally { vi.doUnmock('../shared/city.ts'); }
  });
  it('only takes for made up what says so of itself', async () => { const p = await open(true); for (const l of p.simulated()) { expect(l.note).toMatch(/^simulated/); expect(l.kinds ?? l.events ?? []).toEqual([]); } });
  it('keeps the choice of each way apart, through a switch and a new visit', async () => {
    const a = await open(false); a.layer('people').on = false; a.layer('trees').on = false; a.saveLayers(); a.setMode('normal'); expect(a.layer('boats').on).toBe(false); expect(a.layer('trees').on).toBe(false);
    a.layer('boats').on = true; a.saveLayers(); const b = await open(false); expect(b.mode()).toBe('normal'); expect(b.layer('boats').on).toBe(true); expect(b.layer('people').on).toBe(false); expect(b.layer('parked').on).toBe(false);
    b.setMode('sim'); expect(b.layer('parked').on).toBe(true); expect(b.layer('people').on).toBe(false); expect(b.layer('trees').on).toBe(false); const c = await open(false); expect(c.mode()).toBe('sim'); expect(c.layer('people').on).toBe(false); expect(c.layer('parked').on).toBe(true);
  });
  it('leaves a set that a phone saved before there were modes for its sim', async () => { store.set('lb.layers', JSON.stringify({ people: true, boats: false, trees: false })); const p = await open(true); expect(p.layer('people').on).toBe(false); expect(p.layer('trees').on).toBe(false); p.saveLayers(); p.setMode('sim'); expect(p.layer('people').on).toBe(true); expect(p.layer('boats').on).toBe(false); });
  it('shows a link with made-up life as it was sent, also on a phone', async () => { vi.stubGlobal('location', { search: '?layers=people.trees' }); try { const p = await open(true); expect(p.mode()).toBe('sim'); expect(p.layer('people').on).toBe(true); expect(p.layer('boats').on).toBe(false); } finally { vi.stubGlobal('location', undefined); } });
});
