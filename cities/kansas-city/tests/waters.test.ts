import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { toX, toZ } from '../../../shared/geo.ts';
import { away, kindOf, lettering, line, rounded, Waters, type Water } from '../../../web/src/live/waters.ts';

const dir = new URL('../static/waters/', import.meta.url), read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const flat = { height: () => 0 }, open = async () => { const w = new Waters('', flat, () => {}, async (u) => read(u.slice(1))); await w.load(); return w; };
const at = (lat: number, lon: number): [number, number] => [toX(lon), toZ(lat)];

describe('rivers and creeks', () => {
  it('are where people know them to be', async () => {
    const w = await open(), near = (name: string, lat: number, lon: number) => Math.min(...w.named.filter((q) => q.name === name).flatMap((q) => q.lines.map((l) => away(l, ...at(lat, lon), 3000))));
    expect(near('Brush Creek', 39.0405, -94.5870), 'Brush Creek at the Plaza').toBeLessThan(150);
    expect(near('Missouri River', 39.1118, -94.5895), 'Missouri River by the Broadway bridge').toBeLessThan(150);
    expect(near('Brush Creek', 39.3, -94.9)).toBe(Infinity);
  });
  it('keeps creeks that share a name apart, so that a click lights one and not every Rock Creek in the region', async () => {
    const rocks = (await open()).named.filter((q) => q.name === 'Rock Creek'); expect(rocks.length).toBeGreaterThan(1); expect(new Set(rocks.map((q) => q.id)).size).toBe(rocks.length);
  });
  it('does not draw twice what the tiles hold, but still lets it be clicked', async () => { const mo = (await open()).named.find((q) => q.name === 'Missouri River')!; expect(mo.lines.some((l) => l.hidden && l.w > 150)).toBe(true); expect(mo.lines.some((l) => !l.hidden && l.q.length > 50)).toBe(false); });
  it('names some water close up, gives every named one a place for its name, and ships every square it lists', () => {
    const d = read('named.json'); for (const [name, , miles, spots, , segs] of d.waters) { expect(spots.length, name).toBeGreaterThan(0); expect(segs.length, name).toBeGreaterThan(0); expect(miles).toBeGreaterThan(0); }
    expect(readdirSync(dir).filter((f) => /^-?\d+_-?\d+\.json$/.test(f)).map((f) => f.slice(0, -5)).sort()).toEqual([...read('meta.json').cells].sort());
  });
  it('is called what its name says, since creeks are often mapped as rivers', () => { expect(kindOf('Mill Creek', 'river')).toBe('Creek'); expect(kindOf('Blue River', 'stream')).toBe('River'); expect(kindOf('Dyke Branch', 'stream')).toBe('Creek'); expect(kindOf('', 'canal')).toBe('Canal'); });
  it('thins the names of a long river as the view draws back, down to one', () => {
    const w = { id: 'n0', name: 'Long River', kind: 'River', miles: 90, spots: Array.from({ length: 33 }, (_, i) => [i * 3000, 0]), lines: [], asOf: '' } as unknown as Water, shown = (mpp: number) => lettering(w).filter((p) => mpp <= p.hi).length;
    expect(shown(1)).toBe(33); expect(shown(10)).toBeLessThan(12); expect(shown(58)).toBeLessThanOrEqual(3); expect(shown(58)).toBeGreaterThan(0);
  });
  it('rounds a sharp bend without moving the ends or straying from the line', () => {
    const q: [number, number][] = [[0, 0], [100, 0], [100, 100]], r = rounded(q), l = line([0, 0, 0, 0, 100, 0, 0, 100]); expect(r.length).toBeGreaterThan(5); expect(r[0]).toEqual([0, 0]); expect(r.at(-1)).toEqual([100, 100]);
    for (const [x, z] of r) expect(away(l, x, z, 50)).toBeLessThan(20); expect(rounded([[0, 0], [50, 1], [100, 0]])).toHaveLength(3);
  });
  it('reads a segment back into points', () => { const l = line([8, 0, 10, 20, 5, -5, 5, 5]); expect(l.q).toEqual([[10, 20], [15, 15], [20, 20]]); expect(l.box).toEqual([10, 15, 20, 20]); expect(away(l, 15, 12, 5)).toBeCloseTo(0); expect(away(l, 15, 100, 5)).toBe(Infinity); });
});
