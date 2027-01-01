import { expect, it } from 'vitest';
import { World } from '../web/src/live/world.ts';

/** A tour starts by letting go of what was chosen. With nothing chosen that had all the city's markers found anew, just as the flight began: 0.6 s of work on a phone. */
it('finds the markers anew when another one is chosen or the last one let go, and not when nothing changes', () => {
  const w = Object.assign(Object.create(World.prototype), { selected: null, dirty: false, soon: false }), asked = (id: string | null) => { w.dirty = w.soon = false; w.choose(id); return [w.selected, w.dirty, w.soon]; };
  expect(asked(null)).toEqual([null, false, false]); expect(asked('a')).toEqual(['a', true, true]); expect(asked('a')).toEqual(['a', false, false]); expect(asked('b')).toEqual(['b', true, true]); expect(asked(null)).toEqual([null, true, true]);
});

/** The map opens with a flight, and the places of the city come in the middle of it. */
it('makes the marks of a city that has just come in during a flight, and leaves ordinary news until after it', () => {
  const due = (had: number, size: number, flying: boolean, soon = false) => Object.assign(Object.create(World.prototype), { soon, order: [1], had, en: { rig: { flying } }, live: { entities: { size } } }).due();
  expect(due(6, 17684, true)).toBe(true); expect(due(17684, 17690, true)).toBe(false); expect(due(17684, 17690, false)).toBe(true); expect(due(17684, 17684, true, true)).toBe(true);
});
