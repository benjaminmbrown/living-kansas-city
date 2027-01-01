import type { Engine } from '../engine/engine.ts';
import type { Weather } from '../engine/weather.ts';
import { U } from '../engine/env.ts';
import type { Districts } from '../live/districts.ts';
import type { Fountains } from '../live/fountains.ts';
import type { Golfers } from '../live/golfers.ts';
import type { Parkland } from '../live/parkland.ts';
import type { Raceway } from '../live/raceway.ts';
import type { Rides } from '../live/rides.ts';
import type { Sites } from '../live/sites.ts';
import type { Crossbucks } from '../live/crossbucks.ts';
import type { Trains } from '../live/trains.ts';
import type { World } from '../live/world.ts';
import type { Clock } from '../ui/clock.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import type { Player } from './player.ts';
import { type Air, carries, type Ear, type Kind, side, type Thing, hear } from './scene.ts';

export interface Sources { rides?: Rides; raceway?: Raceway | null; sites?: Sites | null; parkland?: Parkland | null; fountains?: Fountains | null; trains?: Trains | null; crossbucks?: Crossbucks | null; parks?: Districts; golfers?: Golfers | null }
/** seconds between two looks at what is around */ const EVERY = 0.1;
const OUTSIDE = /stadium|district|park|plaza|outdoor|amphi|zoo|garden|lawn/i, EVENTS: Record<string, Kind> = { concert: 'concert', festival: 'festival', sports: 'game' };

/**
 * The sounds of the city: people, weather and streets are recordings from elsewhere (rec.ts), the rest is made up (clips.ts), and none is what is heard there now. Off until someone asks for them, as a browser wants it and most people do too. It only listens to what is drawn: a coaster whose layer is off makes no noise,
 * a venue is heard only while its calendar says that something is on.
 */
export class Sounds {
  on = false; private player: Player | null = null; private was = new Map<string, { x: number; y: number; z: number; t: number }>(); private next = 0; private green = 0; private lean: Promise<void> | null = null;
  /** what was heard last, for a check in the browser */ now: { ear: Ear; things: Thing[]; air: Air } | null = null;
  constructor(private en: Engine, private world: World, private weather: Weather, private clock: Clock, private from: Sources) { document.addEventListener('visibilitychange', () => { if (this.on) this.player?.volume(document.hidden ? 0 : 0.9); }); }
  get state() { return this.player?.state; }
  /** Must come from a click or a key, or the browser stays silent. */
  async set(on: boolean) { this.on = on; if (!on) { this.player?.volume(0); return; } void this.from.parks?.load(); if (!this.player) await (this.lean ??= import('./player.ts').then((m) => { this.player = new m.Player(); })); if (this.on) this.player!.volume(0.9); }
  /** Halfway between the eye and what it looks at: from the eye alone all would be far away, as one looks at a city from high up. */
  private ear(): Ear { const { rig, city } = this.en, p = rig.pose, c = rig.cam.position, k = rig.free ? 1 : 0.5, g = Math.max(0, city.height(p.x, p.z)), x = p.x + (c.x - p.x) * k, z = p.z + (c.z - p.z) * k, y = g + (c.y - g) * k; return { x, y, z, h: Math.max(1.6, y - Math.max(0, city.height(x, z))), az: (p.az * Math.PI) / 180, eye: { x: c.x, z: c.z } }; }
  private things(e: Ear, t: number, day: number): Thing[] {
    const out: Thing[] = [], { rides, raceway, sites, parkland } = this.from, up = (x: number, z: number) => Math.max(0, this.en.city.height(x, z)) + 1.5;
    const moving = (q: Thing) => { const w = this.was.get(q.id), dt = w ? t - w.t : 0; if (w && dt > 0.01 && dt < 1) { const a = (q.x - w.x) / dt, b = (q.y - w.y) / dt, c = (q.z - w.z) / dt, v = Math.hypot(a, b, c); if (v < 130) { const d = Math.hypot(e.x - q.x, e.y - q.y, e.z - q.z) || 1; q.v = v; q.up = b; q.near = (a * (e.x - q.x) + b * (e.y - q.y) + c * (e.z - q.z)) / d; } } this.was.set(q.id, { x: q.x, y: q.y, z: q.z, t }); out.push(q); };
    if (rides?.open) { rides.trains.forEach((q, i) => moving({ id: 'train' + i, kind: 'coaster', own: (i * 0.37) % 1, ...q })); rides.spots.forEach(([x, z], i) => out.push({ id: 'fair' + i, kind: 'fair', x, y: up(x, z), z, own: (i * 0.29) % 1 })); }
    if (raceway?.group.visible) { const [x, z] = raceway.mid; out.push({ id: 'speedway', kind: 'speedway', x, y: up(x, z), z, own: 0.5 }); for (const q of raceway.seen) if (q.m.job === 'racecar') moving({ id: q.m.id, kind: 'racecar', x: q.x, y: q.y, z: q.z, own: (+q.m.id.slice(3) * 0.618) % 1 }); }
    for (const q of sites?.noise ?? []) if (q.men) out.push({ id: q.id, kind: 'site', x: q.x, y: up(q.x, q.z), z: q.z, own: q.own }); else moving({ id: q.id, kind: 'machine', x: q.x, y: up(q.x, q.z), z: q.z, own: q.own });
    const eye = this.en.rig.cam.position, rail = this.from.trains?.sounds(eye.x, eye.z), off = (x: number, y: number, z: number) => Math.hypot(x - eye.x, y - eye.y, z - eye.z); for (const q of rail?.horns ?? []) { const y = up(q.x, q.z) + q.y + 3; out.push({ id: 'horn' + q.id, kind: 'horn', x: q.x, y, z: q.z, own: q.own, near: q.near, eye: off(q.x, y, q.z) }); }
    for (const q of rail?.passing ?? []) { const y = up(q.x, q.z) + q.y; out.push({ id: q.what + q.id, kind: q.what, x: q.x, y, z: q.z, own: q.own, v: q.v, eye: off(q.x, y, q.z) }); }
    for (const q of this.from.golfers?.rolling ?? []) if (q.v > 0.3) out.push({ id: 'buggy' + q.id, kind: 'buggy', x: q.x, y: up(q.x, q.z), z: q.z, own: (q.id * 0.618) % 1, v: q.v });
    if (this.from.crossbucks?.group.visible) for (const q of this.from.crossbucks.ringing) { const y = up(q.x, q.z) + 2; out.push({ id: 'bell' + q.id, kind: 'bell', x: q.x, y, z: q.z, own: q.own, eye: off(q.x, y, q.z) }); }
    for (const q of this.from.fountains?.near(e.x, e.z, 500) ?? []) out.push({ id: 'water' + q.id, kind: 'fountain', x: q.x, y: up(q.x, q.z), z: q.z, own: (q.id * 0.618) % 1 });
    if (parkland && day > 0.5 && this.warm() > 2 && this.weather.rain < 0.1) for (const q of parkland.near(e.x, e.z, 700)) out.push({ id: 'play' + q.id, kind: 'play', x: q.x, y: up(q.x, q.z), z: q.z, own: (q.id * 0.618) % 1 });
    for (const [k, evs] of this.world.activeVenues) { const v = this.world.venues.get(k), kind = evs.map((q) => EVENTS[q.kind]).find(Boolean); if (!v || !kind) continue; const x = toX(v.lon), z = toZ(v.lat); if (Math.abs(x - e.x) < 6000 && Math.abs(z - e.z) < 6000) out.push({ id: 'venue' + k, kind, x, y: up(x, z), z, own: ([...k].reduce((s, c) => s + c.charCodeAt(0), 0) * 0.137) % 1, indoors: !OUTSIDE.test(String(v.props?.kind ?? '')) }); }
    if (this.was.size > 400) this.was.clear(); return out;
  }
  /** Sounds that are likely soon. */
  soon(clips: [string, number, ...unknown[]][]) { if (this.on) for (const [clip, many] of clips) this.player?.ready(clip, many); }
  /** Something that is heard once, just as it is seen: how loud it is close by, and at how many metres a fifth of that is left. */
  once(clip: string, many: number, gain: number, reach: number, x: number, z: number) {
    if (!this.on || !this.player || !this.en.city.heightData) return; const e = this.ear(), y = Math.max(0, this.en.city.height(x, z)) + 1, d = Math.hypot(e.x - x, e.y - y, e.z - z), g = gain * carries(d, reach); if (g > 0.012) this.player.strike(clip, many, g, side(e, x, z, d), 300 + 11000 * Math.exp(-d / 650));
  }
  private warm() { return this.clock.season ? { winter: -2, spring: 15, summer: 28, autumn: 13 }[this.clock.season as string] ?? 15 : this.clock.weather()?.tempC ?? 12; }
  update(now = performance.now() / 1000) {
    if (!this.on || !this.player || now < this.next || !this.en.city.heightData) return; this.next = now + EVERY; const e = this.ear(), p = this.en.rig.pose, day = Math.max(0, Math.min(1, 1 - U.uNight.value));
    this.green += ((this.from.parks?.hit(p.x, p.z) ? 1 : 0) - this.green) * 0.1; const air: Air = { day, wind: this.weather.wind ?? 3, rain: this.weather.rain, snow: this.weather.snow, temp: this.warm(), green: this.green }, things = this.things(e, now, day); this.now = { ear: e, things, air }; this.player.play(hear(e, things, air));
  }
}
