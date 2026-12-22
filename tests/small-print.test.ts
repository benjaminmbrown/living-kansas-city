import { describe, expect, it } from 'vitest';
import { check, CITY, featuredRel, policies } from '../shared/city.ts';

/** A paid link that is not marked as one misleads search engines, and a policy link that is wrong is worse than none. */
describe('policy links in About', () => {
  const P = 'https://city.example/privacy.html', T = 'https://city.example/terms.html';
  it('shows the pages a city names, and nothing for those it does not', () => {
    expect(policies({ text: { privacy: P, terms: T } })).toEqual([['Privacy policy', P], ['Terms of use', T]]);
    expect(policies({ text: { terms: T } })).toEqual([['Terms of use', T]]); expect(policies({ text: {} })).toEqual([]); expect(policies({})).toEqual([]);
  });
  it('takes only https addresses for the terms', () => {
    const c = (terms: unknown) => () => check({ ...CITY, text: { ...CITY.text, terms } }, CITY.id);
    expect(c(T)).not.toThrow(); expect(c(undefined)).not.toThrow(); for (const t of ['http://city.example/t', 'javascript:alert(1)', '/terms.html', '']) expect(c(t)).toThrow(/text\.terms/);
  });
});
describe('featured links', () => {
  it('are marked sponsored only when the entry says so', () => { expect(featuredRel({ sponsored: true })).toBe('sponsored noopener'); expect(featuredRel({})).toBe('noopener'); expect(featuredRel({ sponsored: false })).toBe('noopener'); });
  it('refuse a "sponsored" that is not true or false, so a typo cannot hide a paid link', () => {
    const c = (sponsored: unknown) => () => check({ ...CITY, featured: { name: 'A', url: 'https://a.example', sponsored } }, CITY.id);
    expect(c(true)).not.toThrow(); expect(c('yes')).toThrow(/sponsored/);
  });
});
