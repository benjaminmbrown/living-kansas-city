import { describe, expect, it } from 'vitest';
import { away, own, shows, spread } from '../web/src/live/fadein.ts';
describe('pins', () => {
  it('on the horizon of a slanting view are far off, though the view looks at something near', () => {
    expect(shows(0.4 * away(500, 420), 2)).toBe(1); expect(shows(0.4 * away(6000, 420), 2)).toBe(0); // the same kind of place, here and six kilometres on
    expect(shows(0.4 * away(9000, 420), 90)).toBe(0); expect(shows(0.4 * away(9000, 420), Infinity)).toBe(1); // beyond the last only what the visitor had highlighted
    for (const d of [9000, 14000, 20000]) expect(away(d, 9000)).toBe(1); // from above everything in the picture is about as far
  });
  const ids = Array.from({ length: 1000 }, (_, i) => `kc-parks:${i}`);
  it('of a layer come a few at a time as you zoom in, not in one sheet', () => { const on = (mpp: number) => ids.filter((i) => shows(mpp, spread(4, own(i))) > 0).length; let most = 0; for (let m = 6; m > 1; m *= 0.95) most = Math.max(most, on(m * 0.95) - on(m)); expect(most).toBeLessThan(120); expect(on(5.4)).toBe(0); expect(on(1.9)).toBe(1000); });
  it('keep their own height of the eye, or they would flicker', () => { expect(own('a:1')).toBe(own('a:1')); expect(own('a:1')).not.toBe(own('a:2')); });
  it('that are lit up show from any height', () => { expect(shows(900, Infinity)).toBe(1); });
});
