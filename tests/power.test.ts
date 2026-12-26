import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { CROSS, FRAME, GANTRY, SINGLE, TALL, headings, powerRows, sag, support, wires, type PowerFile } from '../web/src/live/power.ts';

const file = (s: number[][], lines: PowerFile['lines']): PowerFile => ({ asOf: '2026-12-19', ops: ['A'], s: s.flat(), lines });
const place = (f: PowerFile, turns: number[]) => (n: number) => ({ shape: support(f.s[n * 5 + 3], f.s[n * 5 + 2] / 10, 161), turn: turns[n], y: 0, slot: (l: number) => l % 2 });
describe('power lines', () => {
  it.each([CROSS, SINGLE, FRAME, TALL, GANTRY])('a support of form %i is as tall as given and holds every wire above the ground', (form) => {
    for (const h of [12, 21, 45]) for (const kv of [0, 69, 161, 345]) { if (kv >= 100 && h < 20) continue; const s = support(form, h, kv); expect(Math.max(...s.bars.flatMap((b) => [b.a[1], b.b[1]]))).toBeCloseTo(h, 0); for (const c of s.hang) { expect(c).toHaveLength(3); for (const [x, y] of c) { expect(y).toBeGreaterThan(4); expect(y).toBeLessThanOrEqual(h); expect(Math.abs(x)).toBeLessThanOrEqual(s.half + 0.01); } } }
  });
  it('the wires of a line do not cross on the way, whichever way it passes a support', () => {
    const f = file([[0, 0, 220, FRAME, 3], [200, 0, 220, FRAME, 3], [400, 30, 220, SINGLE, 3]], [[161, 1, 0, 0, [0, 1, 2]], [161, 1, 0, 0, [2, 1, 0]]]);
    for (const line of [0, 1]) for (const flip of [0, Math.PI]) { const h = headings(f.lines[line][4], f.s), at = place(f, [0, flip, 0.1]);
      for (const i of [0, 1]) { const w = wires(f, line, i, at, h).filter((q) => !q[2]); expect(w).toHaveLength(3); for (const a of w) for (const b of w) if (a !== b && Math.abs(a[0][2] - b[0][2]) > 1 && Math.abs(a[1][2] - b[1][2]) > 1) expect(Math.sign(a[0][2] - b[0][2])).toBe(Math.sign(a[1][2] - b[1][2])); } }
  });
  it('a line may pass a support with fewer wires on top the other way about', () => { // left some square kilometres without any lines (2026-12-26)
    const f = file([[0, 0, 220, FRAME, 3], [200, 0, 220, SINGLE, 3]], [[161, 1, 0, 0, [0, 1]]]); for (const t of [[0, Math.PI], [Math.PI, 0], [Math.PI, Math.PI]]) for (const [a, b] of wires(f, 0, 0, place(f, t), headings([0, 1], f.s))) for (const v of [...a, ...b]) expect(Number.isFinite(v)).toBe(true);
  });
  it('two circuits hang on the two sides, six wires in all', () => { const f = file([[0, 0, 300, TALL, 3], [200, 0, 300, TALL, 3]], [[161, 2, 0, 0, [0, 1]]]), w = wires(f, 0, 0, place(f, [0, 0]), headings([0, 1], f.s)).filter((q) => !q[2]); expect(w).toHaveLength(6); expect(new Set(w.map((q) => Math.sign(q[0][2]))).size).toBe(2); });
  it('a wire sags more over a longer way, and never into a hill below it', () => {
    expect(sag(300, false, 20, 20, () => 0)).toBeGreaterThan(sag(150, false, 20, 20, () => 0)); const hill = (u: number) => 11 * Math.exp(-((u - 0.5) ** 2) * 40), q = sag(300, false, 20, 20, hill); for (let i = 1; i < 8; i++) { const u = i / 8; expect(20 - 4 * u * (1 - u) * q - hill(u)).toBeGreaterThan(0); }
  });
  it('the card says what is measured and what is only assumed', () => {
    const f = file([[0, 0, 220, FRAME, 3], [1609, 0, 220, FRAME, 0]], [[0, 1, -1, 1, [0, 1]]]), a = Object.fromEntries(powerRows(f, 0, 0)), b = Object.fromEntries(powerRows(f, 0, 1));
    expect(a.Voltage).toBe('Not recorded'); expect(a['Nearest support']).toContain('measured'); expect(b['Nearest support']).toContain('guess'); expect(b['Where from']).toContain('assumed'); expect(a.Shape).toContain('Assumed'); expect(a['Run by']).toBeUndefined();
  });
});
const path = new URL(`../cities/${CITY.id}/static${CITY.power ?? '/none'}`, import.meta.url);
describe.runIf(CITY.power && existsSync(path))('the power lines of this city', () => {
  const f: PowerFile = JSON.parse(existsSync(path) ? readFileSync(path, 'utf8') : '{"s":[],"lines":[]}'), n = f.s.length / 5;
  it('every line runs over supports that exist, each at its own place and of a height such things have', () => {
    const at = new Set<string>(), used = new Set<number>(); for (const [kv, circuits, op, , l] of f.lines) { expect(l.length).toBeGreaterThan(1); expect(kv).toBeLessThan(800); expect(circuits).toBeGreaterThan(0); expect(op).toBeLessThan(f.ops.length); for (const s of l) { expect(s < n && s >= 0).toBe(true); used.add(s); } }
    expect(used.size).toBe(n); for (let i = 0; i < n; i++) { at.add(`${f.s[i * 5]},${f.s[i * 5 + 1]}`); const h = f.s[i * 5 + 2] / 10; if (h < 6.9 || (h > 63 && !(f.s[i * 5 + 4] & 4))) throw new Error(`support ${i} is ${h} m tall`); } expect(at.size).toBeGreaterThan(n * 0.998);
  });
  it('the biggest lines stand taller than the ones along the streets', () => { const mid = (big: boolean) => { const h = f.lines.filter((l) => (big ? l[0] >= 300 : l[3] === 1)).flatMap((l) => l[4].map((s) => f.s[s * 5 + 2] / 10)).sort((a, b) => a - b); return h[h.length >> 1]; }; expect(mid(true)).toBeGreaterThan(mid(false) + 6); });
});
