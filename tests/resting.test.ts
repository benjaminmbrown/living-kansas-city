import { expect, it } from 'vitest';
import { resting } from '../web/src/engine/engine.ts';

it('rests only behind another window that has the keyboard, and wakes when the map is touched', () => {
  expect(resting(false, 60_000)).toBe(true); expect(resting(true, 60_000)).toBe(false); // looked at without a hand on it, as in the tour
  expect(resting(false, 100)).toBe(false); // scrolled over without a click
});
