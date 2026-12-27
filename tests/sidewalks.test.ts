import { describe, expect, it } from 'vitest';
import { join, linesOf } from '../web/src/engine/joins.ts';
import { KINDS, kindAt, PLAIN, rounded, SLABS, sidewalks } from '../web/src/engine/sidewalks.ts';

/** Strips as the bake lays them: `m` material, `w` width in metres, `info` lanes and lamps. */
function ground(strips: { m: number; w: number; info?: number; at: [number, number][] }[]) {
  const p: number[] = [], a: number[] = [], i: number[] = [];
  for (const { m, w, info = 130, at } of strips) { const v = a.length / 4; let s = 0; at.forEach(([x, z], k) => { const [u, q] = [at[Math.max(0, k - 1)], at[Math.min(at.length - 1, k + 1)]], L = Math.hypot(q[0] - u[0], q[1] - u[1]), dx = ((q[0] - u[0]) / L) * w / 2, dz = ((q[1] - u[1]) / L) * w / 2; if (k) s += Math.hypot(x - at[k - 1][0], z - at[k - 1][1]); p.push((x + dz) * 16, 80, (z - dx) * 16, s * 4, (x - dz) * 16, 80, (z + dx) * 16, s * 4); a.push(m, 0, w * 4, info, m, 255, w * 4, info); if (k) { const b = v + k * 2 - 2; i.push(b + 1, b + 3, b, b, b + 3, b + 2); } }); for (const [x, z] of [at[0], at[at.length - 1]]) for (const c of [0, 37, 128, 218, 255]) { p.push(x * 16, 80, z * 16, 0); a.push(m, c, w * 4, info); } /* its round ends, here only to part it from the next */ }
  return { p: Int16Array.from(p, Math.round), a: Uint8Array.from(a), i: Uint32Array.from(i) };
}
const along = (z: number): [number, number][] => Array.from({ length: 11 }, (_, k) => [-100 + k * 20, z]);
/** A street of homes 8 m wide along x with its band, and walks beside it. */
const street = (walks: { z: number; w?: number }[] = [], info = 130) => ground([{ m: 27, w: 11.6, info: info & 192, at: along(0) }, ...walks.map(({ z, w = 1.75 }) => ({ m: 28, w, info: 1, at: along(z) })), { m: 30, w: 8, info, at: along(0) }]);
const run = (g: ReturnType<typeof ground>, flush: number[][] = []) => sidewalks(g.p, g.a, linesOf(g.p, g.a), linesOf(g.p, g.a, true), flush);
const bandEdges = (w: ReturnType<typeof run>) => [w.p[2] / 16, w.p[6] / 16];

describe('sidewalks', () => {
  it('that nobody mapped are set back behind grass on both sides, the band being only a kerb', () => {
    const w = run(street()); expect(w.laid).toHaveLength(2); expect(w.laid[0].at[0][2]).toBeCloseTo(-w.laid[1].at[0][2], 1); for (const l of w.laid) for (const [, , z] of l.at) { expect(Math.abs(z)).toBeGreaterThan(6); expect(Math.abs(z)).toBeLessThan(8); }
    for (const z of bandEdges(w)) expect(Math.abs(z)).toBeCloseTo(4.35, 1);
  });
  it('on the map are drawn once, where they are, with none made up beside them', () => {
    const w = run(street([{ z: 8 }])); expect(w.laid).toHaveLength(1); expect(w.laid[0].at.every(([, , z]) => Math.abs(z - 8) < 0.2)).toBe(true); expect([...w.gone].filter(Boolean)).toHaveLength(22); // before, a street with a walk had the band as well
    expect(run(street([{ z: 8 }, { z: -8 }])).laid).toHaveLength(2);
  });
  it('are not made up along unlit country roads', () => expect(run(street([], 66)).laid).toHaveLength(0));
  it('pave wide trails, and leave narrow paths far from any street unpaved, only smoother', () => {
    const wide = run(street([{ z: 9, w: 2.5 }])).laid.filter((l) => l.wide === 2.5); expect(wide).toHaveLength(1); expect(wide[0].mat).toBe(27); expect([0, 1, 4]).toContain((wide[0].info & 63) - SLABS); // concrete or asphalt, never brick
    const far = run(street([{ z: 60 }])).laid.filter((l) => l.at[0][2] > 50); expect(far).toHaveLength(1); expect(far[0].mat).toBe(28); expect(far[0].info).toBe(1);
  });
  it('run along one side at most of an unlit street, and only among homes', () => {
    const g = street([], 66), made = (x: number) => sidewalks(g.p, g.a, linesOf(g.p, g.a), [], [], [x, 0], () => true).laid.length, all = Array.from({ length: 60 }, (_, k) => made(k * 1000)); expect(Math.max(...all)).toBe(1); expect(all.filter((n) => n === 0).length).toBeGreaterThan(5); expect(all.filter((n) => n === 1).length).toBeGreaterThan(25);
  });
  it('are of one kind in a stretch of town, and of every kind across it', () => {
    expect(kindAt(1000, 1000, 'homes')).toBe(kindAt(1000, 1000, 'homes')); let same = 0; const seen = new Map<number, number>();
    for (let k = 0; k < 2000; k++) { const x = (k % 50) * 370 - 9000, z = Math.floor(k / 50) * 410 - 8000, a = kindAt(x, z, 'homes'); if (a === kindAt(x + 20, z, 'homes')) same++; seen.set(a, (seen.get(a) ?? 0) + 1); }
    expect(same).toBeGreaterThan(1800); expect([...seen.keys()].sort()).toEqual([0, 1, 2, 4]); expect(seen.get(0)! + seen.get(1)!).toBeGreaterThan(1200); // mostly concrete, as real ones; brick is for the town centres and the old blocks round them
  });
  it('tell the shader their kind, and kerbs and corners that they are plain', () => { const w = run(street()); for (const l of w.laid) expect((l.info & 63) - SLABS).toBeLessThan(KINDS.length); expect(w.a[3] & 63).toBe(PLAIN); expect(run(street(), [[0, 0, 500]]).a[3] & 63).toBeLessThan(PLAIN); });
  it('stay against the road in a town centre, but not on a side where the map has the walk', () => {
    const all = [[0, 0, 500]]; const w = run(street(), all); expect(w.laid).toHaveLength(0); for (const z of bandEdges(w)) expect(Math.abs(z)).toBeCloseTo(5.8, 1);
    const one = bandEdges(run(street([{ z: 7 }]), all)).sort((x, y) => x - y); expect(one[0]).toBeCloseTo(-5.8, 1); expect(one[1]).toBeCloseTo(4.35, 1);
  });
  it('beside a service road are concrete too', () => { const g = ground([{ m: 28, w: 1.75, info: 1, at: along(5) }, { m: 29, w: 4, info: 65, at: along(0) }]), w = run(g); expect(w.laid).toHaveLength(1); });
  it('turn in a curve, ends where they were', () => { const at = rounded([[0, 5, 0], [10, 5, 0], [10, 5, 10]]); expect(at[0]).toEqual([0, 5, 0]); expect(at[at.length - 1]).toEqual([10, 5, 10]); expect(Math.min(...at.map(([x, , z]) => Math.hypot(x - 10, z)))).toBeGreaterThan(0.8); expect(at.length).toBeGreaterThan(5); });
  it('leave the tile as it was without the setting, and with it lie under the roads, facing up', () => {
    const g = street([{ z: 8 }]), before = join(g.p, g.a, g.i); expect([...before.a]).toEqual([...g.a]);
    const j = join(g.p, g.a, g.i, false, false, []); let slabs = 0, road = -1, last = -1; for (let t = 0; t < j.i.length; t += 3) { const [u, v, w] = [j.i[t], j.i[t + 1], j.i[t + 2]], at = (q: number, k: number) => j.p[q * 4 + k]; if (j.a[u * 4] === 30 && road < 0) road = t; if (j.a[u * 4] === 27 && (j.a[u * 4 + 3] & 63) >= SLABS && (j.a[u * 4 + 3] & 63) < PLAIN) { slabs++; last = t; expect((at(v, 0) - at(u, 0)) * (at(w, 2) - at(u, 2)) - (at(v, 2) - at(u, 2)) * (at(w, 0) - at(u, 0))).toBeLessThan(0); } expect(j.a[u * 4]).not.toBe(28); }
    expect(slabs).toBe(20); expect(last).toBeLessThan(road);
  });
});
