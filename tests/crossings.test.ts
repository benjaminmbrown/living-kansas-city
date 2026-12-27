import { describe, expect, it } from 'vitest';
import { crossings, crossingsIn, PAD, PAINTED } from '../web/src/engine/crossings.ts';
import type { Line } from '../web/src/engine/joins.ts';
import { PLAIN } from '../web/src/engine/sidewalks.ts';

const line = (z: number, half: number, lamps = 128): Line => ({ from: 0, to: 0, x: [-600, 0, 600], y: [5, 5, 5], z: [z, z, z], s: [0, 600, 1200], half, walk: 0, mat: 30, link: false, one: false, lamps });
const paint = (l: ReturnType<typeof crossings>) => l.filter((c) => c.wide === PAINTED), pads = (l: ReturnType<typeof crossings>) => l.filter((c) => (c.info & 63) === PAD);
const zs = (c: { at: number[][] }) => c.at.map((p) => p[2]);

describe('crossings on foot', () => {
  it('are painted on the road and nowhere else', () => { const [c] = paint(crossings([[10, -9, 10, 9, 1]], [line(0, 4)])); expect(Math.min(...zs(c))).toBeGreaterThan(-4); expect(Math.max(...zs(c))).toBeLessThan(4); expect(Math.max(...zs(c)) - Math.min(...zs(c))).toBeGreaterThan(6.5); expect(c.info).toBe(128 | 1); });
  it('that the map calls unpainted have ramps only', () => { const l = crossings([[10, -9, 10, 9, 0]], [line(0, 4)]); expect(paint(l)).toHaveLength(0); expect(pads(l)).toHaveLength(2); });
  it('have a pad at each kerb, off the road, on a ramp that is wider than the pad is deep', () => { const l = crossings([[10, -9, 10, 9, 2]], [line(0, 4)]); for (const p of pads(l)) for (const z of zs(p)) { expect(Math.abs(z)).toBeGreaterThan(4); expect(Math.abs(z)).toBeLessThan(5.2); } expect(l.filter((c) => (c.info & 63) === PLAIN)).toHaveLength(2); });
  it('over a divided road are painted on both halves, not on the grass between', () => { const l = paint(crossings([[0, -20, 0, 20, 1]], [line(-9, 4), line(9, 4)])); expect(l).toHaveLength(2); for (const c of l) for (const z of zs(c)) expect(Math.abs(z)).toBeGreaterThan(4.9); });
  it('go straight over a strip too narrow to stand on, with no ramps there', () => { const l = crossings([[0, -14, 0, 14, 1]], [line(-5.5, 4), line(5.5, 4)]); expect(paint(l)).toHaveLength(1); expect(pads(l)).toHaveLength(2); });
  it('need a road: one over a drive or a railway leaves nothing', () => expect(crossings([[0, -9, 0, 9, 1]], [])).toEqual([]));
  it('are shared by the tiles on either side of a border, so that their bars go on', () => {
    const a = paint(crossings(crossingsIn([9960, 5000, 10040, 5000, 1], 0, 0), [{ ...line(0, 6), x: [500, 500, 500], z: [-600, 0, 600] }])), b = paint(crossings(crossingsIn([9960, 5000, 10040, 5000, 1], 1, 0), [{ ...line(0, 6), x: [-500, -500, -500], z: [-600, 0, 600] }]));
    expect(a).toHaveLength(1); expect(b).toHaveLength(1); expect(Math.max(...a[0].at.map((p) => p[0]))).toBeCloseTo(500, 0); expect(Math.min(...b[0].at.map((p) => p[0]))).toBeCloseTo(-500, 0); expect(Math.abs(a[0].s[1] - b[0].s[0])).toBeLessThan(0.3);
  });
});
