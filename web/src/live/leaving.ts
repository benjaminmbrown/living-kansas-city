/**
 * Made-up cars that come out of a car park: at the mouth of the drive they stop and look, a place is kept for them in the lane as soon as there is a gap, and from there on they are part of the street
 * traffic (live/trips.ts), which goes on to somewhere. Where there is no such traffic, as in Normal mode, they drive on along the way they know (live/parking.ts).
 */
import type { Seen } from './movers.ts';
import { speed, type Trip, where } from './parking.ts';
import type { Car } from './trips.ts';

export type As = NonNullable<Car['as']>;
/** The traffic that a car joins on the street, see live/cars.ts. */
export interface Traffic { movers: Seen; room(x: number, z: number, head: number, kind: string, seed: number, calm: number): Car | null | undefined; enter(q: Car, x: number, y: number, z: number, head: number, v: number, as: As): void }
/** How far one has got: seconds they had to wait, how long they had driven when last looked at, the place kept for them on the street, and whether they are part of the traffic by now or go on without it. */
interface Way { held: number; last: number; place: Car | null; done: '' | 'joined' | 'alone' }
/** seconds one waits for a gap at most, seconds after which a smaller one will do, and seconds that the next car behind has to be away, at first and then */
export const PATIENT = 90; const SOON = 12, CALM = 5, BRISK = 1.7, /** metres between the middles of two that leave: from here on the one behind is slower, and stands */ LOOK = 11, NEAR = 5.5;

export class Leaving {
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
