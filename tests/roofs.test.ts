import { describe, expect, it } from 'vitest';
import { FLATS, SHINGLES, type Cover } from '../web/src/engine/buildings.ts';

const light = ([, r, g, b]: Cover) => .2126 * r + .7152 * g + .0722 * b;
const share = (list: Cover[], yes: (c: Cover) => boolean) => list.filter(yes).reduce((n, c) => n + c[0], 0);
const mean = (list: Cover[], of: (c: Cover) => number) => list.reduce((n, c) => n + c[0] * of(c), 0);

// Aerial photos show dark roofs among the light ones on most blocks; the map once had one pale beige for nearly all.
describe.each([['shingles', SHINGLES], ['flats', FLATS]])('%s', (_, list) => {
  it('covers every building once', () => expect(share(list, () => true)).toBeCloseTo(1, 6));
  it('has some truly dark roofs, but not many', () => { const dark = share(list, (c) => light(c) < .22); expect(dark).toBeGreaterThan(.08); expect(dark).toBeLessThan(.25); });
  it('goes from dark to light, so a dark house has no pale flat part', () => { for (let i = 1; i < list.length; i++) expect(light(list[i]) - light(list[i - 1])).toBeGreaterThan(-.03); });
  it('is close to gray taken together', () => expect(mean(list, (c) => c[1] - c[3])).toBeLessThan(.03));
});
it('keeps houses on average as light as they were, and flat roofs lighter than shingles', () => { expect(mean(SHINGLES, light)).toBeGreaterThan(.28); expect(mean(SHINGLES, light)).toBeLessThan(.35); expect(mean(FLATS, light)).toBeGreaterThan(mean(SHINGLES, light) + .08); });
