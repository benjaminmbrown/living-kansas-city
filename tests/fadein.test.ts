import { describe, expect, it } from 'vitest';
import { own, shows, spread } from '../web/src/live/fadein.ts';
describe('pins', () => {
  const ids = Array.from({ length: 1000 }, (_, i) => `kc-parks:${i}`);
  it('of a layer come a few at a time as you zoom in, not in one sheet', () => { const on = (mpp: number) => ids.filter((i) => shows(mpp, spread(4, own(i))) > 0).length; let most = 0; for (let m = 6; m > 1; m *= 0.95) most = Math.max(most, on(m * 0.95) - on(m)); expect(most).toBeLessThan(120); expect(on(5.4)).toBe(0); expect(on(1.9)).toBe(1000); });
  it('keep their own height of the eye, or they would flicker', () => { expect(own('a:1')).toBe(own('a:1')); expect(own('a:1')).not.toBe(own('a:2')); });
  it('that are lit up show from any height', () => { expect(shows(900, Infinity)).toBe(1); });
});
