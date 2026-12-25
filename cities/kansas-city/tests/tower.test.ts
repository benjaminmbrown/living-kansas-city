import { describe, expect, it } from 'vitest';
import { CITY } from '../../../shared/city.ts';
import { ANTENNA, WIRE, beacons, colour, flash, half, members, reach, strobe } from '../../../web/src/live/towers.ts';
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
  it('has the lights the FAA lists for it: white strobes day and night, at three levels and near the tip, one in view from any side', () => {
    expect(colour(t, false)).toBe('white'); expect(colour(t, true)).toBe('white'); const b = beacons(t), levels = [...new Set(b.map((p) => p[1]))]; expect(levels.length).toBe(4); expect(t.height - b[0][1]).toBeLessThan(12.2);
    for (const h of levels) for (let a = 0; a < 360; a += 5) { const d = [Math.sin((a * Math.PI) / 180), Math.cos((a * Math.PI) / 180)]; expect(b.some((p) => p[1] === h && p[0] * d[0] + p[2] * d[1] >= -1e-6)).toBe(true); }
  });
  it('winks 40 times a minute, each a short flash, and red beacons go 30 times a minute', () => {
    const count = (f: (s: number) => number) => { let n = 0, lit = 0, was = 0; for (let i = 0; i < 60000; i++) { const v = f(i / 1000); if (v > 0.5 && was <= 0.5) n++; if (v > 0) lit++; was = v; } return [n, lit / 60000]; };
    const [w, on] = count(strobe), [r, red] = count((s) => flash(s, 30)); expect(w).toBe(40); expect(on).toBeLessThan(0.2); expect(r).toBe(30); expect(red).toBeLessThan(0.7);
  });
  it('is dull painted steel under plain light, not a colour that shines: only the beacons are bright red', () => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(t.paint.slice(i, i + 2), 16)); expect(r).toBeLessThan(110); expect(r - Math.min(g, b)).toBeLessThan(60);
    const f = [1, 3, 5].map((i) => parseInt(t.flood!.slice(i, i + 2), 16)); expect(Math.max(...f) - Math.min(...f)).toBeLessThan(50);
    expect(reach(t, 80)).toBeGreaterThan(reach(t, 140) * 2); // light falls off above each deck's lamps
  });
});
describe('the two guyed masts', () => {
  for (const [name, feet] of [['KPXE Tower', 1158], ['KLRX Tower', 1168]] as const) it(`${name}: ${feet} feet, white by day and red at night, wires on three sides down to the ground`, () => {
    const m = CITY.towers!.find((x) => x.name === name)!, all = members(m); expect(m.height / 0.3048).toBeCloseTo(feet, -1); expect(Math.max(...all.map((x) => x.b[1]))).toBeCloseTo(m.height, 0); expect(colour(m, false)).toBe('white'); expect(colour(m, true)).toBe('red');
    const feetOf = all.filter((x) => x.k === WIRE && Math.abs(x.b[1]) < 0.01).map((x) => ((Math.atan2(x.b[0], -x.b[2]) * 180) / Math.PI + 360) % 360), sides = [...new Set(feetOf.map((a) => Math.round(a)))].sort((a, b) => a - b); expect(sides.length).toBe(3); for (let i = 0; i < 3; i++) expect(Math.abs(((sides[(i + 1) % 3] - sides[i] + 360) % 360) - 120)).toBeLessThan(3);
  });
});
describe('the night', () => {
  const season = { leaf: 0, autumn: 0, spring: 0, grass: 1, snow: 0, wet: 0 }, sky = (iso: string) => { applySky(Date.parse(iso), { cloud: 0.1 }, season); return U.uSkyCol.value.y as number; };
  it('is darker here than the usual, and the day is not', () => { expect(sky('2026-12-25T06:00:00Z')).toBeLessThan(0.021 * 0.6); expect(sky('2026-12-24T18:30:00Z')).toBeGreaterThan(0.4); });
});
