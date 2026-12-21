import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Db } from '../server/src/core/db.ts';
import { Runner } from '../server/src/core/runtime.ts';
import { Store } from '../server/src/core/store.ts';
import { Intelligence } from '../server/src/intel/engine.ts';

/**
 * A source with history: false is live on the map and leaves no copy of what it reports in the database: not in playback
 * frames, event or reading history, observations, its own cache, or the saved result reloaded at start.
 */
const now = Date.now();
const bus = (source: string) => ({ id: `${source}:v-${source}`, kind: 'bus' as const, source, label: source, lat: 39.1, lon: -94.58, t: now, basis: 'observed' as const, props: {} });
/** a slow source, so the runner would normally save its result for the next start */
const adapter = (id: string, history?: boolean) => ({
  id, history, intervalMs: 3600e3,
  poll: async (c: any) => {
    c.setEntities([bus(id)]);
    c.setEvents([{ id: `${id}:alert`, kind: 'transit-alert', source: id, title: `alert ${id}`, t: now, severity: 1, basis: 'observed', props: {} }]);
    c.env(`env-${id}`, `reading ${id}`);
    c.cacheSet('last', `cached ${id}`);
  },
});
/** every row of every table, with frames unpacked */
const dump = (db: Db) => ['frames', 'events', 'env', 'obs', 'kv'].flatMap((t) => (db.db.prepare(`select * from ${t}`).all() as any[]).map((r) => JSON.stringify({ t, ...r, body: Buffer.isBuffer(r.body) ? gunzipSync(r.body).toString() : r.body }))).join('\n');

const runners: Runner[] = [];
afterEach(() => { runners.splice(0).forEach((r) => r.stop()); });
async function once(db: Db) {
  const store = new Store();
  for (const a of [adapter('private', false), adapter('kept')]) { const r = new Runner(a, store, db); runners.push(r); await r.tick(); }
  return store;
}

describe('a source that opts out of history', () => {
  it('stays live while nothing it reports is written', async () => {
    const db = new Db(':memory:'), store = await once(db);
    new Intelligence(store, db, [{ id: 'near', run: (c) => { for (const e of c.entities('bus')) c.emit({ id: `seen-${e.source}`, text: `seen ${e.id}`, certainty: 'observed', kind: 'x', weight: 1, evidence: [e] }); } }]).tick();
    db.writeFrame(store); db.writeEvents(store, new Map());
    expect(store.entities.has('private:v-private')).toBe(true);
    expect(store.events.has('private:alert')).toBe(true);
    const rows = dump(db);
    for (const mine of ['kept:v-kept', 'alert kept', 'reading kept', 'cached kept', 'seen kept:v-kept']) expect(rows).toContain(mine);
    expect(rows).not.toContain('private');
    expect(db.frames(0, Date.now() + 1000).flatMap((x) => x.rows.map((r) => r[0]))).toEqual(['kept:v-kept']);
  });

  it('does not reload a result saved before it opted out', () => {
    const db = new Db(':memory:'), store = new Store(), kv = vi.spyOn(db, 'kvGet');
    db.kvSet('state:private', { at: now, ent: { '': [bus('private')] }, ev: {}, env: {} });
    const r = new Runner({ ...adapter('private', false), requires: [] }, store, db); runners.push(r);
    r.start(60e3);
    expect(store.entities.size).toBe(0);
    expect(kv).not.toHaveBeenCalled();
  });

  it('is set from the transit entry in city.json', async () => {
    vi.resetModules();
    vi.doMock('../shared/city.ts', async (orig) => { const m = await orig<typeof import('../shared/city.ts')>(); return { ...m, CITY: { ...m.CITY, transit: [{ id: 'a', name: 'A', vehicles: 'https://example.test/a', history: false }, { id: 'b', name: 'B', vehicles: 'https://example.test/b' }] } }; });
    const list = (await import('../server/src/adapters/transit/gtfs-rt.ts')).default, store = new Store();
    list.forEach((a) => runners.push(new Runner(a, store, null)));
    expect([...store.noHistory]).toEqual(['transit-a']);
  });
});
