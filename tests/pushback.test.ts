import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pieces } from '../web/src/live/bridges.ts';
import { drawn, plane, read, since, tug, undocked, type MoveRow, type Moves, type Pose } from '../web/src/live/pushback.ts';

/** Pushed 60 m south from a gate it looks north into, then 90 m on to the west and home again; one belt loader. */
const row: MoveRow = [13, 0, 100, 4, [0, 0, 0, 0, 200, 0, 0, 200, 0, 0, 200, 0, 0, 0, 0, -300, 0, 0, 300, 0, 0, 0, -600, 0], [16, 80, 100, 270, 200, -300]];
const own: Moves = { every: 2700, step: 3, hold: 48, moves: [row] };
const file = 'cities/kansas-city/static/airports/index.json', files: [string, Moves][] = [['a made-up one', own], ...(existsSync(file) ? [['Kansas City', JSON.parse(readFileSync(file, 'utf8'))] as [string, Moves]] : [])];
const far = (a: Pose, b: Pose) => Math.hypot(a[0] - b[0], a[1] - b[1]);

describe.each(files)('airliners that leave their gate and come back: %s', (_, f) => {
  const list = read(f);
  it('stand at the gate before and after, and are back before they are to go again', () => {
    expect(list.length).toBeGreaterThan(0); for (const m of list) { expect(m.all).toBeLessThan(f.every - 200); for (const u of [-90, 0, m.all, m.all + 500]) { const p = plane(m, f.step, f.hold, u); expect(far(p, m.at[0])).toBeLessThan(0.3); expect(Math.cos(p[2] - m.at[0][2])).toBeGreaterThan(0.999); } }
  });
  it('never jump, nor go faster than a plane taxis', () => {
    for (const m of list) { let was = plane(m, f.step, f.hold, 0); for (let u = 0.5; u <= m.all; u += 0.5) { const p = plane(m, f.step, f.hold, u); expect(far(p, was)).toBeLessThan(f === own ? 40 : 5.5); expect(Math.abs(p[2] - was[2])).toBeLessThan(0.2); was = p; } }
  });
  it('are pushed by a tug at the nose, which is then home before the plane is', () => {
    for (const m of list) { for (let u = 0; u <= m.push; u += 3) expect(far(tug(m, f.step, f.hold, u), plane(m, f.step, f.hold, u))).toBeCloseTo(m.tug, 3); const home = tug(m, f.step, f.hold, -60); expect(far(tug(m, f.step, f.hold, m.all - 20), home)).toBeLessThan(0.5); }
  });
  it('have the bridge and all that serves them out of the way while they are gone', () => { for (const m of list) for (const u of [0, m.push, m.all]) { expect(drawn(m, u, 0.99)).toBe(1); expect(undocked(m, u)).toBe(1); } expect(drawn(list[0], -80)).toBe(0); expect(undocked(list[0], list[0].all + 60)).toBe(0); });
});

describe('the timetable', () => {
  const real = files[1]; it.skipIf(!real)('never brings two of them near each other', () => {
    const f = real[1], list = read(f), P = list.map(() => [0, 0, 0] as Pose); let least = 1e9, out = 0;
    for (let t = 0; t < f.every; t += 3) { list.forEach((m, i) => plane(m, f.step, f.hold, since(m, f, t), P[i])); for (let i = 0; i < P.length; i++) { const u = since(list[i], f, t); if (u <= 0 || u >= list[i].all) continue; out++; for (let j = 0; j < P.length; j++) if (j !== i) least = Math.min(least, far(P[i], P[j])); } }
    expect(least).toBeGreaterThan(33); console.log(`nearest ${least.toFixed(0)} m; ${(out / (f.every / 3)).toFixed(1)} on their way at a time`);
  });
  it('counts down to the next start and up from the last', () => { const m = read(own)[0]; expect(since(m, own, 100)).toBe(0); expect(since(m, own, 90)).toBe(-10); expect(since(m, own, 2700 + 400)).toBe(300); });
});
it('a cab that has drawn off stands back along the way it looks', () => {
  const r: [number[], number, number] = [[0, 0, 0, -300, 100, -300], 90, 2], cab = (b: number) => pieces(r, b).find((q) => q.k === 'jbcab')!; expect(cab(0).x - cab(4.5).x).toBeCloseTo(4.5); expect(cab(0).z).toBeCloseTo(cab(4.5).z);
});
