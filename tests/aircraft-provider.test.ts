import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HttpError, type Adapter } from '../server/src/core/adapter.ts';
import { cityId } from '../shared/city.ts';
import type { Entity } from '../shared/model.ts';

/** The one aircraft in the sample answer of FlyItalyADSB's documentation (data/api/docs/adsbx-v2), and records of the same shape for the cases. */
const SAMPLE = {
  hex: '34608f', type: 'adsb_icao', flight: 'IBE06CZ ', r: 'EC-NAZ', t: 'A20N', alt_baro: 625, gs: 154.0, track: 349.0,
  lat: 45.612255, lon: 8.727882, dst: 21.442, dir: 295.4,
};
const plane = (hex: string, flight: string, more = {}) => ({ ...SAMPLE, hex, flight, r: undefined, seen_pos: 0.4, ...more });
const MONTH = 31 * 86400e3;

type Reply = (url: string, headers: Record<string, string>) => unknown;
let env: Record<string, string>, calls: { url: string; headers: Record<string, string>; t: number }[], out: Entity[] | undefined, reply: Reply;
const hosts = () => calls.map((c) => new URL(c.url).host);

/** The adapter keeps its budget in module state, so every test loads it afresh, for the given provider in city.json. */
async function load(provider?: string): Promise<Adapter> {
  vi.resetModules();
  vi.doMock('../shared/city.ts', async (actual) => {
    const m = await actual<typeof import('../shared/city.ts')>();
    return { ...m, CITY: { ...m.CITY, air: { lat: 39.3, lon: -94.71, nm: 40, provider } } };
  });
  return (await import('../server/src/adapters/air/aircraft.ts')).default as Adapter;
}
async function tick(a: Adapter) {
  const allowed = [...(a.requires ?? []), ...(a.optional ?? [])];
  await a.poll!({
    json: async (url: string, o: any = {}) => {
      if (/raw\.githubusercontent|ourairports/.test(url)) throw new Error('no route files in tests');
      calls.push({ url, headers: o.headers ?? {}, t: Date.now() });
      return reply(url, o.headers ?? {});
    },
    text: async () => { throw new Error('no route files in tests'); },
    // as in the engine: a name the adapter did not declare reads as unset
    secret: (n: string) => (allowed.includes(n) ? env[n] || undefined : undefined),
    setEntities: (l: Entity[]) => { out = l; }, env: () => {}, cacheGet: () => undefined, cacheSet: () => {}, log: () => {},
  } as any);
}

beforeEach(() => { vi.useFakeTimers({ now: Date.UTC(2026, 11, 1) }); env = {}; calls = []; out = undefined; reply = () => ({ ac: [plane('a00001', 'SWA123 ')], now: Date.now() }); });
afterEach(() => { vi.useRealTimers(); vi.doUnmock('../shared/city.ts'); });

describe('aircraft, no provider chosen', () => {
  it('asks adsb.fi at every tick, and shows a private aircraft it says may be shown', async () => {
    const a = await load(); reply = () => ({ aircraft: [plane('a00001', 'SWA123 '), plane('a00002', 'N123AB ', { ownOp: 'SOMEBODY' })], now: Date.now() / 1000 });
    for (let i = 0; i < 3; i++) { await tick(a); vi.advanceTimersByTime(5000); }
    expect(calls.map((c) => c.url)).toEqual(Array(3).fill('https://opendata.adsb.fi/api/v3/lat/39.3/lon/-94.71/dist/40'));
    expect(out!.map((e) => e.props!.callsign)).toEqual(['SWA123', undefined]); expect(out![0].props!.via).toBe('adsb.fi');
  });
  it('falls back to adsb.lol when adsb.fi fails, where only known carriers are shown', async () => {
    const a = await load(); reply = (u) => { if (u.includes('adsb.fi')) throw new HttpError(503, u); return { ac: [plane('a00001', 'SWA123 '), plane('a00002', 'N123AB ')], now: Date.now() }; };
    await tick(a);
    expect(hosts()).toEqual(['opendata.adsb.fi', 'api.adsb.lol']); expect(out!.map((e) => e.props!.callsign)).toEqual(['SWA123']);
  });
  it('is not changed by a FlyItalyADSB key alone', async () => {
    const a = await load(); env.FLYITALYADSB_API_KEY = 'k'; await tick(a);
    expect(hosts()).toEqual(['opendata.adsb.fi']);
  });
});

describe('aircraft from FlyItalyADSB', () => {
  const URL_IA = 'https://api.flyitalyadsb.com/api/aircraft/v2/point/39.3/-94.71/40';
  const on = () => { env = { AIRCRAFT_PROVIDER: 'flyitalyadsb', FLYITALYADSB_API_KEY: 'k' }; };
  /** Ticks as the engine makes them, 5 s give or take 5%, for so long. */
  const run = async (a: Adapter, ms: number) => { for (let end = Date.now() + ms, i = 0; Date.now() < end; i++) { await tick(a).catch(() => {}); vi.advanceTimersByTime(4750 + (i * 137) % 501); } };

  it('asks for the city in nautical miles, with the key in its header', async () => {
    const a = await load(); on(); await tick(a);
    expect(calls).toMatchObject([{ url: URL_IA, headers: { 'x-api-key': 'k' } }]);
    expect(out).toMatchObject([{ t: Date.now() - 400, props: { callsign: 'SWA123', type: 'A20N', via: 'flyitalyadsb' } }]);
  });
  it('hides private aeroplanes unless asked, then shows the type and nothing that names the owner', async () => {
    const a = await load(); on(); env.FLYITALYADSB_MONTHLY = '1000000'; const ga = { category: 'A1', t: 'C172', r: 'N123AB', squawk: '4512' };
    reply = () => ({ now: Date.now(), ac: [plane('a00001', 'SWA123 '), plane('a00002', 'N123AB ', ga), plane('a00003', 'N5LD ', { ...ga, dbFlags: 8 }), plane('a00004', 'N6PI ', { ...ga, dbFlags: 4 }), plane('a00005', 'N7MI ', { ...ga, dbFlags: 1 }),
      plane('a00006', 'N8HE ', { t: 'B407', category: 'A7' }), plane('a00007', 'N9HE ', { t: 'EC30' }), plane('a00008', 'N1XX ', { t: undefined, category: 'A1' }), plane('a00009', 'POLICE1 ', ga)] });
    await tick(a); expect(out!.map((e) => e.label)).toHaveLength(1);
    env.AIRCRAFT_PRIVATE = 'type'; vi.advanceTimersByTime(60000); await tick(a);
    expect(out).toHaveLength(2); expect(out![1]).toMatchObject({ label: 'Cessna 172 Skyhawk', props: { type: 'C172' } });
    expect(JSON.stringify(out![1])).not.toMatch(/N123AB|a00002|4512/);
  });
  it('can be chosen by the city file, and the environment has the last word', async () => {
    let a = await load('flyitalyadsb'); env.FLYITALYADSB_API_KEY = 'k'; await tick(a); expect(hosts()).toEqual(['api.flyitalyadsb.com']);
    a = await load('flyitalyadsb'); env.AIRCRAFT_PROVIDER = 'adsb.lol'; calls = []; await tick(a); expect(hosts()).toEqual(['api.adsb.lol']);
  });
  it('keeps the free 300,000 requests lasting a whole 31-day month, at no more than 10.5 s apart', async () => {
    const a = await load(); on(); const DAY = 86400e3; await run(a, DAY);
    expect(calls.length * MONTH / DAY).toBeLessThanOrEqual(300e3); expect(calls.length).toBeGreaterThan(DAY / 10.5e3);
    expect(Math.min(...calls.slice(1).map((c, i) => c.t - calls[i].t))).toBeGreaterThanOrEqual(MONTH / 300e3);
  });
  it('polls at every tick on a plan of a million', async () => {
    const a = await load(); on(); env.FLYITALYADSB_MONTHLY = '1000000'; await run(a, 600e3);
    expect(calls.length).toBeGreaterThan(110); expect(calls.length * MONTH / 600e3).toBeLessThanOrEqual(1e6);
  });
  it('counts a failed request against the spacing, and keeps reporting the failure until one succeeds', async () => {
    const a = await load(); on(); reply = (u) => { throw new HttpError(503, u); };
    await expect(tick(a)).rejects.toThrow('503'); vi.advanceTimersByTime(5000);
    await expect(tick(a)).rejects.toThrow('503'); expect(calls).toHaveLength(1);
    reply = () => ({ ac: [plane('a00001', 'SWA123 ')], now: Date.now() }); vi.advanceTimersByTime(5000);
    await tick(a); expect(calls).toHaveLength(2); expect(out).toHaveLength(1);
    vi.advanceTimersByTime(5000); await tick(a); expect(calls).toHaveLength(2);
  });
  it.each([['answers', true, undefined], ['refuses', true, 429], ['is down', true, 503], ['has no key', false, undefined]] as const)(
    'never calls adsb.fi or anyone else when it %s, whoever chose it', async (_, key, status) => {
      for (const city of [undefined, 'flyitalyadsb']) {
        const a = await load(city); env = { ...(city ? {} : { AIRCRAFT_PROVIDER: 'flyitalyadsb' }), ...(key ? { FLYITALYADSB_API_KEY: 'k' } : {}) }; calls = [];
        reply = (u) => { if (status) throw new HttpError(status, u); return { ac: [], now: Date.now() }; };
        await run(a, 20 * 60e3);
        expect(new Set(hosts())).toEqual(new Set(key ? ['api.flyitalyadsb.com'] : []));
      }
    });
  it('says so when the key is missing', async () => { const a = await load('flyitalyadsb'); await expect(tick(a)).rejects.toThrow('FLYITALYADSB_API_KEY'); });
  it('refuses a provider it does not know rather than quietly asking adsb.fi', async () => {
    const a = await load(); env.AIRCRAFT_PROVIDER = 'flyitaly'; await expect(tick(a)).rejects.toThrow('flyitaly'); expect(calls).toEqual([]);
  });
  it('shows known carriers only: it flags PIA and LADD but names no owner, so a private or police aircraft cannot be told apart', async () => {
    const a = await load(); on();
    reply = () => ({ now: Date.now(), ac: [
      plane('a00001', 'SWA123 '), plane('a00002', 'N123AB '), plane('a00003', 'EJA456 '), plane('a00004', ''),
      plane('a00005', 'DAL9   ', { dbFlags: 8 }), plane('a00006', 'UAL77  ', { dbFlags: 4 }), plane('a00007', 'AAL1   ', { dbFlags: 1 }),
      plane('ae1234', 'FDX12  '), plane('~a0008', 'UPS5   '), plane('a00009', 'N911KC ', { category: 'A7', t: 'EC35' }),
    ] });
    await tick(a);
    expect(out!.map((e) => e.props!.callsign)).toEqual(['SWA123']);
    expect(JSON.stringify(out)).not.toMatch(/N123AB|EJA456|N911KC/);
  });
});
