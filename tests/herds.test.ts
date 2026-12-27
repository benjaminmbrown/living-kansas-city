import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { COATS, grazing, herdRows, type HerdFile } from '../web/src/live/herds.ts';
import { MODELS } from '../web/src/live/models.ts';

const path = new URL(`../cities/${CITY.id}/static${CITY.herds ?? '/none'}`, import.meta.url), file: HerdFile | null = CITY.herds && existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
describe('made-up cattle and horses', () => {
  it('graze on without a jump, mostly with the head down, and do look up now and then', () => {
    let last = grazing(0, 0.4, 3), high = 0, n = 0; for (let t = 0.1; t < 1500; t += 0.1) { const g = grazing(t, 0.4, 3); expect(Math.abs(g.round - last.round) * 3).toBeLessThan(0.08); expect(Math.abs(g.up - last.up)).toBeLessThan(0.15); expect(Math.abs(g.stride - last.stride)).toBeLessThan(0.15); high += +(g.up > 0.5); n++; last = g; }
    expect(high / n).toBeGreaterThan(0.03); expect(high / n).toBeLessThan(0.3); expect(last.round).toBeGreaterThan(5);
  });
  it('have all their parts, and none of them shines at night', () => {
    for (const [m] of COATS.slice(0, 4).flat()) for (const p of ['', 'head', 'leg']) { const g = MODELS[m + p].geo; expect(Math.max(...(g.getAttribute('glow').array as Float32Array)), m + p).toBe(0); const c = g.getAttribute('col'); for (let i = 0; i < c.count; i++) expect(c.getW(i)).toBe(0); }
  });
  it('are not inside out: the faces of a body look away from its middle', () => {
    for (const [m] of COATS.slice(0, 4).flat()) { const g = MODELS[m].geo, p = g.getAttribute('position'), n = g.getAttribute('normal'); let out = 0, all = 0; for (let i = 0; i < p.count; i++) if (Math.abs(p.getZ(i)) < 0.7) { all++; out += +(p.getX(i) * n.getX(i) + (p.getY(i) - 1.08) * n.getY(i) > 0); } expect(out / all, m).toBeGreaterThan(0.95); }
  });
  it('are off unless a city asks for them', () => { if (CITY.id !== 'kansas-city') expect(CITY.herds).toBeUndefined(); });
});
describe.runIf(file)('the herds of this city', () => {
  it('say on every card that they are simulated, whether the pasture is assumed, where it is and when it was last updated', () => {
    expect(file!.herds.length).toBeGreaterThan(100);
    file!.herds.forEach((h, i) => { const r = Object.fromEntries(herdRows(file!, i)); expect(r.Animals).toMatch(/^Simulated/); expect(r.Pasture).toMatch(h[4] ? /^Mapped/ : /^Assumed/); expect(r.City).toMatch(/Kansas|Missouri/); expect(r['Last updated']).toMatch(/^[A-Z][a-z]+ \d{1,2}, 20\d\d$/); });
  });
  it('show bison and elk only where the map says they are kept', () => {
    const wild = file!.herds.map((h, i) => [h, Object.fromEntries(herdRows(file!, i))] as const).filter(([h]) => h[3] > 1); expect(wild.some(([h]) => h[3] === 2)).toBe(true);
    for (const [h, r] of wild) { expect(h[4]).toBe(1); expect(r.Pasture).toMatch(/^Mapped as ground where (bison|elk) are kept/); expect(r.Animals).toMatch(/not how many/); }
  });
  it('keep their distance from each other', () => {
    for (const [, , id, , , , , , l] of file!.herds) { expect(l.length % 3).toBe(0); expect(l.length / 3).toBeLessThanOrEqual(40); for (let i = 0; i < l.length; i += 3) for (let j = 0; j < i; j += 3) expect(Math.hypot(l[i] - l[j], l[i + 1] - l[j + 1]), String(id)).toBeGreaterThan(l[i + 2] + l[j + 2]); }
  });
});
