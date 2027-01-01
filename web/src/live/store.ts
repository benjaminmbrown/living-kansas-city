import { AT_REST, MOVING } from '../../../shared/model.ts';
import { type Keep, type Kept, together } from './keep.ts';
import type { CityEvent, Delta, Entity, EnvReading, Observation, SourceHealth } from '../../../shared/model.ts';

type Fn = () => void;
/** Client mirror of the server's state, kept in step over Server-Sent Events. */
export class Live {
  entities = new Map<string, Entity>(); events = new Map<string, CityEvent>(); env = new Map<string, EnvReading>(); obs = new Map<string, Observation>(); health = new Map<string, SourceHealth>();
  skew = 0; connected = false; lastMsg = 0; private es: EventSource | null = null; private wait = 1000;
  /** the last change this page has, as the server names it */ private at = ''; private turn = 0;
  /** When to ask for what is at rest, which is most of everything and seldom wanted in the first seconds. */ later: Promise<unknown> = Promise.resolve();
  /** what is at rest, from an earlier visit */ keep: Keep | null = null;
  /** the changes heard while that is still to come, and which asking they are for */ private held: { at: string; d: Delta }[] | null = null; private asking = 0;
  onEntity: ((e: Entity, fresh: boolean) => void)[] = []; onDrop: ((id: string) => void)[] = []; onStatic: Fn[] = []; onEvents: ((added: CityEvent[], snapshot: boolean) => void)[] = []; onEnv: ((k: string) => void)[] = []; onObs: Fn[] = []; onState: Fn[] = []; onReset: Fn[] = [];
  now() { return Date.now() + this.skew; }
  get<T = any>(k: string): T | undefined { return this.env.get(k)?.value as T; }
  start() {
    this.es?.close(); this.es = null; const turn = ++this.turn;
    if (!this.dog) this.dog = setInterval(() => { if (this.es && Date.now() - this.lastMsg > 45000) { this.state(false); this.es.close(); this.start(); } }, 10000);
    // after a short break the stream carries on from the last change; otherwise everything is asked for again
    if (this.at && Date.now() - this.lastMsg < 100e3) return this.join(turn);
    // Everything at once is megabytes. As one message of a stream it holds up a phone several times longer than as a plain file, so it
    // comes as a file, and the stream then starts from the change that file is up to. If the file fails, the stream brings it all.
    this.at = ''; void fetch('/api/snapshot?part=now', { signal: AbortSignal.timeout(45000) }).then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d: Delta) => { if (turn === this.turn) { this.snapshot(d); this.at = d.at ?? ''; } }).catch(() => {}).then(() => { if (turn === this.turn) this.join(turn); });
  }
  private join(turn: number) {
    const es = (this.es = new EventSource('/api/stream' + (this.at ? '?after=' + this.at : ''))); this.lastMsg = Date.now();
    const on = (k: string, f: (data: string) => void) => es.addEventListener(k, (e) => { if (turn !== this.turn) return; const m = e as MessageEvent; this.lastMsg = Date.now(); if (m.lastEventId) this.at = m.lastEventId; f(m.data); });
    on('s', (x) => { this.snapshot(JSON.parse(x)); }); on('d', (x) => { const d: Delta = JSON.parse(x); this.held?.push({ at: this.at, d }); this.delta(d, false); }); on('t', (x) => { this.wait = 1000; this.clock(+x); this.state(true); });
    es.onerror = () => { this.state(false); es.close(); if (this.es !== es) return; this.es = null; setTimeout(() => this.start(), this.wait * (0.8 + Math.random() * 0.4)); this.wait = Math.min(30000, this.wait * 1.8); };
  }
  private dog: any = 0;
  private state(c: boolean) { if (c !== this.connected) { this.connected = c; this.onState.forEach((f) => f()); } }
  private heard = 0; private sure = false;
  /** The server's time. A snapshot's is as old as its download, so it only serves until the stream says. */
  private clock(t: number, sure = true) { if (this.sure && !sure) return; this.heard = t; const s = t - Date.now(); this.skew = this.sure ? this.skew * 0.9 + s * 0.1 : s; this.sure = sure; }
  /** What is at rest, once it is wanted. It is up to some change, as the first part was, and that may be before or after where this page is by then: so it is taken as it is, and what was heard after it is done again. */
  private async others(ask: number) {
    let keep = this.keep, ready = keep?.sums().catch(() => null) ?? null; await this.later; for (let wait = 3000; ask === this.asking; wait = Math.min(60000, wait * 2)) {
      const sums = keep ? await ready : null; if (!sums) keep = null; const mine = sums ? '&have=' + encodeURIComponent(Object.entries(sums).map((x) => x.join(':')).join(',')) : '';
      const d: Delta | null = await fetch('/api/snapshot?part=rest' + mine, { priority: 'low', signal: AbortSignal.timeout(60000) }).then((r) => (r.ok ? r.json() : null)).catch(() => null); if (ask !== this.asking) return;
      if (!d) { await new Promise((r) => setTimeout(r, wait)); continue; }
      if (keep && d.sums) { const fresh = d.up ?? [], all = await together(d, keep).catch(() => null); if (ask !== this.asking) return; if (!all) { keep = ready = null; continue; } /* the shelf was emptied meanwhile: without it, then */ void this.store(keep, d, fresh); d.up = all; }
      const held = this.held ?? [], [run, n] = (d.at ?? '').split('.'), after = held.filter((h) => { const [r, m] = h.at.split('.'); return r === run && +m > +n; }); this.held = null;
      if (this.at.split('.')[0] !== run) { this.at = ''; this.start(); return; } // the server has started again meanwhile
      const rests = (e?: Entity) => !!e && AT_REST.has(e.kind), have = new Set((d.up ?? []).map((e) => e.id)), del = [...this.entities.values()].filter((e) => rests(e) && !have.has(e.id)).map((e) => e.id);
      this.delta({ now: 0, up: d.up, del }, false); for (const h of after) this.delta({ now: 0, up: h.d.up?.filter(rests), patch: h.d.patch?.filter((p) => rests(this.entities.get(p.id))), del: h.d.del?.filter((id) => rests(this.entities.get(id))) }, false);
      this.onEvents.forEach((f) => f([], true)); return;
    }
  }
  /** Puts what came new on the shelf, when the page has nothing better to do. That it cannot is no reason to trouble anyone. */
  private async store(keep: Keep, d: Delta, fresh: Entity[]) {
    const by = new Map<string, Entity[]>(), same = new Set(d.same); for (const e of fresh) { const l = by.get(e.source); if (l) l.push({ ...e }); else by.set(e.source, [{ ...e }]); } // as they came: later changes are made to the ones on the map
    const rows: Kept[] = Object.entries(d.sums!).filter(([s]) => !same.has(s)).map(([source, sum]) => ({ source, sum, saved: this.now(), text: '' })); await new Promise<void>((r) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(() => r(), { timeout: 8000 }) : setTimeout(r, 0)));
    for (const r of rows) { r.text = JSON.stringify(by.get(r.source) ?? []); await new Promise((f) => setTimeout(f, 0)); }
    await keep.put(rows, Object.keys(d.sums!)).catch(() => {});
  }
  private snapshot(d: Delta) {
    const ask = ++this.asking; this.held = d.rest ? [] : null; if (d.rest) void this.others(ask);
    const keep = new Set((d.up ?? []).map((e) => e.id)); for (const [id, e] of [...this.entities]) if (!keep.has(id) && !(d.rest && AT_REST.has(e.kind))) { this.entities.delete(id); this.onDrop.forEach((f) => f(id)); }
    this.events.clear(); this.obs.clear(); this.env.clear(); this.lastMsg = Date.now(); this.delta(d, true);
  }
  private delta(d: Delta, snap: boolean) {
    if (d.now >= this.heard) this.clock(d.now, !snap); /* older: a change from before this page joined */ let st = false; const still = (e?: Entity) => !!e && !MOVING.has(e.kind); // vehicles are drawn by the fleet, not among the markers
    for (const e of d.up ?? []) { this.entities.set(e.id, e); this.onEntity.forEach((f) => f(e, true)); st ||= still(e); }
    for (const p of d.patch ?? []) { const e = this.entities.get(p.id); if (!e) continue; for (const [k, v] of Object.entries(p)) if (v === null) delete (e as any)[k]; else (e as any)[k] = v; this.onEntity.forEach((f) => f(e, false)); if (p.props || p.lat !== undefined) st ||= still(e); }
    for (const id of d.del ?? []) { st ||= still(this.entities.get(id)); this.entities.delete(id); this.onDrop.forEach((f) => f(id)); }
    const added: CityEvent[] = []; for (const e of d.ev ?? []) { if (!this.events.has(e.id)) added.push(e); this.events.set(e.id, e); } for (const id of d.evDel ?? []) this.events.delete(id); if (d.ev || d.evDel || snap) this.onEvents.forEach((f) => f(added, snap));
    for (const r of d.env ?? []) { this.env.set(r.key, r); this.onEnv.forEach((f) => f(r.key)); }
    for (const o of d.obs ?? []) this.obs.set(o.id, o); for (const id of d.obsDel ?? []) this.obs.delete(id); if (d.obs || d.obsDel || snap) this.onObs.forEach((f) => f());
    for (const h of d.health ?? []) this.health.set(h.id, h); if (st) this.onStatic.forEach((f) => f());
  }
}
