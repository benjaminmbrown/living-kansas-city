import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { Store } from '../server/src/core/store.ts';
import { Streams } from '../server/src/core/stream.ts';
import type { Keep, Kept } from '../web/src/live/keep.ts';
import { Live } from '../web/src/live/store.ts';

/** A visitor who comes back has most places already. What can go wrong: a place that was taken down shows again, or one that changed stays old. So the real store and page store meet here with a shelf in between. */
const spot = (source: string, n: number, lat = 39, more = {}): any => ({ id: `${source}:${n}`, kind: 'place', source, basis: 'observed', label: 'n' + n, lat, lon: -94.5, t: 1, props: {}, ...more });
class Shelf implements Keep { rows = new Map<string, Kept>(); broken = false; async sums() { if (this.broken) throw new Error('no storage'); return Object.fromEntries([...this.rows.values()].map((r) => [r.source, r.sum])); } async get(l: string[]) { return l.map((s) => structuredClone(this.rows.get(s) ?? null)); } async put(rows: Kept[], all: string[]) { for (const r of structuredClone(rows)) this.rows.set(r.source, r); for (const k of this.rows.keys()) if (!all.includes(k)) this.rows.delete(k); } }
class Source { static last: Source; on = new Map<string, (e: any) => void>(); onerror = () => {}; parts: string[] = []; read = 0; res: any; constructor(url: string) { Source.last = this; this.res = Object.assign(new EventEmitter(), { writableLength: 0, writeHead() {}, write: (b: any) => this.parts.push(String(b)), destroy() {} }); server.open(Object.assign(new EventEmitter(), { headers: {}, socket: { setNoDelay() {} } }) as any, this.res, 'k', new URL(url, 'http://h').searchParams.get('after')); }
  addEventListener(k: string, f: (e: any) => void) { this.on.set(k, f); } close() { this.res.emit('close'); } pump() { const all = this.parts.join('').split('\n\n').filter(Boolean); for (const m of all.slice(this.read)) this.on.get(/^event: (.*)$/m.exec(m)![1])?.({ data: /^data: (.*)$/m.exec(m)![1], lastEventId: /^id: (.*)$/m.exec(m)?.[1] ?? '' }); this.read = all.length; } }
let server: Streams, sent: string[] = []; const raw = async (x: string) => Buffer.from(x), settle = async () => { for (let i = 0; i < 30; i++) await new Promise((r) => setTimeout(r, 0)); };
afterEach(() => { vi.unstubAllGlobals(); sent = []; });
async function visit(keep: Keep | null, between = () => {}) {
  vi.stubGlobal('EventSource', Source); vi.stubGlobal('fetch', async (u: string) => { const q = new URL(u, 'http://h').searchParams, have = q.get('have'), b = String(await (have === null ? server.snapshot(raw, q.get('part') as any) : server.atRest(raw, have))); if (q.get('part') === 'rest') { sent.push(b); between(); } return { ok: true, json: async () => JSON.parse(b) }; });
  const live = new Live(); live.keep = keep; live.start(); await settle(); Source.last.pump(); return live;
}
const same = (live: Live, store: Store) => { const f = (m: Map<string, any>) => [...m.values()].map((e) => [e.id, e.lat, e.label]).sort(); expect(f(live.entities)).toEqual(f(store.entities)); };
const city = () => { const store = new Store(); server = new Streams(store, 9, 9); store.setEntities('parks', 'a', [spot('parks', 1), spot('parks', 2)]); store.setEntities('art', 'a', [spot('art', 1), spot('art', 2)]); store.flush(); return store; };

describe('places kept from an earlier visit', () => {
  it('are not sent again, also not by a server that has started anew', async () => {
    const store = city(), shelf = new Shelf(); same(await visit(shelf), store); expect(JSON.parse(sent[0]).up).toHaveLength(4); expect([...shelf.rows.values()].every((r) => r.saved > 1e12)).toBe(true);
    const again = city(); same(await visit(shelf), again); expect(JSON.parse(sent[1])).toMatchObject({ up: [], same: ['parks', 'art'] });
  });
  it('give way where a source has changed, and what it took down is gone', async () => {
    const store = city(), shelf = new Shelf(); await visit(shelf); store.setEntities('art', 'a', [spot('art', 2, 39.5), spot('art', 3)]); store.flush();
    const live = await visit(shelf); same(live, store); expect(live.entities.has('art:1')).toBe(false); expect(JSON.parse(sent[1]).same).toEqual(['parks']); await visit(shelf); expect(JSON.parse(sent[2]).up).toEqual([]);
  });
  it('are thrown out with a source that is no more', async () => { const store = city(), shelf = new Shelf(); await visit(shelf); store.setEntities('art', 'a', []); store.flush(); same(await visit(shelf), store); expect([...shelf.rows.keys()]).toEqual(['parks']); });
  it('do not hide what expired while the visitor was away', async () => { const store = new Store(); server = new Streams(store, 9, 9); store.setEntities('fungi', 'a', [spot('fungi', 1, 39, { expires: 5000 }), spot('fungi', 2)]); store.flush(); const shelf = new Shelf(); await visit(shelf); store.sweep(6000); store.flush(); const live = await visit(shelf); same(live, store); expect([...live.entities.keys()]).toEqual(['fungi:2']); });
  it('miss nothing that changes while the answer is on its way', async () => { const store = city(), shelf = new Shelf(); await visit(shelf); const live = await visit(shelf, () => { store.putEntity(spot('parks', 1, 39.7)); store.dropEntity('art:2'); store.putEntity(spot('art', 9)); store.flush(); Source.last.pump(); }); same(live, store); same(await visit(shelf), store); });
  it('stay as they came, although the map goes on changing them', async () => { const store = city(), shelf = new Shelf(), live = await visit(shelf); store.putEntity(spot('parks', 1, 39.9)); store.flush(); Source.last.pump(); same(live, store); expect(JSON.parse(shelf.rows.get('parks')!.text)[0].lat).toBe(39); same(await visit(shelf), store); });
  it('are done without when the browser has no storage, or has lost some of it', async () => {
    const store = city(), shelf = new Shelf(); shelf.broken = true; same(await visit(shelf), store); expect(shelf.rows.size).toBe(0); shelf.broken = false; await visit(shelf); const get = shelf.get.bind(shelf); shelf.get = async (l) => (await get(l)).map((r) => (r?.source === 'art' ? null : r)); same(await visit(shelf), store);
    shelf.get = async (l) => (await get(l)).map((r) => r && { ...r, sum: 'other' }); same(await visit(shelf), store);
  });
  it('can be asked for by a page that says nonsense', async () => { const store = city(); void store; for (const have of ['', ':', ',,,', 'parks', 'parks:', 'x'.repeat(20000)]) expect(JSON.parse(String(await server.atRest(raw, have))).up).toHaveLength(4); });
});
