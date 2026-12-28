import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const c = JSON.parse(readFileSync(new URL('../city.json', import.meta.url), 'utf8')), S = c.showcase as { name: string; lat: number; lon: number; dist: number }[];
describe('the stops of the full screen tour', () => {
  it('are many, each once, on the map, and each says which city it is in', () => { expect(S.length).toBeGreaterThan(25); expect(new Set(S.map((s) => s.name)).size).toBe(S.length); for (const s of S) { expect(s.name).toMatch(/, (MO|KS)$/); expect(s.lat).toBeGreaterThan(c.bounds.south); expect(s.lat).toBeLessThan(c.bounds.north); expect(s.lon).toBeGreaterThan(c.bounds.west); expect(s.lon).toBeLessThan(c.bounds.east); } });
  it('have towers, monuments, amusement parks and the arboretum', () => { for (const n of ['Tower', 'Memorial', 'Worlds of Fun', 'Arboretum']) expect(S.some((s) => s.name.includes(n)), n).toBe(true); });
});
