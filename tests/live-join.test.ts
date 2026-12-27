import { afterEach, describe, expect, it, vi } from 'vitest';
import { EventEmitter } from 'node:events';
import { gunzipSync, constants } from 'node:zlib';
import { Store } from '../server/src/core/store.ts';
import { Streams } from '../server/src/core/stream.ts';
import { Live } from '../web/src/live/store.ts';

/**
 * A page takes the whole city as a file and then joins the stream from the change that file is up to. What can go wrong is a
 * change that falls between the two: a bus that never moves again, a closed road that stays closed. So the real store and
 * stream feed the real page store here, with changes made in every gap, and at the end both must hold the same things.
 */
const bus = (n: number, lat: number, kind = 'bus'): any => ({ id: 'x:' + n, kind, source: 'x', basis: 'observed', label: 'n' + n, lat, lon: -94.5, t: 1, props: {} });
const req = (gz: boolean) => Object.assign(new EventEmitter(), { headers: gz ? { 'accept-encoding': 'gzip' } : {}, socket: { setNoDelay() {} } }) as any;
class Res extends EventEmitter { parts: Buffer[] = []; writableLength = 0; writeHead() {} write(b: Buffer | string) { this.parts.push(Buffer.from(b as any)); } destroy() { this.emit('close'); } }
const text = (r: Res, gz: boolean) => { const b = Buffer.concat(r.parts); return (gz ? gunzipSync(b, { finishFlush: constants.Z_SYNC_FLUSH }) : b).toString(); };
const events = (s: string) => s.split('\n\n').filter(Boolean).map((m) => ({ id: /^id: (.*)$/m.exec(m)?.[1] ?? '', type: /^event: (.*)$/m.exec(m)![1], data: /^data: (.*)$/m.exec(m)![1] }));
const raw = async (s: Streams) => JSON.parse((await s.snapshot(async (x) => Buffer.from(x))).toString());

/** The page's side of a stream, reading what the server wrote. */
class Source { static all: Source[] = []; on = new Map<string, (e: any) => void>(); onerror = () => {}; closed = false; read = 0; res = new Res(); constructor(public url: string) { Source.all.push(this); server.open(req(false), this.res as any, 'k', new URL(url, 'http://h').searchParams.get('after')); }
  addEventListener(k: string, f: (e: any) => void) { this.on.set(k, f); } close() { this.closed = true; this.res.destroy(); }
  pump() { const all = events(text(this.res, false)); for (const e of all.slice(this.read)) this.on.get(e.type)?.({ data: e.data, lastEventId: e.id }); this.read = all.length; } }
let server: Streams; const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); Source.all = []; });
const page = (snap: () => Promise<any>) => { vi.stubGlobal('EventSource', Source); vi.stubGlobal('fetch', async () => ({ ok: true, json: snap })); return new Live(); };
const same = (live: Live, store: Store) => expect([...live.entities.values()].map((e) => [e.id, e.lat]).sort()).toEqual([...store.entities.values()].map((e) => [e.id, e.lat]).sort());

describe('joining the live stream from a snapshot', () => {
  it('loses nothing that changed between the snapshot and the stream', async () => {
    vi.useFakeTimers(); const store = new Store(); server = new Streams(store, 9, 9); store.setEntities('x', 'a', [bus(1, 39), bus(2, 39), bus(3, 39)]);
    const live = page(async () => { const d = await raw(server); store.setEntities('x', 'a', [bus(1, 39.1), bus(3, 39), bus(4, 39)]); store.flush(); return d; }); live.start(); await settle();
    expect(Source.all[0].url).toMatch(/after=/); Source.all[0].pump(); same(live, store); expect(live.connected).toBe(true); expect(text(Source.all[0].res, false)).not.toContain('event: s');
    store.putEntity(bus(1, 39.2)); store.flush(); Source.all[0].pump(); same(live, store);
  });
  it('after a break carries on from the last change, without everything again', async () => {
    vi.useFakeTimers(); const store = new Store(); server = new Streams(store, 9, 9); store.setEntities('x', 'a', [bus(1, 39), bus(2, 39)]);
    const live = page(() => raw(server)); live.start(); await settle(); Source.all[0].pump(); Source.all[0].onerror();
    store.setEntities('x', 'a', [bus(1, 39.5)]); store.flush(); await vi.advanceTimersByTimeAsync(3000); expect(Source.all).toHaveLength(2); Source.all[1].pump(); same(live, store); expect(text(Source.all[1].res, false)).not.toContain('event: s');
  });
  it('gets everything when the server has started again or has forgotten the change', async () => {
    const store = new Store(); const s = new Streams(store, 9, 9); store.setEntities('x', 'a', [bus(1, 39)]);
    const at = (await raw(s)).at as string; for (const after of [null, '', 'old.3', at.split('.')[0] + '.999', at.split('.')[0] + '.', 'x'.repeat(500)]) { const r = new Res(); s.open(req(true), r as any, 'k', after); const e = events(text(r, true)); expect(e.map((x) => x.type), String(after)).toEqual(['s', 't']); expect(JSON.parse(e[0].data).up).toHaveLength(1); r.destroy(); }
    // more than it keeps: the oldest changes are gone, so a viewer from before them must not be told only the later ones
    for (let i = 0; i < 6; i++) { store.putEntity({ ...bus(1, 39), props: { big: String(i).repeat(1e6) } }); store.flush(); }
    const r = new Res(); s.open(req(true), r as any, 'k', at); expect(events(text(r, true))[0].type).toBe('s');
  });
  it('sends a compressed viewer the same as a plain one', async () => {
    const store = new Store(); const s = new Streams(store, 9, 9); store.setEntities('x', 'a', [bus(1, 39)]); const at = (await raw(s)).at; store.putEntity(bus(1, 39.4)); store.flush();
    const [a, b] = [true, false].map((gz) => { const r = new Res(); s.open(req(gz), r as any, 'k', at); return events(text(r, gz)); }); expect(a.map((e) => [e.id, e.type])).toEqual(b.map((e) => [e.id, e.type])); expect(a.map((e) => e.type)).toEqual(['t', 'd']);
  });
  it('brings it all over the stream when the file cannot be had', async () => {
    const store = new Store(); server = new Streams(store, 9, 9); store.setEntities('x', 'a', [bus(1, 39)]); const live = page(async () => { throw new Error('cut off'); }); live.start(); await settle(); expect(Source.all[0].url).toBe('/api/stream'); Source.all[0].pump(); same(live, store); expect(live.connected).toBe(true);
  });
  it('sets the clock by the stream, not by an old snapshot or a replayed change', async () => {
    vi.useFakeTimers(); vi.setSystemTime(1e12); const store = new Store(); server = new Streams(store, 9, 9); store.setEntities('x', 'a', [bus(1, 39)]);
    const live = page(async () => { const d = await raw(server); store.putEntity(bus(1, 39.4)); store.flush(); vi.setSystemTime(1e12 + 9000); return d; }); live.start(); await settle(); expect(live.skew).toBe(-9000); Source.all[0].pump(); expect(live.skew).toBe(0);
    // a server whose clock was set back is followed, not ignored until it catches up
    const t = (n: number) => { for (let i = 0; i < n; i++) Source.all[0].on.get('t')!({ data: String(Date.now() - 60e3), lastEventId: '' }); }; t(200); expect(live.skew).toBeCloseTo(-60e3, -1);
  });
  it('does not call the markers out of date because a vehicle moved', async () => {
    const store = new Store(); server = new Streams(store, 9, 9); store.setEntities('x', 'a', [bus(1, 39), bus(2, 39, 'venue')]); const live = page(() => raw(server)); let n = 0; live.start(); await settle(); live.onStatic.push(() => n++); const go = () => { store.flush(); Source.all[0].pump(); return n; };
    store.putEntity(bus(1, 39.4)); expect(go()).toBe(0); store.putEntity(bus(2, 39.4, 'venue')); expect(go()).toBe(1); store.putEntity(bus(3, 39)); expect(go()).toBe(1); store.dropEntity('x:1'); expect(go()).toBe(1); store.dropEntity('x:2'); expect(go()).toBe(2);
  });
  it('gets what is at rest later, and misses none of what happened to it before, between or after', async () => {
    vi.useFakeTimers(); const store = new Store(); server = new Streams(store, 9, 9); const park = (n: number, lat: number) => bus(n, lat, 'place'); let go = () => {}; const asked: string[] = [];
    store.setEntities('x', 'a', [bus(1, 39), park(2, 39), park(3, 39), park(4, 39), park(5, 39)]);
    const live = page(async () => null); live.later = new Promise<void>((r) => (go = r)); let slow: (() => void) | null = null;
    vi.stubGlobal('fetch', async (u: string) => { asked.push(u); const part = u.endsWith('now') ? 'now' : 'rest', d = JSON.parse((await server.snapshot(async (x) => Buffer.from(x), part)).toString()); return { ok: true, json: async () => { slow?.(); return d; } }; });
    live.start(); await settle(); Source.all[0].pump(); expect([...live.entities.keys()]).toEqual(['x:1']); expect(live.connected).toBe(true);
    // while it is not even asked for: one moves, one goes, one is new
    store.putEntity(park(2, 39.1)); store.dropEntity('x:3'); store.putEntity(park(6, 39)); store.putEntity(bus(1, 39.3)); store.flush(); Source.all[0].pump(); await vi.advanceTimersByTimeAsync(3000);
    // while it is on its way: the file is older than these
    slow = () => { slow = null; store.putEntity(park(2, 39.2)); store.dropEntity('x:4'); store.dropEntity('x:6'); store.putEntity(park(7, 39)); store.flush(); Source.all[0].pump(); };
    let told = 0; live.onEvents.push((_, all) => (told += +all)); go(); await vi.advanceTimersByTimeAsync(10); await settle(); same(live, store); expect(told).toBe(1); expect(asked).toHaveLength(2);
    store.putEntity(park(5, 39.9)); store.flush(); Source.all[0].pump(); same(live, store);
  });
  it('keeps the places it has when the stream breaks for long, and asks again for them', async () => {
    vi.useFakeTimers(); const store = new Store(); server = new Streams(store, 9, 9); store.setEntities('x', 'a', [bus(1, 39), bus(2, 39, 'place'), bus(3, 39, 'place')]); const live = page(async () => null);
    vi.stubGlobal('fetch', async (u: string) => ({ ok: true, json: async () => JSON.parse((await server.snapshot(async (x) => Buffer.from(x), u.endsWith('now') ? 'now' : 'rest')).toString()) }));
    live.start(); await settle(); await vi.advanceTimersByTimeAsync(10); Source.all[0].pump(); same(live, store); const lost: string[] = []; live.onDrop.push((id) => lost.push(id));
    store.dropEntity('x:3'); store.flush(); server.closeAll(); vi.setSystemTime(Date.now() + 300e3); live.start(); await settle(); await vi.advanceTimersByTimeAsync(10); Source.all[1].pump(); same(live, store); expect(lost).toEqual(['x:3']);
  });
});
