import { describe, expect, it } from 'vitest';
import { StreetNet } from '../web/src/live/streetnet.ts';
import { Trips } from '../web/src/live/trips.ts';
import { type Names, tripRows } from '../web/src/ui/trip.ts';
import { make, type Way } from './helpers/streets.ts';

const names: Names = { area: (x) => (x > 3000 && x < 9000 ? { n: 'Easton', x: 6000, z: 0, a: 2e7 } : x > 20000 ? { n: 'Big City', x: 30000, z: 0, a: 8e8 } : null), poi: [{ n: 'Oldtown', k: 'Neighbourhood', x: 0, z: 0 }, { n: 'Green Park', k: 'Park', x: 100, z: 0 }, { n: 'Farville', k: 'Town', x: 0, z: -20000 }, { n: 'Some Hotel', k: 'Hotel', x: 6000, z: 0 }], streets: [['Elm Street', 800, 0]] };
const say = (t: Parameters<typeof tripRows>[0]) => tripRows(t, names).map((r) => r[1]);

describe('the words for a trip', () => {
  it('name a part of town, never what stands at the point', () => { expect(tripRows({ from: { x: 100, z: 0 }, to: { x: 6000, z: 0 } }, names)).toEqual([['Coming from', 'Oldtown'], ['Going to', 'Easton']]); });
  it('say so when it is only near, or beyond the map', () => { expect(say({ from: { x: 0, z: 2000 }, to: { x: 0, z: -19000 } })).toEqual(['Near Oldtown', 'Near Farville']); expect(say({ from: { x: -50000, z: 0 }, to: { x: 0, z: 50000 } })).toEqual(['Out of town, to the west', 'Out of town, to the south']); });
  it('tell the side of a large city', () => { expect(say({ from: { x: 30000, z: -9000 }, to: { x: 38000, z: 100, lot: true } })).toEqual(['The north side of Big City', 'A parking lot on the east side of Big City']); });
  it('never give the same place for both', () => { expect(say({ from: { x: 0, z: 0 }, to: { x: 50, z: 0 } })).toEqual(['Oldtown', 'Another place in Oldtown']); });
  it('tell of doors and lots by what they are', () => { expect(say({ from: { x: 0, z: 0, lot: true }, to: { x: 20, z: 0, door: 1 } })).toEqual(['The parking lot', 'A school']); expect(say({ from: { x: 0, z: 2000, lot: true }, to: { x: 6000, z: 0 } })).toEqual(['A parking lot near Oldtown', 'Easton']); });
  it('tell walkers of a park or a street, and of the two ends where there is neither or one for both', () => { expect(say({ walk: true, from: { x: 110, z: 0 }, to: { x: 790, z: 10 } })).toEqual(['Green Park', 'Near Elm Street']); expect(say({ walk: true, from: { x: 2000, z: 0 }, to: { x: 2000, z: 90 } })).toEqual(['The north end of this path', 'The south end of this path']); expect(say({ walk: true, from: { x: 780, z: 0 }, to: { x: 820, z: 0 } })).toEqual(['The west end of this path', 'The east end of this path']); });
});

describe('the trip of a car', () => {
  const rnd = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  /** Streets every 100 m over squares of a kilometre, as many of them as are near. */
  function city() { const net = new StreetNet(), trips = new Trips(net, { lines: () => [], pace: [12, 14, 24], lean: 0, long: () => 4.8, seen: () => true }, rnd(7)), have = new Set<string>(); const at = (x: number, z: number) => { for (let i = Math.round(x / 1000) - 1; i <= Math.round(x / 1000) + 1; i++) for (let j = Math.round(z / 1000) - 1; j <= Math.round(z / 1000) + 1; j++) { const k = `${i},${j}`; if (have.has(k)) continue; have.add(k); const w: Way[] = []; for (let a = -400; a <= 400; a += 200) w.push([31, 4, -500, a, 500, a], [31, 4, a, -500, a, 500]); net.add(k, i * 1000, j * 1000, [make(w)]); } }; at(0, 0); return { net, trips, at }; }
  it('stays as it was said, however far one follows, ends there, and goes on from there', () => {
    const c = city(); for (let k = 0; k < 30; k++) c.trips.run(100, 0, 0, 400, 1e9); const run = [...c.net.squares.values()].flatMap((s) => s.runs).find((r) => Math.hypot(r.from.x, r.from.z) < 250 && r.len > 90)!, q = c.trips.put(run, 40, null, 0.4, 100)!, first = c.trips.trip(q.id)!, to = { x: first.to.x, z: first.to.z }, from = { ...first.from };
    expect((from.x - q.x) * (to.x - q.x) + (from.z - q.z) * (to.z - q.z)).toBeLessThan(0); // from behind, and on
    let least = Infinity, now = 100, next = null as ReturnType<typeof c.trips.trip>; for (; now < 3000; now += 0.1) { c.at(q.x, q.z); c.trips.run(now, q.x, q.z, 400, 1e9); const t = c.trips.trip(q.id)!; expect(t).not.toBeNull(); if (t.to.x !== to.x || t.to.z !== to.z) { next = t; break; } expect(t.from).toEqual(from); least = Math.min(least, Math.hypot(q.x - to.x, q.z - to.z)); }
    expect(next).not.toBeNull(); expect(least).toBeLessThan(500); expect(next!.from).toEqual(to); expect(now).toBeGreaterThan(400);
  }, 30000);
  it('is not told for a place kept in the lane, and begins at the lot for who comes out of one', () => { const c = city(); for (let k = 0; k < 30; k++) c.trips.run(100, 0, 0, 400, 1e9); const run = [...c.net.squares.values()].flatMap((s) => s.runs).find((r) => Math.hypot(r.from.x, r.from.z) < 250 && r.len > 90)!, q = c.trips.put(run, 50, null, 0.4, 100)!; q.kept = 125; expect(c.trips.trip(q.id)).toBeNull(); c.trips.go(q, 30, 0, 40, 0, 2, 100); expect(c.trips.trip(q.id)!.from).toEqual({ x: 30, z: 40, lot: true }); });
});
