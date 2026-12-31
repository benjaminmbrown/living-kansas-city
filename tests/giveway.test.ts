import { describe, expect, it } from 'vitest';
import { crossable, type Crossing, givesWay, type Line } from '../web/src/live/queues.ts';
import { lampOn, lightOver, SIGNAL, type Sign, walkOn } from '../web/src/live/signs.ts';
import { StreetNet } from '../web/src/live/streetnet.ts';
import { type Car, Trips } from '../web/src/live/trips.ts';
import { make } from './helpers/streets.ts';

/** An avenue with two lanes each way and a car every three seconds in each direction. Somebody wants to go over it at x = 0 from the 70th second on, when there are cars all along, as live/outing.ts does it: they step off when it is clear, or after 14 seconds in any case. */
function avenue(told: boolean, opts: { lines?: Line[]; from?: number } = {}) {
  const net = new StreetNet(); net.add(1, 0, 0, [make(opts.lines ? [[31, 4, -500, 0, 12, 0], [31, 4, 12, 0, 500, 0]] : [[31, 4, -500, 0, 500, 0]])]); /* with a light there is a corner after it, as on the map */ let f: Crossing | null = null, n = 0; const trips = new Trips(net, { lines: (r, d) => (d > 0 && Math.min(...r.x) < -400 ? opts.lines ?? [] : []), pace: [7.5, 10, 24], lean: 0, long: () => 5, seen: () => true, get walker() { return told ? f : null; } });
  const a: [number, number] = [0, 9], b: [number, number] = [0, -9], all = net.squares.get(1)!.runs, runs = [all.find((r) => r.dir > 0 && Math.abs(r.from.x + 500) < 1)!, all.find((r) => r.dir < 0 && Math.abs(r.from.x - 500) < 1)!]; let waited = 0, east = 0, west = 0, off = -1, over = -1, hit = 0, hardest = 0; const was = new Map<Car, number>();
  for (let k = 0; k < 125 * 20; k++) {
    const t = k / 20; if (k % 30 === 0) trips.put(runs[(k / 30) % 2], 14, [2, 6][n++ % 4 > 1 ? 1 : 0], (n * 0.37) % 1, 1000 + t); trips.run(1000 + t, 0, 0, 480, 1e9); for (const c of trips.cars) { const v = was.get(c); if (v != null) hardest = Math.max(hardest, (v - c.v) * 20); was.set(c, c.v); }
    if (t > (opts.from ?? 70) && over < 0) { if (off < 0) { for (const c of trips.cars) if (c.lets) c.vx > 0 ? east++ : west++; waited += 0.05; f = { a, b, on: null, waits: Math.max(0, waited - 2.2) }; if (waited > 2.2 && (waited > 16.2 || crossable(a, b, trips.cars, 1.4, told ? 6 : Infinity))) off = t; } if (off >= 0) { const on = (t - off) * 1.4; f = on > 18 ? null : { a, b, on, waits: 0 }; if (!f) over = t; const z = 9 - on; for (const c of trips.cars) { const x = c.x * Math.sign(c.vx || (c.z > 0 ? 1 : -1)); if (Math.abs(c.z - z) < 1.3 && x > -0.3 && x < 5 && c.v > 0.3) hit++; } } }
  }
  return { waited, east, west, hit, over, cars: trips.cars, still: Math.max(...trips.cars.map((c) => c.still)), gone: trips.cars.filter((c) => Math.abs(c.x) > 60 && c.v > 5).length };
}
describe('cars and somebody on foot', () => {
  it('stop for one who waits at the curb of a busy avenue, who then gets over unharmed', () => { const from = [70, 70.7, 71.4, 72.1, 72.8, 73.5], run = (told: boolean) => from.map((f) => avenue(told, { from: f })), sum = (l: { [k: string]: any }[], k: string) => l.reduce((a, o) => a + o[k], 0), alone = run(false), seen = run(true); expect(sum(alone, 'hit')).toBeGreaterThan(0); /* so busy that there is never a gap */ expect(sum(seen, 'waited')).toBeLessThan(sum(alone, 'waited') * 0.7); expect(seen.every((o) => o.over > 0)).toBe(true); expect(sum(seen, 'hit')).toBe(0); });
  it('drive on when they are over', () => { const { still, gone } = avenue(true); expect(still).toBeLessThan(3); expect(gone).toBeGreaterThan(8); });
  it('stop for whoever is on the street until they are past the lane, but only wait at a curb where there is no light', () => {
    const f = (on: number | null, waits = 5): Crossing => ({ a: [0, 9], b: [0, -9], on, waits });
    expect(givesWay(f(3), 6, 1, true)).toBe(true); /* light or not */ expect(givesWay(f(9), 6, 1, false)).toBe(false); /* past */ expect(givesWay(f(1), 14, 1, false)).toBe(false); /* many seconds away */ expect(givesWay(f(1), 14, 1, false, true)).toBe(true); /* but who stands does not set off in front of them */
    expect(givesWay(f(null), 6, 0, false)).toBe(true); expect(givesWay(f(null), 6, 1, true)).toBe(false); expect(givesWay(f(null), 6, 2, false)).toBe(false); expect(givesWay(f(null, 0), 6, 0, false)).toBe(false); /* still looking both ways */
  });
  it('stay where they stand, even with their nose at the line somebody walks along', () => {
    const net = new StreetNet(); net.add(1, 0, 0, [make([[31, 4, -500, 0, 500, 0]])]); let f: Crossing | null = { a: [0, 9], b: [0, -9], on: null, waits: 3 }; const trips = new Trips(net, { lines: () => [], pace: [7.5, 10, 24], lean: 0, long: () => 5, seen: () => true, get walker() { return f; } }), run = net.squares.get(1)!.runs.find((r) => r.dir > 0)!, c = trips.put(run, 440, 2, 0.5, 0)!; let t = 0; const go = (s: number) => { for (const to = t + s; t < to; t += 0.05) trips.run(t, 0, 0, 480, 1e9); };
    go(25); expect(c.v).toBeLessThan(0.1); expect(c.x).toBeLessThan(0); const x = c.x; f = { ...f!, a: [x + 0.7, 9], b: [x + 0.7, -9], on: 1 }; go(3); expect(c.x - x).toBeLessThan(0.1); f = null; go(8); expect(c.x).toBeGreaterThan(20);
  });
  it('do not stop at a green light for one who waits there', () => { const lines: Line[] = [{ s: 492, kind: SIGNAL, value: 0, shut: () => false }]; const { east, west } = avenue(true, { lines, from: 71.4 }); expect(east).toBe(0); expect(west).toBeGreaterThan(5); /* the other way has no light */ });
});
describe('the light one walks by', () => {
  const sign = (x: number, z: number, head: number, value: number, kind = SIGNAL): Sign => ({ x, z, head, value, kind, guess: false });
  it('is that of the street one goes over, not that of the street one goes along', () => { const a: [number, number] = [0, 9], b: [number, number] = [0, -9], l = [sign(12, 10, 0, 1), sign(16, 9, Math.PI / 2, 2), sign(-9, -10, -Math.PI / 2, 4), sign(3, 9, Math.PI / 2, 8, 1)]; expect(lightOver(a, b, l)!.value).toBe(4); expect(lightOver([-9, 0], [9, 0], l)!.value).toBe(1); expect(lightOver(a, b, [sign(80, 9, Math.PI / 2, 2)])).toBeNull(); });
  it('lets one go in every cycle, never while cars have green or yellow, nor so late that they would get it', () => { for (let v = 0; v < 64; v++) for (const L of [9, 20, 45]) { let on = 0, late = 0; for (let t = 0; t < 180; t += 0.5) if (walkOn(v, t, L)) { on++; for (let k = 0; k <= Math.min(15, L / 1.4); k += 0.5) if (lampOn(v, t + k) !== 0) late++; } expect(late).toBe(0); expect(on, `${v} ${L}`).toBeGreaterThan(8); } });
});
