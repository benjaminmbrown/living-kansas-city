import { describe, expect, it } from 'vitest';
import { load, toEntity } from '../adapters/culture/art.ts';

const d = load(), props = (n: string) => toEntity(d.works.find((w) => w.name === n)!, d.asOf)!.props as any;
describe('kc-art', () => {
  it('names the artist and the place of a work that everybody knows, and all four Shuttlecocks stay apart', () => {
    expect(props('The Thinker')).toMatchObject({ artist: 'Auguste Rodin', type: 'Sculpture' }); expect(props('The Thinker').at).toMatch(/Kansas City, Missouri$/); expect(d.works.filter((w) => w.name === 'Shuttlecocks')).toHaveLength(4);
  });
  it('never puts an unnamed statue of an unnamed place on the map: it may stand in somebody\'s yard', () => { for (const w of d.works) if (w.unnamed) { expect(w.name).toMatch(/ at \S/); expect(toEntity(w, d.asOf)!.props.note).toMatch(/no name/); } });
  it('shows no picture of a work, says when the facts were read, and links only to web pages', () => {
    for (const w of d.works) { const p = toEntity(w, d.asOf)!.props as any; expect(p.image).toBeUndefined(); expect(p.lastUpdated).toBe('December 19, 2026'); if (p.url) expect(p.url).toMatch(/^https?:\/\//); if (p.year) expect(p.year).toMatch(/^\d{4}$/); expect(p.at).toMatch(/, (Missouri|Kansas)$/); }
    expect(new Set(d.works.map((w) => w.id)).size).toBe(d.works.length);
  });
});
