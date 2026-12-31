import { describe, expect, it } from 'vitest';
import type { Line } from '../web/src/engine/joins.ts';
import { waysOut } from '../web/src/engine/drives.ts';
import { Leaving, type Traffic } from '../web/src/live/leaving.ts';
import { Chase, Seen } from '../web/src/live/movers.ts';
import { trip, where } from '../web/src/live/parking.ts';
import { StreetNet } from '../web/src/live/streetnet.ts';
import { type Car, Trips } from '../web/src/live/trips.ts';
import { make } from './helpers/streets.ts';

/** A car park south of a street from west to east, and that street with a car every `every` seconds from the west, which is the side somebody who turns right gets in the way of. */
const line = (mat: number, at: [number, number][]): Line => { const s = [0]; at.forEach(([x, z], k) => { if (k) s.push(s[k - 1] + Math.hypot(x - at[k - 1][0], z - at[k - 1][1])); }); return { from: 0, to: 0, x: at.map((q) => q[0]), y: at.map(() => 0), z: at.map((q) => q[1]), s, half: mat === 29 ? 3 : 4, walk: 0, mat, link: false, one: false, lamps: 0 }; };
const ways = waysOut([line(30, [[-300, 0], [300, 0]]), line(29, [[0, 0], [0, 60]]), line(29, [[0, 40], [80, 40]])]);
const AS = { kind: 'suv', paint: '#123456', own: 0.3 };
function scene(every: number, opts: { cars?: number; traffic?: boolean; from?: number } = {}) {
  const net = new StreetNet(); net.add(1, 0, 0, [make([[30, 2, -300, 0, 300, 0]])]); const trips = new Trips(net, { lines: () => [], pace: [9, 12, 24], lean: 0, long: () => 5, seen: () => true }), run = net.squares.get(1)!.runs.find((r) => r.dir > 0)!, movers = new Seen('traffic'), l = new Leaving(() => 0); let now = 0;
  const traffic: Traffic = { movers, room: (x, z, head, _k, seed, calm) => trips.keep(x, z, Math.sin(head), -Math.cos(head), 4.8, seed, now, calm), enter: (q, x, y, z, head, v, as) => { q.as = as; trips.go(q, x, y, z, head, v, now); }, turnOff: () => null, there: () => null, turned: () => { throw new Error(); }, clear: () => {}, hidden: () => true }; if (opts.traffic !== false) l.traffic = traffic;
  const out = Array.from({ length: opts.cars ?? 1 }, (_, k) => ({ o: trip(ways, 30 + k * 9, 46, Math.PI, false, false)!, at: 40 + k * 6, path: [] as { t: number; x: number; z: number; head: number }[], place: null as Car | null, joined: -1 })); let bump = Infinity, hard = 0; const v0 = new Map<Car, number>();
  for (let k = 0; k < 170 * 20; k++) {
    now = k / 20; if (opts.traffic !== false && out.every((c) => c.joined >= 0 && now > c.joined + 14)) break; /* before anybody comes back from the end of the street */ if (every && k % Math.round(every * 20) === 0) trips.put(run, 5, null, (k * 0.0137) % 1, now); trips.run(now, 0, 0, 480, 1e9); l.begin();
    for (const c of out) {
      if (now < c.at) continue; if (c.joined >= 0 && c.place && !c.place.dead) { const [x, , z, ux, uz] = trips.place(c.place, c.place.long / 2, now), f = c.place.off, e = f ? Math.min(1, (now - f.t) / 2.5) : 1, o = 1 - e * e * (3 - 2 * e); c.path.push({ t: now, x: x + (f ? f.x * o : 0), z: z + (f ? f.z * o : 0), head: Math.atan2(ux, -uz) + (f ? f.turn * o : 0) }); continue; }
      const t = l.step(c.o, now - c.at, 0, 0, AS, (id) => { c.joined = now; c.place = trips.cars.find((q) => q.id === id)!; }); if (t < c.o.T) { const p = where(c.o, t); c.path.push({ t: now, x: p[0], z: p[1], head: p[2] }); }
    }
    const all = trips.cars.filter((q) => q.kept === undefined && !q.dead); if (k % 10 === 0) for (const q of all) { const w = v0.get(q); if (w != null && now > 20 && Math.abs(q.x) < 150 && !out.some((c) => c.place === q)) hard = Math.max(hard, (w - q.v) * 2); v0.set(q, q.v); } /* metres a second each second, over half a second */
    for (const c of out) { const p = c.path[c.path.length - 1]; if (p?.t !== now) continue; for (const q of all) if (q !== c.place) { const w = trips.place(q, 2.5, now); if (Math.abs(w[2] - p.z) < 1.8 && Math.abs(p.z) < 3) bump = Math.min(bump, Math.abs(w[0] - p.x)); } for (const d of out) if (d !== c) { const q = d.path[d.path.length - 1]; if (q?.t === now && Math.cos(q.head - p.head) > -0.5) /* not past one another on the two sides of the street */ bump = Math.min(bump, Math.hypot(q.x - p.x, q.z - p.z)); } }
  }
  return { out, l, trips, bump, hard };
}
const smooth = (p: { t: number; x: number; z: number; head: number }[]) => { let step = 0, turn = 0, jerk = 0, was = -1, gap = 0; for (let k = 1; k < p.length; k++) { const d = Math.hypot(p[k].x - p[k - 1].x, p[k].z - p[k - 1].z), a = p[k].head - p[k - 1].head; gap = Math.max(gap, p[k].t - p[k - 1].t); step = Math.max(step, d); turn = Math.max(turn, Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))); if (was >= 0) jerk = Math.max(jerk, Math.abs(d - was)); was = d; } return { step, turn, jerk, gap }; };

describe('a car that leaves a car park', () => {
  it('goes on as the same car in the traffic, without a jump, a turn on the spot or a gap', () => { const { out: [c], l } = scene(0); expect(l.tally).toEqual({ joined: 1, waited: 0, alone: 0 }); expect(c.place!.as).toEqual(AS); const s = smooth(c.path); expect(s.gap).toBeLessThan(0.06); expect(s.step).toBeLessThan(0.65); expect(s.turn).toBeLessThan(0.12); expect(s.jerk).toBeLessThan(0.12); expect(c.place!.dead).toBeFalsy(); expect(c.path[c.path.length - 1].x).toBeGreaterThan(90); });
  it('waits at the street until there is a gap, and nobody runs into it or has to brake hard', () => { let waited = 0; for (const every of [3.5, 3.9, 4.3, 5, 6.5]) { const { out: [c], l, bump, hard } = scene(every); expect(l.tally.joined, `${every}`).toBe(1); waited += l.tally.waited; expect(bump, `${every}`).toBeGreaterThan(5); expect(hard).toBeLessThan(5); expect(smooth(c.path).step).toBeLessThan(0.65); } expect(waited).toBeGreaterThan(0); });
  it('waits behind another one that waits', () => { const { out, l, bump } = scene(3.9, { cars: 3 }); expect(l.tally.joined).toBe(3); expect(bump).toBeGreaterThan(4.9); for (const c of out) expect(c.joined).toBeGreaterThan(0); });
  it('drives on along its own way where there is no traffic to join', () => { const { out: [c], l } = scene(0, { traffic: false }); expect(l.tally.joined).toBe(0); expect(smooth(c.path).gap).toBeLessThan(0.06); expect(c.path[c.path.length - 1].x).toBeGreaterThan(100); });
  it('does not pull out up to a queue that stands right ahead', () => { const net = new StreetNet(); net.add(1, 0, 0, [make([[30, 2, -300, 0, 300, 0]])]); const trips = new Trips(net, { lines: () => [], pace: [9, 12, 24], lean: 0, long: () => 5, seen: () => true }), run = net.squares.get(1)!.runs.find((r) => r.dir > 0)!, c = trips.put(run, 320, null, 0.5, 0)!, ask = () => trips.keep(10, 2, 1, 0, 4.8, 0.5, 0); c.v = 0; const tail = trips.place(c, c.long, 0)[0]; expect(tail - 12.4).toBeGreaterThan(2); expect(tail - 12.4).toBeLessThan(9); expect(ask()).toBeNull(); c.v = 8; expect(ask()).toBeTruthy(); });
  it('leaves no place behind that nobody comes to', () => { const net = new StreetNet(); net.add(1, 0, 0, [make([[30, 2, -300, 0, 300, 0]])]); const trips = new Trips(net, { lines: () => [], pace: [9, 12, 24], lean: 0, long: () => 5, seen: () => true }), q = trips.keep(10, 2, 1, 0, 4.8, 0.5, 0)!; expect(q).toBeTruthy(); for (let t = 0; t < 30; t += 0.05) trips.run(t, 0, 0, 480, 1e9); expect(q.dead).toBe(true); expect(trips.cars.length).toBe(0); });
  it('is still the one that is followed', () => { const a = new Seen('parked'), b = new Seen('traffic'), draw = (l: Seen, key: number, x: number) => { l.clear(); if (key >= 0) l.add(key, x, 0, 0, 5, 'Car'); }; draw(a, 7, 1); draw(b, 3, 90); const c = new Chase(a, 0, () => 0); expect(c.pos()!.x).toBe(1); a.passed.set(7, [b, 3]); draw(a, -1, 0); draw(b, 3, 1.5); expect(c.pos()!.x).toBe(1.5); draw(b, 3, 2); expect(c.pos()!.x).toBe(2); });
});

describe('a car that turns off the street into a car park', () => {
  /** A car every `every` seconds from the west; one of them is to take the stall, from the 40th second on. */
  function arrive(every: number, fits = true, hidden = false) {
    const net = new StreetNet(); net.add(1, 0, 0, [make([[30, 2, -300, 0, 300, 0]])]); const trips = new Trips(net, { lines: () => [], pace: [9, 12, 24], lean: 0, long: () => 4.8, seen: () => true }), runs = net.squares.get(1)!.runs, l = new Leaving(() => 0), o = trip(ways, 50, 46, Math.PI, true, true)!; let now = 0, taken: Car | null = null, clear = false;
    l.traffic = { movers: new Seen('traffic'), room: () => null, enter: () => {}, turnOff: (x, z, head, v) => trips.turnOff(x, z, Math.sin(head), -Math.cos(head), v, now, () => fits), there: (q) => trips.there(q, now), turned: (q) => { const [x, , z, ux, uz] = trips.place(q, q.long / 2, now); trips.turned(q, now); taken = q; return { x, z, head: Math.atan2(ux, -uz), as: AS }; }, clear: (q) => { clear = true; trips.clear(q); }, hidden: () => hidden };
    const path: { t: number; x: number; z: number; head: number }[] = []; let bump = Infinity, hard = 0, parked = -1, chosen: Car | null = null; const v0 = new Map<Car, number>(), before: typeof path = [];
    for (let k = 0; k < 230 * 20 && parked < 0; k++) {
      now = k / 20; if (every && k % Math.round(every * 20) === 0) for (const r of runs) if (Math.abs(Math.abs(r.from.x) - 300) < 1) trips.put(r, 5, null, (k * 0.0137) % 1, now); trips.run(now, 0, 0, 480, 1e9); l.begin(); chosen = trips.cars.find((q) => q.exit) ?? chosen;
      if (chosen && !taken) { const p = trips.place(chosen, chosen.long / 2, now); before.push({ t: now, x: p[0], z: p[2], head: Math.atan2(p[3], -p[4]) }); }
      if (now >= 40) { const t = l.come(o, now - 40, 0, 0, new Set(), () => {}); if (t !== Infinity && t < o.T) { const p = where(o, t), r = l.rest(o, t); path.push({ t: now, x: p[0] + r[0], z: p[1] + r[1], head: p[2] + r[2] }); } if (t !== Infinity && t >= o.T) parked = now; }
      const all = trips.cars.filter((q) => q.kept === undefined && !q.dead), p = path[path.length - 1]; if (p?.t === now && taken) for (const q of all) { const w = trips.place(q, 2.4, now); if (Math.abs(w[2] - p.z) < 1.7 && Math.abs(p.z) < 3) bump = Math.min(bump, Math.abs(w[0] - p.x)); } if (k % 10 === 0) for (const q of all) { const w = v0.get(q); if (w != null && now > 20 && Math.abs(q.x) < 150) hard = Math.max(hard, (w - q.v) * 2); v0.set(q, q.v); }
    }
    return { l, path: [...before.filter((p) => !path.length || p.t < path[0].t), ...path], bump, hard, parked, clear, trips };
  }
  it('slows down, turns in and parks as the same car, without a jump, and nobody runs into it', () => { for (const every of [3.5, 4.3, 6.1, 9]) { const { l, path, bump, hard, parked, clear } = arrive(every); expect(l.came, `${every}`).toEqual({ turned: 1, alone: 0, none: 0 }); expect(clear).toBe(true); expect(parked).toBeGreaterThan(40); const s = smooth(path); expect(s.gap).toBeLessThan(0.06); expect(s.step).toBeLessThan(0.65); expect(s.jerk, `${every}`).toBeLessThan(0.12); expect(s.turn).toBeLessThan(0.12); expect(bump, `${every}`).toBeGreaterThan(5); expect(hard, `${every}`).toBeLessThan(5); expect(path[0].x).toBeLessThan(10); const e = path[path.length - 1]; expect(Math.hypot(e.x - 50, e.z - 46)).toBeLessThan(0.3); } });
  it('sets out by itself only where nobody sees it, if none who fits comes along; else none comes', () => { for (const every of [0, 5]) { const a = arrive(every, false, true); expect(a.l.came).toEqual({ turned: 0, alone: 1, none: 0 }); expect(a.parked).toBeGreaterThan(60); const b = arrive(every, false, false); expect(b.l.came).toEqual({ turned: 0, alone: 0, none: 1 }); expect(b.parked).toBe(-1); expect(b.path.length).toBe(0); } });
});
