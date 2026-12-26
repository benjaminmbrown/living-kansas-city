import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { craftOf, Fleet, share, tow, type BoatFile } from '../web/src/live/boats.ts';
import { MODELS } from '../web/src/live/models.ts';

const path = new URL(`../cities/${CITY.id}/static${CITY.boats ?? '/none'}`, import.meta.url), file: BoatFile | null = CITY.boats && existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : null;
describe('made-up boats', () => {
  it('are fewer in winter and at night, but never none', () => { expect(share(0, 0)).toBeLessThan(share(1, 0) / 2); expect(share(1, 1)).toBeLessThan(share(1, 0) / 4); expect(share(0, 1)).toBeGreaterThan(0); });
  it('have no fast motors on small lakes', () => { for (let u = 0; u < 1; u += 0.05) for (const t of [0, 1]) { expect(['kayak', 'jonboat']).toContain(craftOf(15, t, u)); expect(craftOf(60, t, u)).not.toBe('runabout'); } });
  it('make a tow whose barges touch end to end, with the boat behind them', () => { for (const s of [0.1, 0.5, 0.9]) { const t = tow(s), b = t.filter((q) => q[0] === 'barge'), p = t.find((q) => q[0] === 'towboat')!, last = Math.min(...b.map((q) => q[2])); expect(b.length % 2).toBe(0); expect(p[2] + MODELS.towboat.len / 2).toBeCloseTo(last - MODELS.barge.len / 2, 1); } });
});
describe.runIf(file)('the boats of this city', () => {
  const F = new Fleet(file ?? { asOf: '', lakes: [], rivers: [] }), all = (now: number, leaf = 1) => F.out(1.8e9 + now, leaf, 0, 0, 0, 1e6, false);
  it('lie on water that is level, or slopes as a river does', () => { for (const l of F.trips) { const y = l.way.y; for (let i = 1; i < l.way.n; i++) expect(Math.abs(y[i] - y[i - 1]) / Math.max(20, l.way.s[i] - l.way.s[i - 1]), `${l.craft} on ${l.lake}`).toBeLessThan(0.05); expect(Math.min(...y)).toBeGreaterThan(150); } });
  it('never run into each other', () => {
    for (let now = 0; now < 7200; now += 97) { const cell = new Map<string, [number, number, string]>(); for (const o of all(now)) { if (o.craft === 'tow') continue; for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) { const q = cell.get(`${Math.floor(o.x / 10) + i},${Math.floor(o.z / 10) + j}`); if (q) expect(Math.hypot(q[0] - o.x, q[1] - o.z), `${o.craft} and ${q[2]} at ${Math.round(o.x)},${Math.round(o.z)}`).toBeGreaterThan(7); } cell.set(`${Math.floor(o.x / 10)},${Math.floor(o.z / 10)}`, [o.x, o.z, o.craft]); } }
  });
  it('move at their own speed, the way they point', () => { const a = all(1000), b = new Map(all(1001).map((o) => [`${o.lake}:${o.seed}`, o])); let n = 0; for (const o of a) { const q = b.get(`${o.lake}:${o.seed}`); if (!q || !o.speed || Math.hypot(q.x - o.x, q.z - o.z) > 50) continue; n++; expect((q.x - o.x) * o.dx + (q.z - o.z) * o.dz, o.craft).toBeGreaterThan(o.speed * 0.4); } expect(n).toBeGreaterThan(100); });
  it('push barges only while the river is kept open to them', () => { expect(all(0, 1).some((o) => o.craft === 'tow')).toBe(true); expect(all(0, 0).some((o) => o.craft === 'tow')).toBe(false); });
});
