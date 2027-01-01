import { expect, it } from 'vitest';
import { World } from '../web/src/live/world.ts';

/** A tour starts by letting go of what was chosen. With nothing chosen that had all the city's markers found anew, just as the flight began: 0.6 s of work on a phone. */
it('finds the markers anew when another one is chosen or the last one let go, and not when nothing changes', () => {
  const w = Object.assign(Object.create(World.prototype), { selected: null, dirty: false, soon: false }), asked = (id: string | null) => { w.dirty = w.soon = false; w.choose(id); return [w.selected, w.dirty, w.soon]; };
  expect(asked(null)).toEqual([null, false, false]); expect(asked('a')).toEqual(['a', true, true]); expect(asked('a')).toEqual(['a', false, false]); expect(asked('b')).toEqual(['b', true, true]); expect(asked(null)).toEqual([null, true, true]);
});
