import { describe, expect, it } from 'vitest';
import { nearest, powerNet, railName, railNet, RAILS, railRows, voltColor, VOLTS, type RailFile } from '../web/src/live/network.ts';

/** Tracks and power lines are drawn as networks at every zoom. If a line lost its place, its voltage or its kind, one would follow the wrong line across the map. */
const rails: RailFile = { asOf: '2026-12-17', ops: ['Some Railway'], names: ['River Subdivision'], lines: [[2, -1, -1, 0, [3900000, -9450000, 100, 0]], [0, 0, 0, 40, [3900000, -9400000, 100, 0, 0, 200]]] };
describe('networks', () => {
  it('unpacks a track from its differences, and keeps its number in the file', () => {
    const n = railNet(rails, (lon) => lon * 1000, (lat) => -lat * 1000); expect(n[1].id).toBe(1);
    expect(n[1].q.map((p) => p.map(Math.round))).toEqual([[-94000, -39000, 0], [-94000, -39001, 0], [-93998, -39001, 0]]);
    expect([n[0].minor, n[1].minor]).toEqual([true, false]);
  });
  it('says so when nobody recorded who runs a track, and does not invent a speed', () => {
    expect(railName(rails, 0)).toBe('Yard, siding or spur track'); expect(railName(rails, 1)).toBe('River Subdivision');
    expect(railRows(rails, 0, false)).toContainEqual(['Run by', 'Not recorded']); expect(railRows(rails, 0, false).some(([k]) => k === 'Top speed')).toBe(false);
    expect(railRows(rails, 1, false)).toContainEqual(['Top speed', '40 miles an hour']);
  });
  it('colours a line by its voltage, and one without a voltage apart from the small ones', () => {
    expect(new Set([345, 161, 115, 69, 0].map(voltColor)).size).toBe(VOLTS.length); expect(voltColor(138)).toBe(voltColor(115)); expect(voltColor(12)).toBe(voltColor(69));
  });
  it('never gives train tracks a colour like that of a power line, as both are shown together', () => {
    const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), apart = (a: string, b: string) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
    for (const [c, kind] of RAILS) for (const [, v, volts] of VOLTS) expect(apart(c, v), `${kind} and ${volts}`).toBeGreaterThan(60);
    for (const [i, [a]] of RAILS.entries()) for (const [b] of RAILS.slice(i + 1)) expect(apart(a, b)).toBeGreaterThan(60);
  });
  it('follows the supports of a power line in order', () => {
    const [l] = powerNet({ ops: [], s: [0, 0, 200, 1, 0, 50, 5, 200, 1, 0, 100, 0, 300, 1, 0], lines: [[161, 1, -1, 0, [2, 0, 1]]] } as any);
    expect(l.q).toEqual([[100, 0, 24], [0, 0, 16], [50, 5, 16]]);
  });
  it('finds the line nearest to a spot, between its points too, and none that is too far', () => {
    const l = [{ id: 7, q: [[0, 0, 0], [1000, 0, 0]], color: '#ffffff', minor: false }, { id: 8, q: [[0, 50, 0], [1000, 50, 0]], color: '#ffffff', minor: false }] as any;
    expect(nearest(l, 500, 10, 30)?.line.id).toBe(7); expect(nearest(l, 900, 40, 30)).toMatchObject({ line: { id: 8 }, at: 1 }); expect(nearest(l, 500, 120, 30)).toBeNull();
  });
});
