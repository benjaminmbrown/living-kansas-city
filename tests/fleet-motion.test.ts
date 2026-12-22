import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { Fleet, Path } from '../web/src/live/fleet.ts';
import { toLat, toLon } from '../shared/geo.ts';
import type { Entity } from '../shared/model.ts';

/** A Fleet with no renderer behind it, on a clock the test turns by hand. */
const T0 = 1_800_000_000_000; let clock = 0;
const engine = () => ({ scene: new THREE.Scene(), mpp: 5, casters: [], frustum: new THREE.Frustum(), city: { version: 't', height: (x: number) => 3 + Math.sin(x / 900) } }) as any;
const ent = (kind: string, x: number, z: number, at: number, more: Partial<Entity> = {}): Entity => ({ id: kind + ':1', kind: kind as any, source: 't', basis: 'observed', label: kind, lat: toLat(z), lon: toLon(x), t: T0 + at, props: {}, ...more }) as Entity;
const line = (...p: number[][]) => new Path(Float32Array.from(p.flatMap(([x, z]) => [x, z, -1, 0])));
/** Plays (ms, entity, duration) messages at a steady frame rate and samples the vehicle every `every` ms. */
function play(f: Fleet, msgs: [number, Entity, number?][], until: number, every = 1000, dt = 20) {
  const out: string[] = [], q = [...msgs]; let next = every;
  for (clock = 0; clock <= until; clock += dt) { while (q.length && q[0][0] <= clock) { const [, e, dur] = q.shift()!; f.set(e, dur); } f.update(clock, dt / 1000, 0); if (clock >= next) { next += every; const t = [...f.tracks.values()][0]; out.push([t.x, t.y, t.z, ((t.hd % 360) + 360) % 360].map((v) => +v.toFixed(2)).join(' ')); } }
  return out;
}

beforeEach(() => { clock = 0; vi.spyOn(performance, 'now').mockImplementation(() => clock); vi.spyOn(Date, 'now').mockImplementation(() => T0 + clock); vi.spyOn(Math, 'random').mockReturnValue(0.5); });
afterEach(() => { vi.restoreAllMocks(); });

/** Recorded from the engine before aircraft motion was reworked: everything that is not a live aircraft must still move exactly so. */
describe('motion that the aircraft work must not touch', () => {
  it('buses follow their street between fixes', () => {
    const f = new Fleet(engine()); f.bus['7'] = [line([0, 0], [400, 0], [400, 500])];
    const p = { route: '7', dir: 0 }; expect(play(f, [[0, ent('bus', 10, 5, -2000, { props: p })], [8000, ent('bus', 250, -6, 6000, { props: p })], [16000, ent('bus', 405, 120, 14000, { props: p })]], 26000, 2000)).toMatchInlineSnapshot(`
      [
        "10 3.26 0 90",
        "10 3.26 0 90",
        "10 3.26 0 90",
        "10 3.26 0 90",
        "65.56 3.32 0 90",
        "121.11 3.38 0 90",
        "176.67 3.45 0 90",
        "231.67 3.5 0 90",
        "298.41 3.58 0 90",
        "365.15 3.64 0 90",
        "400 3.68 31.9 179.89",
        "400 3.68 98.64 180",
        "400 3.68 120 180",
      ]
    `);
  });
  it('trains follow their line, and a vehicle with no line slides straight', () => {
    const f = new Fleet(engine()); f.rail['Red'] = { type: 'subway', color: '#f00', lines: [line([0, 0], [900, 300], [900, 1500])] } as any;
    const p = { route: 'Red' }; expect(play(f, [[0, ent('subway', 20, 5, -4000, { props: p })], [10000, ent('subway', 700, 240, 6000, { props: p })], [22000, ent('subway', 905, 800, 18000, { props: p })]], 34000, 3000)).toMatchInlineSnapshot(`
      [
        "19.5 3.27 6.5 288.43",
        "19.5 3.27 6.5 288.43",
        "19.5 3.27 6.5 288.43",
        "163.12 3.43 54.37 108.44",
        "378.56 3.66 126.19 108.43",
        "593.99 3.86 198 108.43",
        "702 3.95 234 108.43",
        "825.52 4.04 275.17 108.43",
        "900 4.09 416.79 180",
        "900 4.09 612.09 180",
        "900 4.09 800 180",
      ]
    `);
    const g = new Fleet(engine()); expect(play(g, [[0, ent('bus', 0, 0, -2000, { heading: 90 })], [8000, ent('bus', 90, 40, 6000)]], 18000, 3000)).toMatchInlineSnapshot(`
      [
        "0 3.25 0 90",
        "0 3.25 0 90",
        "10.42 3.26 4.63 112.84",
        "41.67 3.3 18.52 113.96",
        "72.92 3.33 32.41 113.96",
        "90 3.35 40 113.96",
      ]
    `);
  });
  it('ships keep their straight-line reckoning, noisy headings and all', () => {
    const f = new Fleet(engine()); expect(play(f, [[0, ent('vessel', 0, 0, -3000, { heading: 40, speed: 6 })], [10000, ent('vessel', 45, -40, 7000, { heading: 62, speed: 6 })], [20000, ent('vessel', 100, -70, 17000, { heading: 80, speed: 6 })]], 34000, 3000)).toMatchInlineSnapshot(`
      [
        "0 0.11 0 40",
        "0 -0.11 0 40",
        "0 0.1 0 40",
        "69.09 -0.09 -52.17 61.61",
        "87.36 0.07 -62.52 62",
        "103.27 -0.06 -70.98 62",
        "122.88 0.04 -74.84 77.66",
        "141.36 -0.03 -77.3 79.99",
        "159.09 0.01 -80.42 80",
        "176.82 0.01 -83.54 80",
        "194.54 -0.02 -86.67 80",
      ]
    `);
  });
  it('playback slides aircraft from one recorded frame to the next, whatever turn rate the live aircraft has', () => {
    const f = new Fleet(engine()); f.playback = 10; const o = { alt: 900, speed: 80, basis: 'historical' as const }, p = { vr: 0, tr: 3 };
    expect(play(f, [[0, ent('aircraft', 0, 0, 0, { ...o, heading: 90, props: p }), 1500], [1500, ent('aircraft', 1200, 0, 15000, { ...o, heading: 90, props: p }), 1500], [3000, ent('aircraft', 2200, 500, 30000, { ...o, heading: 135, props: p }), 1500]], 4600, 400)).toMatchInlineSnapshot(`
      [
        "0 393 0 90",
        "0 393 0 90",
        "0 393 0 90",
        "80 393 0 90",
        "400 393 0 90",
        "720 393 0 90",
        "1040 393 0 90",
        "1319.47 393 66.67 106.02",
        "1590.4 393 200 121.98",
        "1861.33 393 333.33 129.15",
        "2132.27 393 466.67 132.37",
      ]
    `);
    const g = new Fleet(engine()); expect(play(g, [[0, ent('aircraft', 0, 0, -400000, { ...o, heading: 90, props: p }), 15000], [15000, ent('aircraft', 1200, 0, -385000, { ...o, heading: 120, props: p }), 15000]], 24000, 3000)).toMatchInlineSnapshot(`
      [
        "0 393 0 90",
        "0 393 0 90",
        "0 393 0 90",
        "0 393 0 90",
        "93.68 393 32.27 91.18",
        "2950.95 393 1016.44 119.93",
        "2974.47 393 1024.53 120",
        "2974.66 393 1024.6 120",
      ]
    `);
  });
});

describe('live aircraft', () => {
  const R = 90 / ((3 * Math.PI) / 180), rad = Math.PI / 180;
  /** a standard-rate right turn that began heading north at (0, 0) */
  const turning = (at: number, more: Partial<Entity> = {}) => { const a = (3 * at * rad) / 1000; return ent('aircraft', R * (1 - Math.cos(a)), -R * Math.sin(a), at, { alt: 900, speed: 90, heading: ((a / rad) % 360 + 360) % 360, ...more }); };
  const run = (f: Fleet, msgs: [number, Entity][], until: number, each: (t: any, ms: number) => void, from = 0) => { const q = [...msgs]; for (clock = from; clock <= until; clock += 20) { while (q.length && q[0][0] <= clock) f.set(q.shift()![1]); f.update(clock, 0.02, 0); const t = [...f.tracks.values()][0]; if (t) each(t, clock); } };
  it('flies the arc between 9 s fixes, with no jump as one lands, even though the store changes the entity in place', () => {
    const f = new Fleet(engine()), e = turning(0), worst: number[] = []; let px = 0, pz = 0, step = 0;
    f.set(e); const q = [9, 18, 27, 36].map((s) => s * 1000); // delivered 2 s late, patched into the same object as Live does
    for (clock = 0; clock < 45000; clock += 20) { if (q.length && q[0] + 2000 <= clock) { Object.assign(e, turning(q.shift()!)); f.set(e); } f.update(clock, 0.02, 0); const t = f.tracks.get(e.id)!; if (clock > 25000) { const a = (3 * clock * rad) / 1000; worst.push(Math.hypot(t.x - R * (1 - Math.cos(a)), t.z + R * Math.sin(a))); step = Math.max(step, Math.hypot(t.x - px, t.z - pz)); } px = t.x; pz = t.z; }
    expect(Math.max(...worst)).toBeLessThan(25); expect(step).toBeLessThan(90 * 0.02 * 1.4);
  });
  it("uses the feed's turn rate from the first fix, but not on the ground", () => {
    const f = new Fleet(engine()); let hd = 0; run(f, [[0, turning(0, { props: { tr: 3 } })]], 5000, (t) => { hd = t.hd; }); expect(hd).toBeCloseTo(15, 0);
    const g = new Fleet(engine()); run(g, [[0, turning(0, { props: { tr: 3, onGround: true } })]], 5000, (t) => { hd = t.hd; }); expect(hd).toBeCloseTo(0, 6);
  });
  it('is simply where it should be after the tab was hidden', () => {
    const f = new Fleet(engine()), e = turning(0, { props: { tr: 0 } }); let z = 0; run(f, [[0, e]], 2000, () => {}); run(f, [], 14000, (t) => { z ||= t.z; }, 14000); expect(z).toBeCloseTo(-90 * 14, 0);
    // and if it turned round meanwhile, it is not swung back there in view
    z = 0; run(f, [[30000, ent('aircraft', 0, 0, 28000, { alt: 900, speed: 90, heading: 180, props: { tr: 0 } })]], 30000, (t) => { z ||= t.z; }, 30000); expect(z).toBeCloseTo(180, 0);
  });
});
