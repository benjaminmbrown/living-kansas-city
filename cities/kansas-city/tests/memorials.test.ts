import { describe, expect, it } from 'vitest';
import { load, toEntity } from '../adapters/culture/memorials.ts';

const d = load(), cards = d.places.map((r) => toEntity(r, d.asOf)!);
describe('kc-memorials', () => {
  it('finds the memorials that people look for, in the right town', () => { const at = (n: string) => (cards.find((c) => c.label === n)?.props as any)?.at; expect(at('Pioneer Mother')).toMatch(/Kansas City, Missouri$/); expect(at('Independence Veterans Memorial')).toMatch(/Independence, Missouri$/); });
  it('holds no grave and nothing by a roadside: those are for the families', () => { for (const c of cards) expect(`${c.label} ${(c.props as any).type}`).not.toMatch(/mausoleum|tomb|grave|roadside|accident|in loving memory/i); });
  it('says when the map does not tell what a marker is about', () => { const bare = d.places.filter((r) => r.bare); expect(bare.length).toBeGreaterThan(0); for (const r of bare) { expect(r.name).toMatch(/^Historical marker/); expect((toEntity(r, d.asOf)!.props as any).note).toMatch(/does not say/); } });
  it('says when the facts were read, copies no inscription and links only to web pages', () => { for (const c of cards) { const p = c.props as any; expect(p.lastUpdated).toBe('December 19, 2026'); expect(p.inscription).toBeUndefined(); expect(p.at).toMatch(/, (Missouri|Kansas)$/); if (p.url) expect(p.url).toMatch(/^https?:\/\//); } expect(new Set(d.places.map((r) => r.id)).size).toBe(d.places.length); });
});
