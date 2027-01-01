import { describe, expect, it } from 'vitest';
import { lanesOf, THROUGH } from '../web/src/engine/roads.ts';
import { filled, kindOf, MIX, spots, serve, type Spot, shrink } from '../web/src/live/cars.ts';
import { MODELS } from '../web/src/live/models.ts';

const all = (mat: number, w8: number, info: number, id: number, len: number, drive: number, den: number) => { const o: Spot[] = []; spots(mat, w8, info, id, 0, len, [drive, drive, drive], () => den, o); return o; };
describe('simulated vehicles as models', () => {
  it('join the traffic a few at a time, in order, and none is lost: hundreds at once held up the picture', () => {
    const queue = Array.from({ length: 500 }, (_, i) => i), got: number[] = []; let t = 0, pictures = 0, most = 0; while (queue.length) { const n = got.length; serve(queue, (i) => { got.push(i); t += 0.1; }, t + 5, 30, () => t); most = Math.max(most, got.length - n); pictures++; }
    expect(got).toEqual(Array.from({ length: 500 }, (_, i) => i)); expect(most).toBeLessThan(55); expect(pictures).toBeLessThan(12);
    const slow = Array.from({ length: 100 }, (_, i) => i); let n = 0; serve(slow, () => n++, 0, 30, () => 1); expect(n).toBe(30); expect(slow.length).toBe(70); // without any time left some still come
  });
  it('has big rigs mostly on the highways, and none on streets of homes', () => {
    const share = (road: number) => { let n = 0; for (let k = 0; k < 5000; k++) if (kindOf(road, (k + 0.5) / 5000) === 'rig') n++; return n / 5000; };
    expect(share(0)).toBe(0); expect(share(1)).toBeLessThan(0.02); expect(share(2)).toBeGreaterThan(0.08);
  });
  it('has a model for every kind it can choose', () => { for (const k of Object.keys(MIX)) if (k !== 'rig') expect(MODELS[k], k).toBeTruthy(); for (const k of ['tractor', 'trailer', 'tanktrailer', 'flatbed']) expect(MODELS[k], k).toBeTruthy(); });
  it('keeps to the right on a two-way street and all one way on a one-way one', () => {
    const two = all(30, 31, 2, 5, 4000, 0, 1); expect(two.length).toBeGreaterThan(90); for (const s of two) expect(Math.sign(s.side)).toBe(s.dir); // to the right as seen along the road is the right of who drives along it
    expect(new Set(all(32, 60, 3 + 16, 5, 3000, 0, 1).map((s) => s.dir))).toEqual(new Set([1]));
  });
  it('paints them on the same side of the yellow line as the lanes they get when they come near', () => { for (const n of [2, 3, 5]) { const line = (Math.floor(n / 2) - n / 2) * ((60 / 4 - 1.6) / n); for (const s of all(31, 60, n, 5, 3000, 0, 1)) expect(Math.sign(s.side - line), `${n} lanes`).toBe(s.dir); } });
  it('moves each vehicle forward in its lane, and leaves room for a big rig behind another', () => {
    const a = all(32, 60, 4, 9, 2000, 100, 1), b = all(32, 60, 4, 9, 2000, 101, 1), next = (s: Spot) => b.find((t) => t.seed === s.seed && t.side === s.side);
    let moved = 0; for (const s of a) { const t = next(s); if (t) { expect((t.at - s.at) * s.dir).toBeGreaterThan(0.8); expect((t.at - s.at) * s.dir).toBeLessThan(1.2); moved++; } } expect(moved).toBeGreaterThan(100);
    const lane = a.filter((s) => s.side === a[0].side).map((s) => s.at).sort((x, y) => x - y); for (let k = 1; k < lane.length; k++) expect(lane[k] - lane[k - 1]).toBeGreaterThan(23.3);
  });
  it('leaves streets of homes nearly empty before dawn', () => { const den = filled(30, 2, 7, 0.22, 0, 0); let n = 0; for (let k = 0; k < 400; k++) n += all(30, 31, 2, k % 128, 200, k * 137, den).length; expect((n / 400) * 36).toBeLessThan(2); /* 36 such streets make the 7 km of one neighborhood */ expect(filled(30, 2, 7 | THROUGH, 0.22, 0, 0)).toBeGreaterThan(den * 5); });
  it('reads the lanes back from a tile where the road was laid', () => {
    const p: number[] = [], a: number[] = []; for (let k = 0; k < 4; k++) { p.push(k * 160, 32, -60, k * 40, k * 160, 32, 60, k * 40); a.push(30, 0, 30, 2, 30, 255, 30, 2); }
    const l = lanesOf(new Int16Array(p), new Uint8Array(a), new Uint8Array(8).fill(5)); expect([...l.ways]).toEqual([0, 4, 30, 30, 2, 5]); expect([...l.at.slice(12)]).toEqual([30, 2, 0, 30]);
  });
  it('hands footpaths over apart from the roads, so that no car ever gets one', () => {
    const p: number[] = [], a: number[] = []; for (const [mat, z] of [[30, 0], [28, 320]]) for (let k = 0; k < 4; k++) { p.push(k * 160, 32, z - 16, k * 40, k * 160, 32, z + 16, k * 40); a.push(mat, 0, 10, 2, mat, 255, 10, 2); }
    const roads = lanesOf(new Int16Array(p), new Uint8Array(a), new Uint8Array(16)), paths = lanesOf(new Int16Array(p), new Uint8Array(a)); expect([roads.ways.length, roads.ways[2]]).toEqual([6, 30]); expect([paths.ways.length, paths.ways[2], paths.at[2]]).toEqual([6, 28, 20]);
  });
});
it('the circle of modelled cars gets smaller where the machine falls behind, never vanishes, and comes back without a flutter', () => {
  const go = (span: number, secs: number, lag: (s: number) => number) => { const all: number[] = []; for (let t = 0; t < secs; t += 0.1) all.push((span = shrink(span, lag(span), 0.1))); return all; };
  expect(go(1, 60, () => 0.5).pop()).toBeCloseTo(0.4, 5); expect(go(0.4, 80, () => 0).pop()).toBeCloseTo(1, 5);
  const mid = go(1, 60, (s) => Math.max(0, s * s - 0.4)).slice(300); expect(Math.min(...mid)).toBeGreaterThan(0.55); expect(Math.max(...mid) - Math.min(...mid)).toBeLessThan(0.03); // a machine that keeps up with about two thirds stays there
});
