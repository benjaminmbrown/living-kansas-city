import { describe, expect, it } from 'vitest';
import { matcher } from '../web/src/ui/match.ts';

// "W 119th" answered "No match" on the live site, because the map writes streets out in full.
describe('search', () => {
  it('finds a street typed the short way', () => {
    for (const q of ['w 119th', 'W. 119th St', '119th st', 'west 119th st']) expect(matcher(q)('West 119th Street'), q).toBeGreaterThan(1);
    expect(matcher('ward pkwy')('Ward Parkway')).toBe(5); expect(matcher('st francis st')('South Saint Francis Street')).toBe(2);
  });
  it('keeps to the direction and number typed', () => { const m = matcher('w 119th'); expect(m('East 119th Street')).toBe(0); expect(m('West 11th Street')).toBe(0); });
  it('does not shorten a single word, which would match half the map', () => { expect(matcher('north')('Nall Avenue')).toBe(0); expect(matcher('street')('Stadium Drive')).toBe(0); });
  it('still ranks the same name first, then a start, then a word, then anything', () => {
    const m = matcher('union'); expect(['Union', 'Union Station', 'The Union', 'Reunion Hall', 'Loose Park'].map(m)).toEqual([5, 3, 2, 1, 0]);
  });
});
