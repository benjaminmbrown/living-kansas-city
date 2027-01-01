/**
 * What moves on the map and is made up: every layer that draws such things notes in each picture where they are, so that any of them can be clicked and followed. What is live (planes, buses,
 * vessels) has its own way in fleet.ts, and so have the race cars and the freight trains.
 */
import * as THREE from 'three';

/** The words for what is drawn, by its model. What is not here is not for clicking. */
export const WORDS: Record<string, string> = {
  sedan: 'Car', hatch: 'Car', suv: 'SUV', pickup: 'Pickup truck', minivan: 'Minivan', van: 'Van', motorcycle: 'Motorcycle', boxtruck: 'Box truck', utility: 'Utility truck', dump: 'Dump truck', garbage: 'Garbage truck', rubbish: 'Garbage truck', rig: 'Tractor-trailer', plowing: 'Snowplow',
  kayak: 'Kayak', jonboat: 'Fishing boat', pontoon: 'Pontoon boat', sloop: 'Sailboat', runabout: 'Motorboat', tow: 'Towboat and barges',
  dozer: 'Bulldozer', loader: 'Wheel loader', hauler: 'Dump truck', grader: 'Road grader', compactor: 'Landfill compactor', digger: 'Excavator', mixer: 'Concrete mixer', crane: 'Crane', worker: 'Worker', mower: 'Mower',
  bagtug: 'Baggage tug', bagcart: 'Baggage cart', belt: 'Belt loader', pushback: 'Pushback tug', fueler: 'Fuel truck', gaparked: 'Small plane', bizparked: 'Business jet', regionalparked: 'Regional jet', narrowparked: 'Airliner', wideparked: 'Airliner',
  coaster: 'Roller coaster train', cabin: 'Ferris wheel cabin', drop: 'Ride', railway: 'Park train', chair: 'Sky ride chair', pedal: 'Pedal boat', wagon: 'Horse-drawn wagon',
};
/** One end of a made-up trip: a point, and what is there if that is known. It is told as a part of town or a kind of place, never as an address. */
export interface End { x: number; z: number; /** a parking lot */ lot?: boolean; /** what is behind a door, see DOORS in people.ts */ door?: number }
export interface Trip { from: End; to: End; /** on foot or by bicycle along one path, so that its ends are near */ walk?: boolean }
export class Seen {
  /** where one of them comes from and goes to, for those who are on their way */ trip: ((key: number) => Trip | null) | null = null;
  n = 0; /** which picture this is */ turn = 0; key: number[] = []; x: number[] = []; y: number[] = []; z: number[] = []; size: number[] = []; what: string[] = []; /** which way it goes */ ux: number[] = []; uz: number[] = []; tag: number[] = [];
  /** those now drawn by another list, and their number there */ passed = new Map<number, [Seen, number]>(); /** told when somebody follows one */ followed: ((i: number) => void) | null = null;
  /** `layer` is the layer it is drawn with. */
  constructor(public layer: string) { MOVERS.push(this); }
  clear() { this.n = 0; this.turn++; }
  /** `key` is its own number, the same in every picture; `y` its height at half its own, `size` metres from end to end. Without words it can be followed, but has no card. */
  add(key: number, x: number, y: number, z: number, size: number, what: string, ux = 0, uz = 0, tag = -1) { const i = this.n++; this.key[i] = key; this.x[i] = x; this.y[i] = y; this.z[i] = z; this.size[i] = size; this.what[i] = what; this.ux[i] = ux; this.uz[i] = uz; this.tag[i] = tag; }
}
export const MOVERS: Seen[] = [];
export interface Hit { list: Seen; i: number; /** metres along the view, and where on the screen, from 0 to 1 from the lower left */ away: number; u: number; v: number }

const V = new THREE.Vector3();
/** What is drawn at a point of the screen. A thing takes clicks as wide as it looks, and a few pixels more, so that a crowd does not take those meant for what is behind it. */
export function pickMover(px: number, py: number, w: number, h: number, cam: THREE.PerspectiveCamera, spare = 4, lists = MOVERS): Hit | null {
  let best: Hit | null = null, least = 1; const tall = h / 2 / Math.tan((cam.fov * Math.PI) / 360);
  for (const l of lists) for (let i = 0; i < l.n; i++) {
    V.set(l.x[i], l.y[i], l.z[i]).project(cam); if (V.z >= 1 || V.z <= -1) continue; const u = (V.x + 1) / 2, v = (V.y + 1) / 2, dx = ((V.x + 1) / 2) * w - px, dy = ((1 - V.y) / 2) * h - py; if (Math.abs(dx) > 70 || Math.abs(dy) > 70) continue;
    const away = -V.set(l.x[i], l.y[i], l.z[i]).applyMatrix4(cam.matrixWorldInverse).z, r = Math.min(60, (l.size[i] / 2 / away) * tall) + spare, d = Math.hypot(dx, dy) / r; if (d < least) { least = d; best = { list: l, i, away, u, v }; }
  }
  return best;
}

/** One of them, as long as it is drawn. */
export class Chase {
  what: string; private at: THREE.Vector3; private key: number; private i: number; private turn: number; private gone = 0;
  constructor(public list: Seen, i: number, private now: () => number = () => performance.now()) { this.what = list.what[i]; this.key = list.key[i]; this.i = i; this.turn = list.turn; this.at = new THREE.Vector3(list.x[i], list.y[i], list.z[i]); }
  private take(i: number) { const l = this.list; this.i = i; this.key = l.key[i]; this.what = l.what[i]; this.at.set(l.x[i], l.y[i], l.z[i]); this.gone = 0; }
  /** Its trip, if it is on one. */ trip(): Trip | null { return this.list.trip?.(this.key) ?? null; }
  /** Where it is now. For a second after it was last seen that is where it was, and then null. */
  pos = (): THREE.Vector3 | null => {
    const l = this.list; if (l.turn === this.turn) return this.gone && this.now() - this.gone > 1000 ? null : this.at; this.turn = l.turn;
    if (this.i < l.n && l.key[this.i] === this.key && Math.hypot(l.x[this.i] - this.at.x, l.z[this.i] - this.at.z) < 3) { this.take(this.i); return this.at; }
    let b = -1, bd = Infinity; for (let i = 0; i < l.n; i++) if (l.key[i] === this.key) { const d = Math.hypot(l.x[i] - this.at.x, l.z[i] - this.at.z); if (d < bd) { bd = d; b = i; } }
    if (b >= 0) { this.take(b); return this.at; } const to = l.passed.get(this.key); if (to && to[0] !== l) { [this.list, this.key] = to; this.turn = -1; this.i = 0; return this.pos(); } this.gone ||= this.now(); return this.now() - this.gone > 1000 ? null : this.at;
  };
}
