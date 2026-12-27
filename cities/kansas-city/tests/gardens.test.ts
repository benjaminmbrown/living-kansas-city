import { describe, expect, it } from 'vitest';
import { load, toEntity } from '../adapters/culture/gardens.ts';
import { toEntity as trail, walks } from '../adapters/culture/trails.ts';

const d = load(), w = walks(), far = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 86600), props = (n: string) => toEntity(d.places.find((p) => p.name === n)!, d.asOf)!.props as any;
describe('kc-gardens', () => {
  it('has each number of the city\'s garden map once, so that a visitor can use the two together; 32 is the sculpture trail', () => {
    expect(d.places.flatMap((p) => (p.mark ? [+p.mark] : [])).sort((a, b) => a - b)).toEqual(Array.from({ length: 31 }, (_, i) => i + 1)); expect(w.trails.some((t) => t.name === 'International Sculpture Garden Trail')).toBe(true); expect(new Set(d.places.map((p) => p.id)).size).toBe(d.places.length);
  });
  it('says which places stand only about where they are, and that a card can go out of date', () => {
    expect(props('Kopperman Garden').position).toMatch(/^Approximate/); expect(props('LongHouse Visitor Center').position).toBeUndefined(); expect(props('LongHouse Visitor Center').path.length).toBeGreaterThan(20);
    for (const p of d.places) { const q = toEntity(p, d.asOf)!.props as any; expect(q.lastUpdated).toBe('December 27, 2026'); expect(q.url).toMatch(/^https:\/\/arboretum\.opkansas\.gov\//); expect(JSON.stringify(q), 'hours and prices change; the page it links has them').not.toMatch(/\$\d|\d ?[ap]\.?m\b/i); }
  });
  it('keeps every place inside the grounds', () => { for (const p of d.places) expect(far([p.lat, p.lon], [38.7975, -94.6925]), p.name).toBeLessThan(1300); });
  it('draws the eight trails the city lists, near the length it gives, and the prairie loop closes', () => {
    const city: Record<string, number> = { 'International Sculpture Garden Trail': 0.5, 'Cottonwood Trail': 0.3, 'West Trail': 1.3, 'Bluff Loop': 1.2, 'Rocky Ridge Trail': 1, 'Whitetail Pass': 1.3, "Karen's Path": 0.3, 'Prairie Loop': 2.5 };
    for (const [n, mi] of Object.entries(city)) { const t = w.trails.find((x) => x.name === n)!, m = t.metres! / 1609.344; expect(m / mi, n).toBeGreaterThan(0.65); expect(m / mi, n).toBeLessThan(1.35); const p = trail(t, w.asOf)!.props as any; expect(p.type).toBe('Walking trail'); expect(!!p.parkSays, n).toBe(Math.abs(m - mi) > 0.1); }
    const loop = w.trails.find((t) => t.name === 'Prairie Loop')!.paths!; expect(loop).toHaveLength(1); expect(far(loop[0][0], loop[0].at(-1)!)).toBeLessThan(5);
  });
});
