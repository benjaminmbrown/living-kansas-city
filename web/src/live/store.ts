import { MOVING } from '../../../shared/model.ts';
import type { CityEvent, Delta, Entity, EnvReading, Observation, SourceHealth } from '../../../shared/model.ts';

type Fn = () => void;
/** Client mirror of the server's state, kept in step over Server-Sent Events. */
export class Live {
  entities = new Map<string, Entity>(); events = new Map<string, CityEvent>(); env = new Map<string, EnvReading>(); obs = new Map<string, Observation>(); health = new Map<string, SourceHealth>();
  skew = 0; connected = false; lastMsg = 0; private es: EventSource | null = null; private wait = 1000;
  /** the last change this page has, as the server names it */ private at = ''; private turn = 0;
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
    this.at = ''; void fetch('/api/snapshot', { signal: AbortSignal.timeout(45000) }).then(async (r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
      .then((d: Delta) => { if (turn === this.turn) { this.snapshot(d); this.at = d.at ?? ''; } }).catch(() => {}).then(() => { if (turn === this.turn) this.join(turn); });
  }
  private join(turn: number) {
    const es = (this.es = new EventSource('/api/stream' + (this.at ? '?after=' + this.at : ''))); this.lastMsg = Date.now();
    const on = (k: string, f: (data: string) => void) => es.addEventListener(k, (e) => { if (turn !== this.turn) return; const m = e as MessageEvent; this.lastMsg = Date.now(); f(m.data); if (m.lastEventId) this.at = m.lastEventId; });
    on('s', (x) => { this.snapshot(JSON.parse(x)); }); on('d', (x) => this.delta(JSON.parse(x), false)); on('t', (x) => { this.wait = 1000; this.clock(+x); this.state(true); });
    es.onerror = () => { this.state(false); es.close(); if (this.es !== es) return; this.es = null; setTimeout(() => this.start(), this.wait * (0.8 + Math.random() * 0.4)); this.wait = Math.min(30000, this.wait * 1.8); };
  }
  private dog: any = 0;
  private state(c: boolean) { if (c !== this.connected) { this.connected = c; this.onState.forEach((f) => f()); } }
  private heard = 0; private sure = false;
  /** The server's time. A snapshot's is as old as its download, so it only serves until the stream says. */
  private clock(t: number, sure = true) { if (this.sure && !sure) return; this.heard = t; const s = t - Date.now(); this.skew = this.sure ? this.skew * 0.9 + s * 0.1 : s; this.sure = sure; }
  private snapshot(d: Delta) {
    const keep = new Set((d.up ?? []).map((e) => e.id)); for (const id of [...this.entities.keys()]) if (!keep.has(id)) { this.entities.delete(id); this.onDrop.forEach((f) => f(id)); }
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
