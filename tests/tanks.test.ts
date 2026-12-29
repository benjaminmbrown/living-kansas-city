import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { outline, reach, shape, type Shape, type Tank } from '../web/src/live/tanks.ts';

const tank = (s: Shape, height = 40, r = 8): Tank => ({ id: 'a', name: 'Water tower', kind: 'Water tower', lat: 39, lon: -94.5, height, r, shape: s, paint: '#dddddd', rows: [], asOf: '2026-12-25' });
const path = new URL(`../cities/${CITY.id}/static${CITY.tanks ?? '/none'}`, import.meta.url), all: Tank[] = CITY.tanks && existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')).tanks : [];
describe('a water tower', () => {
  it.each(['legs', 'column', 'wide', 'ground', 'bin', 'flat'] as const)('on %s is as tall and as wide as it was measured, and rises without a break', (s) => {
    for (const [h, r] of [[40, 8], [58, 18], [17, 9.6], [39, 4.3]]) { const o = outline(tank(s, h, r)); expect(Math.max(...o.map((q) => q[1]))).toBeCloseTo(h, 3); expect(Math.max(...o.map((q) => q[0]))).toBeCloseTo(r, 3); for (let i = 1; i < o.length; i++) expect(o[i][1]).toBeGreaterThanOrEqual(o[i - 1][1] - 1e-6); expect(shape(tank(s, h, r)).p.every(Number.isFinite)).toBe(true); }
  });
  it('is wide where the tank is and slim below, so that a click beside a column is not a click on it', () => { const t = tank('column'); expect(reach(t, 34)).toBeGreaterThan(7); expect(reach(t, 15)).toBeLessThan(3); });
});
const vpath = new URL(`../cities/${CITY.id}/static${CITY.vats ?? '/none'}`, import.meta.url), vats: Tank[] = CITY.vats && existsSync(vpath) ? JSON.parse(readFileSync(vpath, 'utf8')).tanks : [];
describe('a silo', () => { it('has upright walls to its eaves and a cone above, not a dome from the ground', () => { const o = outline({ ...tank('bin', 20, 4), eave: 15 }); expect(o[1]).toEqual([4, 15]); expect(o[o.length - 1]).toEqual([0, 20]); expect(reach({ ...tank('bin', 20, 4), eave: 15 }, 10)).toBe(4); }); });
describe('a chimney', () => { it('gets narrower on the way up and is open at the top', () => { const o = outline(tank('stack', 50, 3)); expect(o[0]).toEqual([3, 0]); expect(o[1][0]).toBeLessThan(2.5); expect(Math.max(...o.map((q) => q[1]))).toBe(50); expect(o[o.length - 1][1]).toBeLessThan(50); expect(o[o.length - 1][0]).toBeGreaterThan(0); }); });
describe.runIf(vats.length)('the silos and tanks of this city', () => {
  it('stand clear of the water towers, once each, with walls no higher than the top', () => {
    const near = (a: Tank, b: Tank) => Math.hypot((a.lat - b.lat) * 111000, (a.lon - b.lon) * 86500);
    for (const t of vats) { if (t.shape === 'stack') { expect(t.over, t.id).toBeLessThan(12); expect(t.r, t.id).toBeLessThanOrEqual(t.height * 0.3); expect(t.r, t.id).toBeLessThan(9); expect(t.height, t.id).toBeGreaterThan(8); expect(t.height, t.id).toBeLessThan(260); continue; } expect(t.eave!, t.id).toBeLessThanOrEqual(t.height); expect(t.eave!, t.id).toBeGreaterThan(1); expect(t.height, t.id).toBeLessThan(90); expect(all.some((w) => near(t, w) < w.r), t.id).toBe(false); }
    for (let i = 0; i < vats.length; i++) for (let j = 0; j < i; j++) expect(near(vats[i], vats[j]), `${vats[i].id} ${vats[j].id}`).toBeGreaterThan(0.5 * Math.max(vats[i].r, vats[j].r));
  });
});
describe.runIf(all.length)('the water towers of this city', () => {
  it('stand once each inside the map, at sizes water towers have, and each says how sure its shape is', () => {
    const b = CITY.bounds; for (const t of all) { expect(t.lat > b.south && t.lat < b.north && t.lon > b.west && t.lon < b.east, t.id).toBe(true); expect(t.height, t.id).toBeGreaterThan(14); expect(t.height, t.id).toBeLessThan(75); expect(t.r, t.id).toBeGreaterThanOrEqual(4); expect(t.r, t.id).toBeLessThan(22); expect(t.rows.some((r) => r[0] === 'Drawn' && /approximate/.test(r[1]))).toBe(true); }
    for (let i = 0; i < all.length; i++) for (let j = 0; j < i; j++) expect(Math.hypot((all[i].lat - all[j].lat) * 111000, (all[i].lon - all[j].lon) * 86500), `${all[i].id} ${all[j].id}`).toBeGreaterThan(all[i].r + all[j].r);
  });
});
