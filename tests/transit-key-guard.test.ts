import { createServer, type IncomingHttpHeaders, type Server } from 'node:http';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Runner } from '../server/src/core/runtime.ts';
import { Store } from '../server/src/core/store.ts';
import { check, CITY } from '../shared/city.ts';

/**
 * An agency's API key must reach that agency and nowhere else: not another host, not the log, not /api/sources or the live
 * stream (both carry health), not a vehicle's card. These run the real Runner and fetcher against local servers. The feed
 * bytes are synthetic, built here to the GTFS-realtime schema.
 */
const KEY = 'sk-test-9f8e7d6c5b4a';
const varint = (n: number) => { const o = []; do { o.push((n % 128) | (n >= 128 ? 128 : 0)); n = Math.floor(n / 128); } while (n); return Buffer.from(o); };
const f = (no: number, v: Buffer | string) => { const b = Buffer.from(v); return Buffer.concat([varint(no * 8 + 2), varint(b.length), b]); };
const float = (no: number, v: number) => { const b = Buffer.alloc(4); b.writeFloatLE(v); return Buffer.concat([varint(no * 8 + 5), b]); };
/** FeedMessage with one vehicle, "bus-7" on route 47 in the middle of the map. */
const feed = () => f(2, Buffer.concat([f(1, 'e1'), f(4, Buffer.concat([f(1, f(5, '47')), f(2, Buffer.concat([float(1, CITY.center.lat), float(2, CITY.center.lon)])), f(8, f(1, 'bus-7'))]))]));

const servers: Server[] = [];
async function serve(answer: (path: string) => { status?: number; headers?: Record<string, string>; body?: Buffer | string }) {
  const seen: { path: string; headers: IncomingHttpHeaders }[] = [];
  const s = createServer((q, r) => { seen.push({ path: q.url!, headers: q.headers }); const a = answer(q.url!); r.writeHead(a.status ?? 200, a.headers); r.end(a.body); });
  servers.push(s); await new Promise<void>((ok) => s.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${(s.address() as any).port}`, seen };
}
async function adapters(transit: unknown[]) {
  vi.resetModules();
  vi.doMock('../shared/city.ts', async (orig) => { const m = await orig<typeof import('../shared/city.ts')>(); return { ...m, CITY: { ...m.CITY, transit } }; });
  return (await import('../server/src/adapters/transit/gtfs-rt.ts')).default;
}
const runners: Runner[] = [];
const run = (a: any, env: Record<string, string>, store = new Store()) => { const r = new Runner(a, store, null, env); runners.push(r); return { r, store }; };
const logs = () => { const out: string[] = []; for (const k of ['log', 'warn', 'error'] as const) vi.spyOn(console, k).mockImplementation((...a) => { out.push(a.map(String).join(' ')); }); return out; };
/** everything a visitor or an operator can read about a source */
const visible = (store: Store, out: string[]) => JSON.stringify([store.snapshot(), [...store.health.values()]]) + out.join('\n');

afterEach(() => { runners.splice(0).forEach((r) => r.stop()); servers.splice(0).forEach((s) => s.close()); vi.restoreAllMocks(); });

describe('a transit key', () => {
  it('goes with the positions request only, not the static GTFS download, and is not on any vehicle', async () => {
    const api = await serve(() => ({ body: feed() })), files = await serve(() => ({ status: 404 }));
    const [a] = await adapters([{ id: 'kc', name: 'KCATA', vehicles: api.url + '/vp', gtfs: files.url + '/gtfs.zip', key: { env: 'KC_KEY' } }]);
    const out = logs(), { r, store } = run(a, { KC_KEY: KEY });
    await r.tick();
    expect(api.seen[0].headers.authorization).toBe(KEY);
    expect(files.seen).toHaveLength(1);
    expect(JSON.stringify(files.seen[0].headers)).not.toContain(KEY);
    expect([...store.entities.keys()]).toEqual(['transit-kc:bus-7']);
    expect(visible(store, out)).not.toContain(KEY);
  });

  it('is not carried to another host by a redirect, even under a header name of its own', async () => {
    const other = await serve(() => ({ body: feed() })), api = await serve(() => ({ status: 302, headers: { location: other.url + '/vp' } }));
    const [a] = await adapters([{ id: 'kc', name: 'KCATA', vehicles: api.url + '/vp', key: { env: 'KC_KEY', header: 'x-api-key' } }]);
    logs(); const { r } = run(a, { KC_KEY: KEY });
    await r.tick();
    expect(api.seen[0].headers['x-api-key']).toBe(KEY);
    expect(other.seen).toHaveLength(0);
    expect(r.health.state).toBe('error');
  });

  it('is not in the error text or the log when the refusal quotes it back', async () => {
    const api = await serve(() => ({ status: 401, body: `invalid key ${KEY}` }));
    const [a] = await adapters([{ id: 'kc', name: 'KCATA', vehicles: api.url + '/vp', key: { env: 'KC_KEY' } }]);
    const out = logs(), { r, store } = run(a, { KC_KEY: KEY });
    await r.tick();
    expect(r.health.error).toBe(`HTTP 401 ${new URL(api.url).host}`);
    expect(out.join('\n')).toContain('HTTP 401');
    expect(visible(store, out)).not.toContain(KEY);
  });

  it('is taken out of any error an adapter throws with a secret in it', async () => {
    const out = logs();
    const { r, store } = run({ id: 't', intervalMs: 15e3, requires: ['KC_KEY'], poll: async (c: any) => { throw new Error(`bad request with ${c.secret('KC_KEY')}`); } }, { KC_KEY: KEY });
    await r.tick();
    expect(r.health.error).toBe('bad request with ***');
    expect(visible(store, out)).not.toContain(KEY);
  });

  it('with a line break inside is refused before it can be quoted by the request', async () => {
    const api = await serve(() => ({ body: feed() }));
    const [a] = await adapters([{ id: 'kc', name: 'KCATA', vehicles: api.url + '/vp', key: { env: 'KC_KEY' } }]);
    const out = logs(), { r, store } = run(a, { KC_KEY: 'sk-test-9f8e\n7d6c5b4a' });
    await r.tick();
    expect(api.seen).toHaveLength(0);
    expect(r.health.error).toMatch(/KC_KEY/);
    expect(visible(store, out)).not.toMatch(/9f8e|7d6c/);
  });

  it('that is missing or empty leaves only its own feed dormant', async () => {
    const keyed = await serve(() => ({ body: feed() })), open = await serve(() => ({ body: feed() }));
    const list = await adapters([
      { id: 'kc', name: 'KCATA', vehicles: keyed.url + '/vp', key: { env: 'KC_KEY' } },
      { id: 'open', name: 'Open agency', vehicles: open.url + '/vp' },
    ]);
    logs();
    for (const env of [{}, { KC_KEY: '' }] as Record<string, string>[]) {
      const store = new Store(), [k, o] = list.map((a) => run(a, env, store).r);
      k.start(); o.start();
      await vi.waitFor(() => expect(store.entities.has('transit-open:bus-7')).toBe(true));
      expect(k.health).toMatchObject({ state: 'dormant', missing: ['KC_KEY'] });
      expect(keyed.seen).toHaveLength(0);
    }
  });

  it('needs an https feed and a named variable in city.json', () => {
    const kc = { id: 'kc', name: 'KCATA', vehicles: 'https://example.test/vp', key: { env: 'KC_KEY' }, history: false };
    expect(() => check({ ...CITY, transit: [kc] }, CITY.id)).not.toThrow();
    expect(() => check({ ...CITY, transit: [{ ...kc, vehicles: 'http://example.test/vp' }] }, CITY.id)).toThrow(/transit/);
    expect(() => check({ ...CITY, transit: [{ ...kc, key: {} }] }, CITY.id)).toThrow(/transit/);
    expect(() => check({ ...CITY, transit: [{ ...kc, history: 'false' }] }, CITY.id)).toThrow(/transit/);
  });
});
