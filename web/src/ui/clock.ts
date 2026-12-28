import type { Try } from '../live/falling.ts';
import { fieldDay, sunMoon, type SeasonName } from '../engine/sky.ts';
import type { Entity, Observation } from '../../../shared/model.ts';
import type { Live } from '../live/store.ts';
import type { Fleet } from '../live/fleet.ts';
import type { World } from '../live/world.ts';
import { daysToPhase } from '../../../shared/astro.ts';
import { dayKey, hourIn } from './dom.ts';

type Frame = { t: number; rows: [string, string, number, number, number, number, number, string, string][] };
const DAY = 864e5; export const yearDay = (t: number) => { const [y, m, d] = dayKey(t).split('-').map(Number); return Math.min(365, (Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / DAY + 1); };
/** The same hour on another day of the year, on the clocks of that day, which may be set to summer time. */
export function onDay(t: number, day: number, hour = hourIn(t)): number { const u = t + (day - yearDay(t)) * DAY; return u + ((((hour - hourIn(u) + 36) % 24) + 24) % 24 - 12) * 3600e3; }
/** The sun's way over a day: when it rises and sets, to a few minutes, and how high it gets, in degrees. */
export function sunDay(t: number): { rise: number | null; set: number | null; high: number } { const from = t - hourIn(t) * 3600e3; let rise = null, set = null, high = -90, was = NaN; for (let m = 0; m <= 1440; m += 4) { const u = from + m * 6e4, a = sunMoon(u).sun.alt; high = Math.max(high, a); if (was < -0.83 && a >= -0.83) rise = u; if (was >= -0.83 && a < -0.83) set = u; was = a; } return { rise, set, high }; }
/** One notion of "now": live, a lighting preview, or playback of recorded frames. */
export class Clock {
  onChange: (() => void)[] = []; isLive = true; paused = false; speed = 10; private pt = 0; private frames: Frame[] = []; private loading = false; private loadedTo = 0; private idx = 0; range = { from: 0, to: 0, frames: 0 }; lightOffset: number | null = null; /** weather and season are chosen apart, so that it can rain on a summer's day */ preview: Try | null = null; season: SeasonName | null = null; /** a day of the year to look at, 1 to 365: its sun, leaves and fields */ day: number | null = null; pastEnv = new Map<string, any>(); pastObs: Observation[] = []; private ctxT = 0; private fired = 0;
  constructor(private live: Live, private fleet: Fleet, private world: World) { void this.refreshRange(); }
  fire() { this.onChange.forEach((f) => f()); }
  now() { return this.isLive ? this.live.now() : this.pt; }
  env<T = any>(k: string): T | undefined { return this.isLive ? this.live.get(k) : (this.pastEnv.get(k) ?? undefined); }
  weather(): any { return this.env('weather'); }
  /** The hour and the day the light is of. A season chosen brings the sun of its own time of year. */
  lightTime() { const n = this.now(), day = this.day ?? (this.season ? fieldDay(n, this.season) : null); return day != null ? onDay(n, day, this.lightHour()) : this.lightOffset == null ? n : n + (this.lightOffset - hourIn(n)) * 3600e3; }
  setDay(day: number | null) { this.day = day; if (day != null) this.season = null; this.fire(); }
  setSeason(s: SeasonName | null) { this.season = s; this.day = null; this.fire(); }
  lightHour() { return this.lightOffset ?? hourIn(this.now()); }
  /** the Moon of another night, in whole days from this one, to look at a phase */ moonDays: number | null = null; moonPhase: number | null = null;
  setMoon(phase: number | null) { this.moonPhase = phase; this.moonDays = phase == null ? null : daysToPhase(this.lightTime(), phase); this.fire(); }
  moonTime() { return this.lightTime() + (this.moonDays ?? 0) * 864e5; }
  setLight(h: number | null) { this.lightOffset = h; this.fire(); }
  async refreshRange() { try { this.range = await (await fetch('/api/history/range')).json(); } catch { /* keep the last */ } }
  async seek(t: number) { if (this.isLive) { this.isLive = false; this.world.playback = true; await this.refreshRange(); } this.pt = Math.min(Math.max(t, this.range.from), this.range.to - 30e3); this.frames = []; this.idx = 0; this.loadedTo = this.pt - 40e3; this.ctxT = 0; this.fleet.clear(); this.fleet.playback = this.speed; await this.more(); if (this.loadedTo < this.pt + 60e3) await this.more(); this.fire(); }
  goLive() { this.isLive = true; this.paused = false; this.world.playback = false; this.fleet.playback = 1; this.frames = []; this.fleet.clear(); for (const e of this.live.entities.values()) this.fleet.set(e); this.world.invalidate(); this.fire(); }
  private async more() { if (this.loading || this.loadedTo >= this.range.to) return; this.loading = true; const b = Math.floor(this.loadedTo / 300e3), end = (b + 1) * 300e3; try { const r = await fetch(`/api/history/block?b=${b}`); if (!r.ok) throw new Error(String(r.status)); const f: Frame[] = await r.json(); if (!this.isLive) { const last = this.frames.at(-1)?.t ?? this.pt - 40e3; this.frames.push(...f.filter((x) => x.t > last)); this.loadedTo = end; } } catch { await new Promise((r) => setTimeout(r, 1500)); } this.loading = false; }
  tick(dt: number) {
    if (this.isLive) return; if (!this.paused) this.pt += dt * 1000 * this.speed; this.fleet.playback = this.speed; if (this.pt > this.range.to - 20e3) { this.goLive(); return; } if (this.loadedTo - this.pt < Math.max(120e3, this.speed * 20e3)) void this.more();
    while (this.idx < this.frames.length && this.frames[this.idx].t <= this.pt + 1000 * this.speed * 0.2) { const f = this.frames[this.idx], nx = this.frames[this.idx + 1], g = nx ? nx : f, dur = Math.max(120, (nx ? nx.t - f.t : 15000) / this.speed); const seen = new Set<string>(); for (const [id, kind, lat, lon, alt, hd, sp, label, color] of g.rows) { seen.add(id); const liveE = this.live.entities.get(id); this.fleet.set({ id, kind: kind as any, source: id.split(':')[0], label, lat, lon, alt, heading: hd < 0 ? undefined : hd, speed: sp, t: g.t, basis: 'historical', props: { ...(liveE?.props ?? {}), color, route: kind === 'bus' ? /Route (\S+)/.exec(label)?.[1] : (liveE?.props.route ?? this.routeOf(kind, label)), onGround: alt <= 8 && (kind === 'aircraft') && sp < 60 ? true : undefined, vr: 0 } } as Entity, dur); } for (const id of [...this.fleet.tracks.keys()]) if (!seen.has(id)) this.fleet.drop(id); this.idx++; }
    if (this.idx > 200) { this.frames.splice(0, this.idx - 2); this.idx = 2; } if (Math.abs(this.pt - this.ctxT) > 5 * 60e3) { this.ctxT = this.pt; void this.context(this.pt); } const n = performance.now(); if (n - this.fired > 250) { this.fired = n; this.fire(); }
  }
  private routeOf(kind: string, label: string) { return kind === 'lightrail' ? (/^[BCDE]$/.test(label) ? 'Green-' + label : 'Mattapan') : label.replace(/ Line$/, ''); }
  private async context(t: number) { try { const d = await (await fetch('/api/history/context?t=' + Math.round(t))).json(); this.pastEnv = new Map(d.env.map((e: any) => [e.key, e.value])); this.pastObs = d.obs; this.world.invalidate(); } catch { /* optional */ } }
}
