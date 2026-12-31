/**
 * Made-up cars that come out of a car park: at the mouth of the drive they stop and look, a place is kept for them in the lane as soon as there is a gap, and from there on they are part of the street
 * traffic (live/trips.ts), which goes on to somewhere. Where there is no such traffic, as in Normal mode, they drive on along the way they know (live/parking.ts).
 */
import type { Seen } from './movers.ts';
import { speed, type Trip, where } from './parking.ts';
import type { Car } from './trips.ts';

export type As = NonNullable<Car['as']>;
/** The traffic that a car joins on the street, see live/cars.ts. */
export interface Traffic { movers: Seen; room(x: number, z: number, head: number, kind: string, seed: number, calm: number): Car | null | undefined; enter(q: Car, x: number, y: number, z: number, head: number, v: number, as: As): void; turnOff(x: number, z: number, head: number, v: number, kinds: ReadonlySet<string>): Car | null | undefined; there(q: Car): boolean | null; turned(q: Car): { x: number; z: number; head: number; as: As }; clear(q: Car): void; /** can nobody see a car there now? */ hidden(x: number, z: number): boolean }
/** How far one has got: seconds they had to wait, how long they had driven when last looked at, the place kept for them on the street, and whether they are part of the traffic by now or go on without it. */
interface Way { held: number; last: number; place: Car | null; done: '' | 'joined' | 'alone' }
/** seconds one waits for a gap at most, seconds after which a smaller one will do, and seconds that the next car behind has to be away, at first and then */
export const PATIENT = 90; const SOON = 12, CALM = 5, BRISK = 1.7, /** metres between the middles of two that leave: from here on the one behind is slower, and stands */ LOOK = 11, NEAR = 5.5;

/** One who comes: the car of the traffic that is to turn off here, how far it was from its way then, and whether it is on its way in, off the street, or comes without the traffic. */
interface Come { held: number; q: Car | null; x: number; z: number; turn: number; done: '' | 'in' | 'off' | 'alone' | 'none' }
/** seconds one looks for somebody who comes along before a car may set out by itself, but only from where nobody sees it, and after which none comes at all */
const SEEK = 20, LAST = 110;
export class Leaving {
  private comes = new WeakMap<Trip, Come>(); /** how many turned off the street, and how many came without the traffic, and how many not at all */ came = { turned: 0, alone: 0, none: 0 };
  /** The same for one who comes: a car of the traffic slows down, turns off and parks. Infinity as long as there is none. `took` is told what it looks like, and its number there. */
  come(o: Trip, t: number, cx: number, cz: number, kinds: ReadonlySet<string>, took: (as: As, id: number) => void, none: () => void = () => {}): number {
    const f = this.traffic; let w = this.comes.get(o); if (!w) { if (t < 0) return t; this.comes.set(o, (w = { held: 0, q: null, x: 0, z: 0, turn: 0, done: !f || o.turns === undefined || t > 2 ? 'alone' : '' })); } if (w.done === 'none') return Infinity; if (w.done === 'alone' || !f) return t - w.held;
    if (!w.done) {
      const [x, z, h] = where(o, o.turns!); if (w.q) { const on = f.there(w.q); if (on === null) w.q = null; else if (on) { const c = f.turned(w.q); w.x = c.x - cx - x; w.z = c.z - cz - z; w.turn = Math.atan2(Math.sin(c.head - h), Math.cos(c.head - h)); w.held = t - o.turns!; w.done = 'in'; this.came.turned++; took(c.as, w.q.id); return o.turns!; } }
      if (!w.q) { const q = f.turnOff(cx + x, cz + z, h, speed(o, o.turns!), kinds); const [sx, sz] = where(o, 0); if (!q && t > LAST) { w.done = 'none'; this.came.none++; none(); return Infinity; } if (q === undefined || (!q && t > SEEK && f.hidden(cx + sx, cz + sz))) { w.done = 'alone'; w.held = t; this.came.alone++; return 0; } w.q = q; } return Infinity;
    }
    t -= w.held; if (w.done === 'in' && t > o.off!) { w.done = 'off'; f.clear(w.q!); } return t;
  }
  /** What is left at `t` of the distance between where it turned off and its own way: x, z and the turn. */
  rest(o: Trip, t: number): [number, number, number] { const w = this.comes.get(o); if (!w || o.turns === undefined || (w.done !== 'in' && w.done !== 'off')) return [0, 0, 0]; const e = Math.min(1, Math.max(0, (t - o.turns) / 1.5)), k = 1 - e * e * (3 - 2 * e); return [w.x * k, w.z * k, w.turn * k]; }

  traffic: Traffic | null = null; private ways = new WeakMap<Trip, Way>(); /** where they were in the last picture, and in this one so far */ private were: [Trip, number, number, number][] = []; private are: [Trip, number, number, number][] = [];
  /** how many joined the traffic, how many of them had to wait first, and how many found no lane to join */ tally = { joined: 0, waited: 0, alone: 0 };
  constructor(private height: (x: number, z: number) => number) {}
  /** Before every picture. */
  begin() { [this.were, this.are] = [this.are, this.were]; this.are.length = 0; }
  /** How long they have been driving, without the time they waited, if they started `t` seconds ago. Infinity once they are part of the traffic. */
  step(o: Trip, t: number, cx: number, cz: number, as: As, joined?: (id: number) => void): number {
    const f = this.traffic; let w = this.ways.get(o); if (!w) { if (t < 0) return t; /* one who was past the place before anybody looked just drives on */ this.ways.set(o, (w = { held: 0, last: t, place: null, done: o.halt === undefined || t > o.halt ? 'alone' : '' })); }
    if (w.done === 'joined') return Infinity; const way = w; t -= w.held; if (w.done || !f) return t; const at = (s: number) => { const q = where(o, s); return [cx + q[0], cz + q[1], q[2]] as const; }, hold = (to: number) => { way.held += t - to; t = to; };
    /* behind another one that leaves it goes no faster than there is room for, and stands 5.5 metres from its middle at the latest */
    if (!w.place && t > w.last && this.were.length > 1) { const [x, z, h] = at(t), sn = Math.sin(h), n = Math.cos(h); let a = LOOK; if (o.legs.length < 2 || t > o.legs[0].T) for (const [q, X, Z, H] of this.were) if (q !== o && Math.cos(H - h) > -0.2) { const d = (X - x) * sn - (Z - z) * n, e = Math.hypot(X - x, Z - z); if (d > 0.5 && e < a && (e < NEAR + 0.5 || Math.abs((X - x) * n + (Z - z) * sn) < 1.8)) a = e; } /* one who turns off ahead counts too, one who comes the other way does not */ if (a < LOOK) hold(w.last + (t - w.last) * Math.max(0, (a - NEAR) / (LOOK - NEAR))); }
    if (!w.place && t >= o.halt!) {
      const [x, z, h] = at(o.joins!), q = f.room(x, z, h, as.kind, as.own, w.held > SOON ? BRISK : CALM); if (q === undefined) { w.done = 'alone'; this.tally.alone++; } else if (q) { w.place = q; if (w.held > 0.3) this.tally.waited++; } else if (w.held > PATIENT - 25) { w.done = 'alone'; this.tally.alone++; } else hold(o.halt!);
    }
    if (w.place && t >= o.joins!) {
      if (w.place.dead) { w.done = 'alone'; this.tally.alone++; } else { const [x, z, h] = at(t), s = Math.sin(h) * 1.4, n = Math.cos(h) * 1.4; f.enter(w.place, x, (this.height(x + s, z - n) + this.height(x - s, z + n)) / 2 + 0.04, z, h, speed(o, t), as); joined?.(w.place.id); w.done = 'joined'; this.tally.joined++; } /* drawn here once more: the traffic of this picture may have been drawn before */
    }
    w.last = t; if (w.done !== 'joined') { const [x, z, h] = at(t); this.are.push([o, x, z, h]); } return t;
  }
}
