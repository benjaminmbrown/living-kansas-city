import { describe, expect, it } from 'vitest';
import { linesOf } from '../web/src/engine/joins.ts';
import { masts, type Row, stalls, untreed } from '../web/src/engine/stalls.ts';

/** Ground of a tile: lots and other flat pieces as rectangles, then roads as strips. */
function ground(flat: { m: number; info?: number; box: [number, number, number, number] }[], roads: { m: number; w: number; at: [number, number, number, number] }[] = []) {
  const p: number[] = [], a: number[] = [], i: number[] = [];
  for (const { m, info = 7, box: [x0, z0, x1, z1] } of flat) { const v = a.length / 4; for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) { p.push(x * 16, 80, z * 16, 0); a.push(m, 128, 0, info); } i.push(v, v + 2, v + 1, v + 1, v + 2, v + 3); }
  for (const { m, w, at: [x0, z0, x1, z1] } of roads) { const v = a.length / 4, L = Math.hypot(x1 - x0, z1 - z0), nx = (-(z1 - z0) / L) * w / 2, nz = ((x1 - x0) / L) * w / 2; [[x0, z0, 0], [x1, z1, L]].forEach(([x, z, s]) => { p.push((x + nx) * 16, 80, (z + nz) * 16, s * 4, (x - nx) * 16, 80, (z - nz) * 16, s * 4); a.push(m, 0, w * 4, 1, m, 255, w * 4, 1); }); i.push(v, v + 1, v + 2, v + 2, v + 1, v + 3); }
  const P = Int16Array.from(p), A = Uint8Array.from(a); return stalls(P, A, i, [...linesOf(P, A), ...linesOf(P, A, true)]);
}
const count = (r: ReturnType<typeof ground>) => r.rows.reduce((s, w) => s + w.near.length - 1, 0);
const corners = (r: ReturnType<typeof ground>) => r.rows.flatMap((w) => [...w.near, ...w.far]);

describe('car parks', () => {
  it('have a row on both sides of an aisle, with room to drive between them, all inside the lot', () => {
    const r = ground([{ m: 16, box: [-40, -10, 40, 10] }], [{ m: 29, w: 3, at: [-40, 0, 40, 0] }]); expect(r.rows).toHaveLength(2); expect(count(r)).toBeGreaterThan(50);
    for (const [x, , z] of corners(r)) { expect(Math.abs(z)).toBeGreaterThan(3); expect(Math.abs(z)).toBeLessThan(10); expect(Math.abs(x)).toBeLessThanOrEqual(40.1); }
    expect(r.lanes).toHaveLength(1); expect(r.rows[0].lot).toBe(7); // the aisle takes the surface of its lot
  });
  it('have none where the lot has no room, on grass, or across a walk through the lot', () => {
    expect(count(ground([{ m: 16, box: [-40, -4, 40, 4] }], [{ m: 29, w: 3, at: [-40, 0, 40, 0] }]))).toBe(0); expect(count(ground([{ m: 3, box: [-40, -10, 40, 10] }], [{ m: 29, w: 3, at: [-40, 0, 40, 0] }]))).toBe(0);
    const r = ground([{ m: 16, box: [-40, -10, 40, 10] }, { m: 28, box: [-2, -10, 2, 10] }], [{ m: 29, w: 3, at: [-40, 0, 40, 0] }]); expect(r.rows).toHaveLength(4); for (const w of r.rows) for (let k = 0; k + 1 < w.near.length; k++) expect(Math.min(Math.abs(w.near[k][0]), Math.abs(w.near[k + 1][0]))).toBeGreaterThan(1.8);
  });
  it('without aisles on the map get rows of their own, none on top of another', () => {
    const r = ground([{ m: 16, box: [-40, -18, 40, 18] }]); expect(count(r)).toBeGreaterThan(80);
    const mid = r.rows.flatMap((w) => w.near.slice(1).map((q, k) => [(q[0] + w.near[k][0] + w.far[k][0] + w.far[k + 1][0]) / 4, (q[2] + w.near[k][2] + w.far[k][2] + w.far[k + 1][2]) / 4])); for (let u = 0; u < mid.length; u++) for (let v = u + 1; v < mid.length; v++) expect(Math.hypot(mid[u][0] - mid[v][0], mid[u][1] - mid[v][1])).toBeGreaterThan(2.7);
  });
  it('without aisles on the map have their own come out at the street beside them, but not through the stalls of the lot next door', () => {
    const lot = { m: 16, box: [-40, -9, 40, 9] as [number, number, number, number] }, street = { m: 30, w: 8, at: [50, -60, 50, 60] as [number, number, number, number] }, a = ground([lot], [street]).aisles; expect(a).toHaveLength(1); expect(Math.max(...a[0].x)).toBeCloseTo(50); expect(Math.min(...a[0].x)).toBeGreaterThan(-41); expect(a[0].s[a[0].s.length - 1]).toBeGreaterThan(80);
    /* a lane of parked cars between the two */ const b = ground([lot, { m: 16, info: 8, box: [40.5, -30, 45.9, 30] }], [street]); expect(b.rows.some((r) => r.lot === 8)).toBe(true); expect(Math.max(...b.aisles.filter((q) => q.x.some((x) => x < 0)).flatMap((q) => q.x))).toBeLessThan(41);
    /* nor to one that is far off */ expect(Math.max(...ground([lot], [{ ...street, at: [70, -60, 70, 60] }]).aisles[0].x)).toBeLessThan(41);
  });
  it('are never wedges where an aisle bends', () => {
    const lot = { from: 0, to: 0, half: 1.5, walk: 0, mat: 29, link: false, one: false, lamps: 0 }, X: number[] = [], Z: number[] = []; for (let k = 0; k <= 30; k++) { const w = (k / 30) * Math.PI / 2; X.push(Math.sin(w) * 14); Z.push(-Math.cos(w) * 14); }
    X.unshift(-40); Z.unshift(-14); X.push(14); Z.push(40); const s = [0]; for (let k = 1; k < X.length; k++) s.push(s[k - 1] + Math.hypot(X[k] - X[k - 1], Z[k] - Z[k - 1]));
    const p = [-60, -60, 60, -60, -60, 60, 60, 60].flatMap((v, k, l) => (k % 2 ? [] : [v * 16, 80, l[k + 1] * 16, 0])), r = stalls(Int16Array.from(p), Uint8Array.from([0, 1, 2, 3].flatMap(() => [16, 128, 0, 7])), [0, 2, 1, 1, 2, 3], [{ ...lot, x: X, y: X.map(() => 5), z: Z, s }]); expect(count(r)).toBeGreaterThan(30);
    for (const w of r.rows) for (const l of [w.near, w.far]) for (let k = 1; k < l.length; k++) expect(Math.abs(Math.hypot(l[k][0] - l[k - 1][0], l[k][2] - l[k - 1][2]) - 2.75)).toBeLessThan(0.5);
  });
  it('beside a street have their stalls start at the kerb, as where a lot runs along an apartment street', () => {
    const r = ground([{ m: 16, box: [-30, 4, 30, 9.4] }], [{ m: 30, w: 8, at: [-60, 0, 60, 0] }]); expect(r.rows).toHaveLength(1); expect(count(r)).toBeGreaterThan(18);
  });
});

describe('lights of a car park', () => {
  const row = (n: number, z: number, d: number, lot: number, x0 = 0): Row => ({ near: Array.from({ length: n + 1 }, (_, k): [number, number, number] => [x0 + k * 2.75, 5, z]), far: Array.from({ length: n + 1 }, (_, k): [number, number, number] => [x0 + k * 2.75, 5, z + d]), lot, deep: Math.abs(d) });
  it('stand at the far ends of the stalls, well apart, and two rows back to back share theirs', () => { const m = masts([row(40, 0, 5.2, 1), row(40, 10.4, -5.2, 1)]), at = Array.from({ length: m.length / 3 }, (_, k) => [m[k * 3], m[k * 3 + 2]]); expect(at.length).toBeGreaterThanOrEqual(3); for (const [i, a] of at.entries()) { expect(a[1]).toBeCloseTo(5.2); for (const b of at.slice(i + 1)) expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(30); } });
  it('a small lot has none', () => { expect(masts([row(12, 0, 5.2, 1), row(11, 20, 5.2, 1)]).length).toBe(0); expect(masts([row(12, 0, 5.2, 1), row(12, 20, 5.2, 1)]).length).toBeGreaterThan(0); });
});

describe('masts and trees', () => {
  it('leaves out the same masts as asking every tree, also across the squares and below zero', () => {
    let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647, m: number[] = [], trees: number[] = []; for (let i = 0; i < 300; i++) m.push((rnd() - 0.5) * 300, 9, (rnd() - 0.5) * 300); for (let i = 0; i < 1500; i++) trees.push(Math.round((rnd() - 0.5) * 4800), 0, Math.round((rnd() - 0.5) * 4800), 0);
    const want = Array.from({ length: 300 }, (_, k) => { for (let t = 0; t < trees.length; t += 4) if (Math.abs(trees[t] * 0.0625 - m[k * 3]) < 2.5 && Math.abs(trees[t + 2] * 0.0625 - m[k * 3 + 2]) < 2.5) return 0; return 1; });
    expect([...untreed(m, trees, 0.0625)]).toEqual(want); expect(want).toContain(0); expect(want).toContain(1);
  });
});
