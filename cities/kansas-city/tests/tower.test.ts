import { describe, expect, it } from 'vitest';
import { CITY } from '../../../shared/city.ts';
import { ANTENNA, beacons, flash, half, members, reach } from '../../../web/src/live/towers.ts';
import { applySky } from '../../../web/src/engine/sky.ts';
import { U } from '../../../web/src/engine/env.ts';

const t = CITY.towers![0], M = members(t);
describe('the KCTV tower', () => {
  it('has the width the USGS laser survey measured at each height, within a metre', () => {
    for (const [h, w] of [[45, 13.7], [75, 12.2], [105, 10.3], [135, 8.9], [165, 7.2], [195, 5.9], [225, 4.3], [255, 2.5], [285, 1.1]]) expect(Math.abs(half(t, h) - w), `at ${h} m`).toBeLessThan(1);
  });
  it('reaches 1,042 feet, and only its antenna rises above the steel', () => {
    const own = M.filter((m) => Math.abs(m.a[0]) < 20); expect(Math.max(...own.map((m) => m.b[1])) / 0.3048).toBeCloseTo(1042, 0);
    for (const m of own) if (Math.max(m.a[1], m.b[1]) > t.height - t.antenna + 2) expect(m.k).toBe(ANTENNA);
  });
  it('has five beacons at three levels, and from any side at least one at each level is not behind the tower', () => {
    const b = beacons(t), levels = [...new Set(b.map((p) => p[1]))]; expect(b.length).toBe(5); expect(levels.length).toBe(3);
    for (const h of levels) for (let a = 0; a < 360; a += 5) { const d = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)]; expect(b.some((p) => p[1] === h && p[0] * d[0] + p[2] * d[1] >= -1e-6)).toBe(true); }
  });
  it('flashes 30 times a minute, dark between flashes, as the federal rules say', () => {
    let n = 0, dark = 0, was = 0; for (let i = 0; i < 6000; i++) { const v = flash(i / 100, t.beacons!.perMinute); if (v > 0.5 && was <= 0.5) n++; if (v === 0) dark++; was = v; } expect(n).toBe(30); expect(dark / 6000).toBeGreaterThan(0.3);
  });
  it('is dull painted steel under plain light, not a colour that shines: only the beacons are bright red', () => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(t.paint.slice(i, i + 2), 16)); expect(r).toBeLessThan(110); expect(r - Math.min(g, b)).toBeLessThan(60);
    const f = [1, 3, 5].map((i) => parseInt(t.flood!.slice(i, i + 2), 16)); expect(Math.max(...f) - Math.min(...f)).toBeLessThan(50);
    expect(reach(t, 80)).toBeGreaterThan(reach(t, 140) * 2); // light falls off above each deck's lamps
  });
});
describe('the night', () => {
  const season = { leaf: 0, autumn: 0, spring: 0, grass: 1, snow: 0, wet: 0 }, sky = (iso: string) => { applySky(Date.parse(iso), { cloud: 0.1 }, season); return U.uSkyCol.value.y as number; };
  it('is darker here than the usual, and the day is not', () => { expect(sky('2026-12-25T06:00:00Z')).toBeLessThan(0.021 * 0.6); expect(sky('2026-12-24T18:30:00Z')).toBeGreaterThan(0.4); });
});
