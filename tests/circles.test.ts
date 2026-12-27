import { describe, expect, it } from 'vitest';
import { circles, layout, oneWay, PAVERS } from '../web/src/engine/circles.ts';
import type { Line } from '../web/src/engine/joins.ts';

const line = (pts: number[][], o: Partial<Line> = {}): Line => { const s = [0]; for (let k = 1; k < pts.length; k++) s.push(s[k - 1] + Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1])); return { from: 0, to: pts.length * 2, x: pts.map((p) => p[0]), y: pts.map(() => 5), z: pts.map((p) => p[1]), s, half: 4, walk: 0, mat: 30, link: false, one: true, lamps: 0, ...o }; };
/** Part of a circle of 18 m, against the clock as seen from above (north is -z), from one turn to another. */
const arc = (a: number, b: number, o: Partial<Line> = {}) => line(Array.from({ length: 13 }, (_, k) => { const t = -(a + ((b - a) * k) / 12) * 2 * Math.PI; return [Math.cos(t) * 18, Math.sin(t) * 18]; }), o);
/** A divided road to the east: out on its south side, in on its north side, as where people drive on the right. */
const east = [line([[17.5, 4], [30, 6], [80, 6]]), line([[80, -6], [30, -6], [17.5, -4]])];
const spoke = (x: number, z: number, o: Partial<Line> = {}) => line([[x * 18, z * 18], [x * 80, z * 80]], { one: false, ...o });
const area = (l: { at: number[][]; tri: number[] }) => { let s = 0; for (let k = 0; k < l.tri.length; k += 3) { const [a, b, c] = l.tri.slice(k, k + 3).map((v) => l.at[v]); s += Math.abs((b[0] - a[0]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[0] - a[0])) / 2; } return s; };

describe('roundabouts', () => {
  it('are found whole or in pieces, and a one-way block with corners is not one', () => {
    const roads = [spoke(1, 0), spoke(-1, 0), spoke(0, 1)]; expect(circles([arc(0, 1), ...roads])).toHaveLength(1); expect(circles([arc(0, 1), roads[0]])).toHaveLength(0); /* the end of a cul-de-sac */ expect(circles([arc(0, 1, { mat: 29 }), ...roads])).toHaveLength(0); /* the lane round a bank */ const [c] = circles([arc(0, 0.3), arc(0.3, 0.7), arc(0.7, 1), ...roads]); expect(c.on).toHaveLength(3); expect(c.r).toBeCloseTo(18, 0); expect(c.clock).toBe(false);
    expect(circles([arc(0, 0.3), arc(0.3, 0.7), ...roads])).toHaveLength(0); expect(circles([line([[0, 0], [0, 40], [40, 40], [40, 0], [0, 0]]), line([[0, 0], [-50, 0]]), line([[40, 40], [90, 40]]), line([[40, 0], [40, -50]])])).toHaveLength(0);
  });
  it('drawn without a direction are driven one way where three roads meet, so that no yellow line or oncoming car is on them; a loop at the end of a street is left alone', () => {
    const ring = arc(0, 1, { one: false }), mark = (l: Line[]) => { const a = new Uint8Array(26 * 4).fill(2 | 64); oneWay(a, l); return a[3]; };
    expect(mark([ring, spoke(1, 0), spoke(-1, 0), spoke(0, 1)]) & 31).toBe(17); expect(mark([ring, spoke(1, 0), spoke(-1, 0), spoke(0, 1)]) & 192).toBe(64); expect(mark([ring, spoke(1, 0)])).toBe(66);
    const half = arc(0, 0.5, { one: false }), a = new Uint8Array(26 * 4).fill(2 | 64); oneWay(a, [half, arc(0.5, 1, { one: false }), spoke(1, 0), spoke(-1, 0), spoke(0, 1)]); expect(a[3] & 31).toBe(17); // held as two pieces
    expect(mark([arc(0, 1, { one: false, mat: 29 }), spoke(1, 0), spoke(-1, 0), spoke(0, 1)])).toBe(66); // the aisle of a car park
  });
  it('have pavers round the middle but never on the lane, and plants inside them', () => {
    const l = [arc(0, 1), spoke(-1, 0), spoke(0, 1), spoke(0, -1)], [c] = circles(l), { laid: all, plants } = layout(c, l), laid = all.slice(0, 3), far = Math.max(...laid.flatMap((o) => o.at.map((p) => Math.hypot(p[0], p[2])))); expect(far).toBeLessThan(18 - 4 + 0.2); expect(far).toBeGreaterThan(13);
    const pavers = laid.filter((o) => o.mat === PAVERS); expect(pavers).toHaveLength(1); expect(area(pavers[0])).toBeGreaterThan(200); expect(plants.length / 5).toBeGreaterThan(10); for (let k = 0; k < plants.length; k += 5) expect(Math.hypot(plants[k], plants[k + 1]) + plants[k + 2]).toBeLessThan(8);
  });
  it('have an island between the way in and the way out, clear of both, with a gap to walk through', () => {
    const l = [arc(0, 1), ...east], ring = [...l, spoke(-1, 0), spoke(0, 1)], [c] = circles(ring), out = layout(c, l).laid.slice(3); expect(out.map((o) => o.mat)).toEqual([PAVERS, 27, PAVERS]);
    for (const o of out) for (const [x, , z] of o.at) { expect(x).toBeGreaterThan(18 + 4); if (x > 30) expect(Math.abs(z)).toBeLessThan(2.2); }
  });
  it('have a narrow island on a road that is not divided, leaving a lane on either side', () => {
    const l = [arc(0, 1), spoke(1, 0)], [c] = circles([...l, spoke(-1, 0), spoke(0, 1)]), out = layout(c, l).laid.slice(3); expect(out.length).toBeGreaterThan(0); for (const o of out) for (const p of o.at) expect(Math.abs(p[2])).toBeLessThan(1.45);
  });
});
