import type { IncomingMessage, ServerResponse } from 'node:http';
import { createHash } from 'node:crypto';
import { constants, deflateRawSync } from 'node:zlib';
import { AT_REST } from '../../../shared/model.ts';
import type { Entity } from '../../../shared/model.ts';
import type { Store } from './store.ts';

// A gzip stream is a header plus raw deflate blocks. Ending each block with a full flush makes blocks independent, so every
// message is compressed once and the same bytes go to every viewer, whenever they joined.
const GZIP_HEADER = Buffer.from([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff]);
const pack = (s: string) => deflateRawSync(s, { level: 6, finishFlush: constants.Z_FULL_FLUSH });
interface Client { res: ServerResponse; gz: boolean; key: string }
/** Everything the city knows at one moment, `n` changes into this server's run. */
interface Snap { n: number; t: number; raw: string; sse?: string; gz?: Buffer; body: Partial<Record<Part, Promise<Buffer>>> }
/** All of it, or in two: what is wanted at once, and what is at rest. */
export type Part = 'all' | 'now' | 'rest';
/** How long a snapshot is handed out before a new one is made, and how far back changes are kept for viewers who join from one or come back. */
const SNAP_MS = 2000, KEEP_MS = 120e3, KEEP_CHARS = 4e6;

export class Streams {
  private clients = new Set<Client>(); private perKey = new Map<string, number>(); private snap: Snap | null = null;
  /** changes since the server started, and a name for this run so that a number from an earlier run is not taken for one of these */
  private n = 0; private run = Date.now().toString(36); private past: { n: number; t: number; msg: string }[] = []; private chars = 0;
  sent = 0; peak = 0;
  constructor(private store: Store, private max: number, private maxPerKey: number) {
    store.onDelta((d) => {
      const r = this.rest; if (r && ((d.up ?? []).some((e) => AT_REST.has(e.kind) || r.ids.has(e.id)) || (d.patch ?? []).some((p) => r.ids.has(p.id)) || (d.del ?? []).some((id) => r.ids.has(id)))) this.rest = null;
      const n = ++this.n, t = Date.now(), msg = `id: ${this.run}.${n}\nevent: d\ndata: ${JSON.stringify(d)}\n\n`; this.past.push({ n, t, msg }); this.chars += msg.length;
      while (this.past.length && (this.chars > KEEP_CHARS || t - this.past[0].t > KEEP_MS)) this.chars -= this.past.shift()!.msg.length;
      if (this.clients.size) this.broadcast(msg);
    });
    setInterval(() => this.broadcast(`event: t\ndata: ${Date.now()}\n\n`), 15000).unref();
  }
  get size() { return this.clients.size; }
  /** The changes after number n, as one text, or null when they are no longer all here. */
  private since(n: number): string | null { if (n === this.n) return ''; const i = this.past.findIndex((p) => p.n === n + 1); return i < 0 || n > this.n ? null : this.past.slice(i).map((p) => p.msg).join(''); }
  /** Shared by the stream and /api/snapshot. It says which change it is up to (`at`); whoever reads it asks the stream for what came after. */
  private latest(): Snap {
    const s = this.snap; if (s && (s.n === this.n || (Date.now() - s.t < SNAP_MS && this.since(s.n) !== null))) return s;
    this.store.flush(); return (this.snap = { n: this.n, t: Date.now(), raw: JSON.stringify({ at: `${this.run}.${this.n}`, ...this.store.snapshot() }), body: {} });
  }
  /** The snapshot, or a part of it, as a compressed body, packed once however many ask. */
  snapshot(gz: (s: string) => Promise<Buffer>, part: Part = 'all'): Promise<Buffer> {
    const s = this.latest(); let b = s.body[part]; if (b) return b; let raw = s.raw;
    if (part !== 'all') { const d = JSON.parse(raw), up = (d.up as Entity[]).filter((e) => AT_REST.has(e.kind) === (part === 'rest')); raw = JSON.stringify(part === 'now' ? { ...d, up, rest: true } : { at: d.at, now: d.now, up }); }
    b = s.body[part] = gz(raw); b.catch(() => { delete s.body[part]; }); return b;
  }
  /** What is at rest, by source: its name for the state (a sum over all it says, so it stays the same when the server starts again), and the text. Kept until something at rest changes. */
  private rest: { at: string; ids: Set<string>; by: Map<string, { sum: string; text: string }>; packed: Map<string, Promise<Buffer>> } | null = null;
  /** What is at rest, for a page that has some of it from an earlier visit: only the sources whose state is not the one it names come whole, the others are called the same. `have`: source:sum,source:sum */
  async atRest(gz: (s: string) => Promise<Buffer>, have: string): Promise<Buffer> {
    const s = this.latest(); if (!this.rest) {
      const ids = new Set<string>(), lists = new Map<string, Entity[]>(); for (const e of this.store.entities.values()) if (AT_REST.has(e.kind)) { ids.add(e.id); const l = lists.get(e.source); if (l) l.push(e); else lists.set(e.source, [e]); }
      this.rest = { at: `${this.run}.${s.n}`, ids, packed: new Map(), by: new Map([...lists].map(([k, l]) => { const text = l.sort((a, b) => (a.id < b.id ? -1 : 1)).map((e) => JSON.stringify(e)).join(','); return [k, { sum: createHash('sha1').update(text).digest('hex').slice(0, 12), text }]; })) };
    }
    const r = this.rest, theirs = new Map(have.slice(0, 6000).split(',').map((x) => { const i = x.lastIndexOf(':'); return [x.slice(0, i), x.slice(i + 1)] as const })), same = [...r.by].filter(([k, v]) => theirs.get(k) === v.sum).map(([k]) => k), key = same.join();
    let b = r.packed.get(key); if (b) return b; const skip = new Set(same);
    b = gz(`{"at":${JSON.stringify(r.at)},"now":${Date.now()},"same":${JSON.stringify(same)},"sums":${JSON.stringify(Object.fromEntries([...r.by].map(([k, v]) => [k, v.sum])))},"up":[${[...r.by].filter(([k]) => !skip.has(k)).map(([, v]) => v.text).join(',')}]}`);
    if (r.packed.size > 7) r.packed.delete(r.packed.keys().next().value!); r.packed.set(key, b); b.catch(() => r.packed.delete(key)); return b;
  }
  private broadcast(msg: string) { let z: Buffer | null = null; for (const c of this.clients) this.write(c, c.gz ? (z ??= pack(msg)) : msg); }
  private write(c: Client, b: Buffer | string) {
    // a viewer that cannot keep up is dropped; it reconnects to a fresh snapshot
    if (c.res.writableLength > 1.5e6) { c.res.destroy(); return; }
    c.res.write(b); this.sent += b.length;
  }
  /** `after`: the change the viewer already has. It gets what followed, or, when that is no longer known, everything. */
  open(req: IncomingMessage, res: ServerResponse, key: string, after: string | null = null): 'ok' | 'full' {
    if (this.clients.size >= this.max || (this.perKey.get(key) ?? 0) >= this.maxPerKey) return 'full';
    const gz = process.env.STREAM_GZIP !== '0' && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-transform', 'x-accel-buffering': 'no', vary: 'accept-encoding', ...(gz ? { 'content-encoding': 'gzip' } : {}) });
    req.socket.setNoDelay(true); const c: Client = { res, gz, key }, put = (b: Buffer | string) => { res.write(b); this.sent += b.length; }; if (gz) res.write(GZIP_HEADER);
    const [run, n] = (after ?? '').split('.'), missed = run === this.run && /^\d+$/.test(n ?? '') ? this.since(+n) : null;
    let rest = missed; if (rest === null) { const s = this.latest(), sse = (s.sse ??= `id: ${this.run}.${s.n}\nevent: s\ndata: ${s.raw}\n\n`); put(gz ? (s.gz ??= pack(sse)) : sse); rest = this.since(s.n)!; }
    // the time first: the changes that follow it were made earlier, and must not set the viewer's clock
    const more = `retry: 3000\nevent: t\ndata: ${Date.now()}\n\n` + rest; put(gz ? pack(more) : more);
    this.clients.add(c); this.perKey.set(key, (this.perKey.get(key) ?? 0) + 1); this.peak = Math.max(this.peak, this.clients.size); let done = false;
    const bye = () => { if (done) return; done = true; this.clients.delete(c); const n = (this.perKey.get(key) ?? 1) - 1; if (n > 0) this.perKey.set(key, n); else this.perKey.delete(key); }; res.on('close', bye); res.on('error', bye); return 'ok';
  }
  closeAll() { for (const c of this.clients) c.res.destroy(); }
}
