import { describe, expect, it } from 'vitest';
import { bend, down, foot, gait, SHIN, STRIDE, THIGH } from '../web/src/live/gait.ts';
const ankle = ([a, b]: number[]) => [THIGH * Math.sin(a) + SHIN * Math.sin(b), THIGH * Math.cos(a) + SHIN * Math.cos(b)];
describe('walking', () => {
  for (const run of [false, true]) { const s = run ? STRIDE.run : STRIDE.walk;
    it(`${run ? 'a runner' : 'a walker'}'s foot stays where it is while it is flat on the ground, knees and all`, () => { const at: number[] = []; for (let u = down(run) * 0.17; u < down(run) * 0.54; u += 0.01) { const g = gait(u, s, run), [f, d] = ankle(g.legs[0]); at.push(f + s * u); expect(g.hip - d).toBeCloseTo(0.07, 2); } expect(at.length).toBeGreaterThan(9); expect(Math.max(...at) - Math.min(...at)).toBeLessThan(0.012); });
    it(`${run ? 'a runner' : 'a walker'}'s knees never bend forward, and nothing jumps`, () => { let was = gait(0, s, run); for (let u = 0.005; u <= 1.0001; u += 0.005) { const g = gait(u, s, run); expect(Math.abs(g.hip - was.hip)).toBeLessThan(0.012); g.legs.forEach((l, i) => { expect(l[0]).toBeGreaterThanOrEqual(l[1]); l.forEach((a, j) => expect(Math.abs(a - was.legs[i][j])).toBeLessThan(0.2)); }); was = g; } });
    it(`no part of a ${run ? 'runner' : 'walker'}'s foot goes into the ground`, () => { for (let u = 0; u < 1; u += 0.01) { const a = foot(u, s, run); for (const x of [-0.06, 0.16]) expect(a.y + x * Math.sin(a.pitch) - 0.07 * Math.cos(a.pitch)).toBeGreaterThan(-0.005); } });
  }
  it('one foot is always down in walking, and both are up for a moment in running', () => { const up = (run: boolean) => { let n = 0; for (let u = 0; u < 1; u += 0.01) if (u % 1 > down(run) && (u + 0.5) % 1 > down(run)) n++; return n; }; expect(up(false)).toBe(0); expect(up(true)).toBeGreaterThan(15); });
  it('without a stride one stands upright with both feet flat', () => { const g = gait(0.3, 0, false); expect(g.hip).toBeGreaterThan(0.84); for (const l of g.legs) { expect(l[2]).toBeCloseTo(0); expect(Math.abs(ankle(l)[0])).toBeLessThan(0.001); } });
  it('a leg reaches what it is asked to', () => { const [f, d] = ankle(bend(0.2, 0.6)); expect(f).toBeCloseTo(0.2); expect(d).toBeCloseTo(0.6); });
});
