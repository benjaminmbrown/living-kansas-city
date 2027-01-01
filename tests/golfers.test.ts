import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { unpack } from '../web/src/live/golf.ts';
import { flight, Golfers, type Hole, hole, OFF, plan, stance, swing, TURN, where } from '../web/src/live/golfers.ts';

const dir = new URL('../cities/kansas-city/static/golf/', import.meta.url), holes: { h: Hole; next: Hole | null; name: string }[] = [];
for (const f of readdirSync(dir).filter((n) => n.endsWith('-golf.json'))) { const d = JSON.parse(readFileSync(new URL(f, dir), 'utf8')), ponds = (d.ponds ?? []).map(unpack), l = d.holes.filter((h: any) => h[0] !== null && h[5].length >= 4).map((h: any) => hole(h[5], h[2], ponds)) as Hole[]; l.forEach((h, i) => holes.push({ h, next: l[i + 1] ?? null, name: `${f} ${i}` })); }
const plans = holes.flatMap(({ h, next, name }, i) => [3, 58].map((g) => ({ h, name: `${name} ${g}`, p: plan(h, g, i, next) })));

describe('a round of golf', () => {
  it('is long enough to test', () => expect(holes.length).toBeGreaterThan(700));
  it('has whoever hits a ball standing beside it, and nobody else within the swing', () => {
    const off: string[] = []; for (const { p, name } of plans) for (const s of p.shots) { const [x, z] = stance(s.from, s.to); for (let k = 0; k < p.n; k++) { const w = where(p.posts[k], s.t), d = Math.hypot(w.x - x, w.z - z); if (k === s.p ? d > 0.05 || w.gone !== null : Math.hypot(w.x - s.from[0], w.z - s.from[1]) < 1) off.push(`${name} ${k} ${s.p} ${s.t.toFixed(0)} ${d.toFixed(1)} ${s.putt}`); } }
    expect(off.length / plans.length, off.slice(0, 5).join('\n')).toBeLessThan(0.02); });
  it('lets nobody jump: they walk, at most at a jog', () => {
    let worst = 0, who = ''; for (const { p, name } of plans.filter((_, i) => i % 5 === 0)) for (let k = 0; k < p.n; k++) { let a = where(p.posts[k], 0); for (let t = 0.5; t < p.done + 10; t += 0.5) { const b = where(p.posts[k], t), v = Math.hypot(b.x - a.x, b.z - a.z) / 0.5; if (v > worst) { worst = v; who = `${name} ${k} at ${t}`; } a = b; } }
    expect(worst, who).toBeLessThan(3.2); });
  it('is off the green before the next group tees off, or soon after', () => { const late = plans.filter(({ p }) => p.done > TURN - 5); expect(late.length / plans.length, late.slice(0, 5).map((q) => `${q.name} ${q.p.done.toFixed(0)}`).join('\n')).toBeLessThan(0.02); });
  it('ends with every ball in the cup, each player playing from where the last shot came to rest', () => { for (const { p, h } of plans) for (let k = 0; k < p.n; k++) { const l = p.shots.filter((s) => s.p === k).sort((a, b) => a.t - b.t); expect(l.at(-1)!.in).toBe(true); expect(l.at(-1)!.to).toEqual(h.q.at(-1)); for (let i = 1; i < l.length; i++) { expect(l[i].from).toEqual(l[i - 1].to); expect(l[i].t).toBeGreaterThan(l[i - 1].t + l[i - 1].fly * 0.99); } } });
  it('cheers now and then, not at every shot', () => { const all = plans.flatMap(({ p }) => p.shots.filter((s) => !s.putt)), good = all.filter((s) => s.good).length / all.length; expect(good).toBeGreaterThan(0.08); expect(good).toBeLessThan(0.35); });
});
describe('a shot', () => {
  it('meets the ball at 0 with the club straight down, and swings back before', () => { for (const putt of [true, false]) { expect(swing(0, putt)).toEqual([0, 0]); expect(swing(-0.4, putt)[0]).toBeLessThan(-0.15); expect(swing(0.4, putt)[0]).toBeGreaterThan(0.15); } expect(Math.abs(swing(-0.4, true)[0])).toBeLessThan(0.5); });
  it('stands to the left of its line, a club away', () => { const [x, z] = stance([0, 0], [0, -100]); expect(x).toBeCloseTo(-OFF); expect(z).toBeCloseTo(0); });
  it('flies and comes to rest where it should, and a putt stays down', () => { const s = { p: 0, t: 0, fly: 5, putt: false, from: [0, 0], to: [200, 0], in: false, good: false } as any; expect(flight(0, s)).toEqual([0, 0]); expect(flight(5, s)).toEqual([1, 0]); expect(flight(2, s)[1]).toBeGreaterThan(0.15); expect(flight(2, { ...s, putt: true })[1]).toBe(0); });
  it('is played by nobody in the dark, in snow or at night', () => { const n = { hour: 11, day: 6, month: 6, date: 5, light: true, temp: 22, rain: 0, snow: 0 }; expect(Golfers.out(n)).toBeGreaterThan(0.8); expect(Golfers.out({ ...n, light: false })).toBe(0); expect(Golfers.out({ ...n, snow: 0.3 })).toBe(0); expect(Golfers.out({ ...n, rain: 1 })).toBeLessThan(0.1); });
  it('is played by day in spring, summer and autumn, also when it is cool, and never in winter', () => { const n = { hour: 11, day: 3, month: 6, date: 5, light: true, temp: 22, rain: 0, snow: 0 }; for (const [month, temp] of [[3, 5], [4, 16], [7, 27], [10, 14], [11, 6]]) expect(Golfers.out({ ...n, month, temp }), `${month}`).toBeGreaterThan(0.3); for (const month of [12, 1, 2]) expect(Golfers.out({ ...n, month, temp: 18 })).toBe(0); });
});
