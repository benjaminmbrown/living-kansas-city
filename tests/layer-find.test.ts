import { describe, expect, it } from 'vitest';
import { findLayers, type Layer } from '../web/src/live/layers.ts';
const L = (id: string, name: string, group: string, note?: string) => ({ id, name, group, note, on: false }) as unknown as Layer;
const all = [L('a', 'Tennis courts', 'Play'), L('b', 'Basketball courts', 'Play'), L('c', 'Farmers\u2019 markets', 'City life'), L('d', 'Buses', 'Moving', 'live'), L('e', 'Caf\u00e9s', 'City life')], ids = (q: string) => findLayers(all, q, (g) => (g === 'Play' ? 'Sports & play' : g)).map((l) => l.id).join('');
describe('the filter over the layers', () => {
  it('finds a layer from the start of any word in its name, whatever the case or accents', () => { expect(ids('COURT')).toBe('ab'); expect(ids('ten')).toBe('a'); expect(ids('farmers')).toBe('c'); expect(ids('cafe')).toBe('e'); });
  it('does not match the middle of a word, which would bring in unrelated layers', () => expect(ids('ball')).toBe(''));
  it('narrows with each further word, and finds a whole group by the name the city gives it', () => { expect(ids('courts bas')).toBe('b'); expect(ids('sports')).toBe('ab'); expect(ids('sports ten')).toBe('a'); });
  it('shows everything when nothing is typed', () => { expect(ids('')).toBe('abcde'); expect(ids('  & ')).toBe('abcde'); });
});
