import { describe, expect, it } from 'vitest';
import type { Line } from '../web/src/engine/joins.ts';
import { WAY, waysOut } from '../web/src/engine/drives.ts';
import { crosses, gone, trip, where } from '../web/src/live/parking.ts';
const line = (mat: number, at: [number, number][], one = false, y = 0): Line => { const s = [0]; at.forEach(([x, z], k) => { if (k) s.push(s[k - 1] + Math.hypot(x - at[k - 1][0], z - at[k - 1][1])); }); return { from: 0, to: 0, x: at.map((q) => q[0]), y: at.map(() => y), z: at.map((q) => q[1]), s, half: mat === 29 ? 3 : 4, walk: 0, mat, link: false, one, lamps: 0 }; };
/* a street from west to east, a drive north from it, and an aisle east from that; the stall lies north of the aisle */
const street = line(30, [[-200, 0], [200, 0]]), drive = line(29, [[0, 0], [0, -60]]), aisle = line(29, [[0, -40], [80, -40]]), net = waysOut([street, drive, aisle]), S: [number, number, number] = [50, -46, 0];
const follow = (w: Float32Array, q: number) => { const o: [number, number][] = []; while (q >= 0 && o.length < 999) { o.push([w[q * WAY], w[q * WAY + 1]]); q = w[q * WAY + 2]; } return o; };
const all = (arrives: boolean, nose: boolean) => { const o = trip(net, ...S, arrives, nose)!; expect(o).not.toBeNull(); const at: [number, number, number][] = []; for (let t = 0; t <= o.T; t += 0.05) at.push(where(o, t)); return at; };
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

describe('ways out of a car park', () => {
  it('lead from the aisle over the drive to the street and to the right along it', () => { let q = 0; for (let k = 0; k * WAY < net.length; k++) if (Math.hypot(net[k * WAY] - 80, net[k * WAY + 1] + 40) < 0.1) q = k; const p = follow(net, q); expect(p.some(([x, z]) => Math.hypot(x, z + 20) < 3)).toBe(true); expect(p[p.length - 1][0]).toBeCloseTo(-200); /* southbound, so right is west */ });
  it('there is none where no street is near, nor to a bridge over the drive', () => { for (const w of [waysOut([drive, aisle]), waysOut([line(30, [[-200, 0], [200, 0]], false, 6), drive, aisle])]) { for (let k = 0; k * WAY < w.length; k++) if (Math.abs(w[k * WAY + 1]) < 100) expect(w[k * WAY + 2]).toBe(-2); expect(trip(w, ...S, false, true)).toBeNull(); } });
  it('nobody drives the wrong way on a one-way street', () => { const w = waysOut([line(30, [[-200, 0], [200, 0]], true), drive, aisle]), out = trip(w, ...S, false, true)!, inn = trip(w, ...S, true, true)!; expect(where(out, out.T - 0.1)[0]).toBeGreaterThan(30); /* it comes the way the street goes, from the west, and turns right */ expect(where(inn, 0)[0]).toBeLessThan(-20); for (let t = 0; t < inn.T; t += 0.2) expect(where(inn, t)[1]).toBeLessThan(6); });
});
describe('pulling in and out', () => {
  it('a car leaves from its stall and ends on the street, and one that comes ends in the stall, facing as it is parked', () => {
    for (const nose of [true, false]) { const head = nose ? 0 : Math.PI, out = all(false, nose), inn = all(true, nose), a = out[0], z = out[out.length - 1], b = inn[inn.length - 1]; for (const q of [a, b]) { expect(Math.hypot(q[0] - S[0], q[1] - S[1])).toBeLessThan(0.3); expect(turn(q[2], head)).toBeLessThan(0.1); } expect(Math.abs(z[1])).toBeLessThan(6); expect(Math.hypot(inn[0][0] - S[0], inn[0][1] - S[1])).toBeGreaterThan(60); }
  });
  it('never jumps or spins', () => { for (const arrives of [true, false]) for (const nose of [true, false]) { const p = all(arrives, nose); for (let k = 1; k < p.length; k++) { expect(Math.hypot(p[k][0] - p[k - 1][0], p[k][1] - p[k - 1][1])).toBeLessThan(0.45); expect(turn(p[k][2], p[k - 1][2])).toBeLessThan(0.2); } } });
  it('goes backwards only out of or into the stall, and forwards the rest of the way, on the right', () => { const p = all(false, true); let back = 0; for (let k = 1; k < p.length; k++) { const dx = p[k][0] - p[k - 1][0], dz = p[k][1] - p[k - 1][1]; if (dx * Math.sin(p[k][2]) - dz * Math.cos(p[k][2]) < -1e-4) back += Math.hypot(dx, dz); } expect(back).toBeGreaterThan(5); expect(back).toBeLessThan(14); const south = p.filter((q) => q[1] > -30 && q[1] < -12); expect(south.length).toBeGreaterThan(5); for (const q of south) expect(q[0]).toBeLessThan(0); });
  it('starts and stops gently', () => { const o = trip(net, ...S, false, true)!; for (const l of o.legs) { expect(gone(l, 0)).toBe(0); expect(gone(l, l.T)).toBe(l.L); let was = 0; for (let t = 0; t <= l.T; t += 0.02) { const s = gone(l, t); expect(s).toBeGreaterThanOrEqual(was - 1e-9); was = s; } expect(l.L - was).toBeLessThan(0.3); } });
});
it('a way over another stall is found out, one past the neighbours is not', () => { const o = trip(net, ...S, false, true)!, lot = (more: number[][]) => Float32Array.from([[S[0] - 2.75, 0, S[1], 0, 1], [S[0], 0, S[1], 0, 1], [S[0] + 2.75, 0, S[1], 0, 1], [S[0], 0, -34, Math.PI, 1], ...more].flat()); expect(crosses(o, lot([]), S[0], S[1])).toBe(false); expect(crosses(o, lot([[20, 0, -39, 0, 1]]), S[0], S[1])).toBe(true); });
