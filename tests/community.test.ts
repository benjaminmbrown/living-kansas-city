import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Communities, facts, pick } from '../web/src/live/community.ts';
import { label } from '../web/src/live/names.ts';

/** A click on the map asks which name is under it; the lettering itself takes no pointer events, so drags pass through. */
describe('clicking a name', () => {
  const box = { x: 100, y: 100, w: 80, h: 18, n: 'Riss Lake' };
  it('opens the name under the pointer and nothing beside it, so a building next to a name can still be clicked', () => {
    expect(pick([box], 100, 100, false)?.n).toBe('Riss Lake'); expect(pick([box], 139, 108, false)?.n).toBe('Riss Lake');
    for (const [x, y] of [[100, 111], [100, 89], [144, 100], [56, 100]]) expect(pick([box], x, y, false), `${x},${y}`).toBeNull();
  });
  it('gives a finger a target at least 40 pixels tall', () => { expect(pick([box], 100, 119, true)?.n).toBe('Riss Lake'); expect(pick([box], 100, 121, true)).toBeNull(); });
  it('takes the nearer of two names whose targets overlap', () => { expect(pick([box, { ...box, y: 130, n: 'The Wade' }], 100, 117, true)?.n).toBe('The Wade'); });
  it('leaves the lettering out of the way of the pointer: a drag or wheel that starts on a name must reach the map', () => {
    const css = readFileSync(new URL('../web/src/style.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.labels\{[^}]*pointer-events:none/); expect(css).not.toMatch(/\.lb[^{}]*\{[^}]*pointer-events:(auto|all)/);
    expect(readFileSync(new URL('../web/src/main.ts', import.meta.url), 'utf8')).toMatch(/if \(en\.rig\.wasDrag\) return;[\s\S]*labels\.hit\(/);
  });
});

describe('what a card says', () => {
  it('has no row for what is not known, and says where a number comes from', () => {
    expect(facts({})).toEqual([]); expect(facts({ h: 0, l: 0, b: 0 })).toEqual([]); expect(facts({ h: undefined, l: NaN })).toEqual([]);
    expect(facts({ l: 212 })).toEqual([['Lots', "212 lots on the county's plat"]]);
    expect(facts({ h: 214 })[0][1]).toBe('About 214 houses, counted from mapped buildings');
    expect(facts({ b: 12 }).map((r) => r[0])).toEqual(['Buildings']);
  });
  it('keeps the id a name was baked with, and offers none for a row without one', () => {
    expect(label(['Riss Lake', 0, 0, 900, 0, 'w42'], '0_0').open).toEqual({ kind: 'Subdivision', ref: ['0_0', 'w42'] });
    expect(label(['The Wade', 0, 0, 90, 1]).open).toEqual({ kind: 'Apartment or condo complex' });
  });
  it('fetches a detail file only when asked, once, and again after a failure', async () => {
    const asked: string[] = []; let down = true;
    const c = new Communities('/names', async (u) => { asked.push(u); if (down) throw new Error('503'); return u.endsWith('places.json') ? [{ n: 'Waldo', x: 0, z: 0, h: 9 }] : { w1: { h: 30 } }; });
    expect(asked).toEqual([]);
    expect(await c.detail('A', 0, 0, ['0_0', 'w1'])).toBeNull(); down = false;
    expect(await c.detail('A', 0, 0, ['0_0', 'w1'])).toEqual({ h: 30 }); await c.detail('A', 0, 0, ['0_0', 'w1']);
    expect(asked).toEqual(['/names/d/0_0.json', '/names/d/0_0.json']);
    // a neighborhood is matched by name and ground, so a namesake across the city does not lend it its details
    expect(await c.detail('Waldo', 50, 50)).toMatchObject({ h: 9 }); expect(await c.detail('Waldo', 5000, 0)).toBeNull(); expect(await c.detail('Volker', 0, 0)).toBeNull();
  });
});
