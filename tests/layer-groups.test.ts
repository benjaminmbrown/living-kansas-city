import { describe, expect, it } from 'vitest';
import { groupState, highlightGroup, LAYERS, LINES, scenery, switchGroup, type Layer } from '../web/src/live/layers.ts';
import { haloPx } from '../web/src/live/fleet.ts';

const make = (id: string, on: boolean, more: Partial<Layer> = {}): Layer => ({ id, name: id, group: 'Play', on, icon: 'ball', color: '#fff', far: 4, ...more });

describe('all visuals at once', () => {
  it('takes in what is there to be looked at, and leaves boundaries, places and what covers the view alone', () => {
    const ls = scenery([...LAYERS, make('trees', false), make('herds', false), make('zoolife', false), make('playgrounds', false)]), ids = ls.map((l) => l.id);
    for (const id of ['trees', 'herds', 'zoolife', 'traffic', 'air']) expect(ids).toContain(id); for (const id of ['playgrounds', 'venues', 'clouds', 'radar', 'stations', 'roads']) expect(ids).not.toContain(id); expect(ls.some((l) => l.group === LINES || l.overlay)).toBe(false);
  });
});
describe('a category of layers as one', () => {
  it('turns the rest on when only some are on, so one press never hides what was showing', () => {
    const ls = [make('a', true), make('b', false)];
    switchGroup(ls); expect(ls.map((l) => l.on)).toEqual([true, true]);
    switchGroup(ls); expect(ls.map((l) => l.on)).toEqual([false, false]);
  });
  it('can be switched all off again when some of its layers only show one at a time', () => {
    // the map keeps one colouring of the ground; counting the others as off left the switch stuck on "turn all on"
    const ls = [make('line', false), make('zoning', false, { one: true }), make('use', false, { one: true })], on = () => ls.map((l) => l.on);
    switchGroup(ls); expect(on()).toEqual([true, true, false]); expect(groupState(ls)).toMatchObject({ on: 2, all: true });
    switchGroup(ls); expect(on()).toEqual([false, false, false]); expect(groupState(ls).all).toBe(false);
    ls[2].on = true; switchGroup(ls); expect(on()).toEqual([true, false, true]); // the one already showing is kept
    ls[2].on = false; expect(groupState(ls).all).toBe(false);
  });
  it('shows what it highlights, and leaves it showing when the highlight ends', () => {
    const ls = [make('a', false), make('b', true)];
    highlightGroup(ls); expect(ls.every((l) => l.on && l.hi)).toBe(true);
    highlightGroup(ls); expect(ls.map((l) => [l.on, !!l.hi])).toEqual([[true, false], [true, false]]);
  });
  it('does not touch layers with nothing to single out, but lets moving things glow', () => {
    const ls = [make('line', false, { overlay: 'x' }), make('a', false)];
    highlightGroup(ls); expect([ls[0].on, !!ls[0].hi]).toEqual([false, false]); expect(groupState(ls).hi).toBe(true);
    const moving = [make('air', false, { group: 'Moving' }), make('traffic', true, { group: 'Moving' })];
    highlightGroup(moving); expect(moving.map((l) => [l.on, !!l.hi])).toEqual([[true, true], [true, false]]); expect(groupState(moving).hi).toBe(true);
  });
  it('does not call a category highlighted once one of its layers is switched off', () => {
    const ls = [make('a', true), make('b', true)]; highlightGroup(ls); ls[1].on = false;
    expect(groupState(ls)).toMatchObject({ on: 1, all: false, hi: false });
  });
  it('draws a glow that a distant Cessna can be found by and a close airliner is not buried in', () => {
    expect(haloPx(14)).toBeGreaterThanOrEqual(40); expect(haloPx(60)).toBeGreaterThan(60 * 1.5); expect(haloPx(900)).toBeLessThan(200);
  });
});
