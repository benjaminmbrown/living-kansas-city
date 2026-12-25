import { describe, expect, it } from 'vitest';
import { keepSet, MOST_SETS, readSets, setFrom, setOf, setQuery, useSet } from '../web/src/live/sets.ts';

const ls = () => [{ id: 'planes', on: true, hi: true }, { id: 'golf', on: false }, { id: 'tax-districts', on: true }];
describe('layer sets', () => {
  it('bring back exactly what was on and highlighted, also for a layer that starts off', () => {
    const a = ls(), s = setOf('  My   set ', a); expect(s).toEqual({ n: 'My set', on: ['planes', 'tax-districts'], hi: ['planes'] });
    const b = ls().map((l) => ({ ...l, on: !l.on, hi: !l.hi })); useSet(s, b); expect(setOf('x', b)).toEqual({ ...s, n: 'x' });
  });
  it('leave a layer off that came to the map after the set was saved', () => { const b = [...ls(), { id: 'new', on: true }]; useSet(setOf('a', ls()), b); expect(b[3].on).toBe(false); });
  it('replace one of the same name in place, and drop the oldest past the limit', () => {
    const s = (n: string, on: string[] = []) => ({ n, on, hi: [] }); expect(keepSet([s('Trails'), s('b')], s('trails', ['x']))).toEqual([s('trails', ['x']), s('b')]);
    const many = Array.from({ length: MOST_SETS }, (_, i) => s('s' + i)), now = keepSet(many, s('last')); expect(now.length).toBe(MOST_SETS); expect(now[0].n).toBe('s1'); expect(now.at(-1)!.n).toBe('last');
  });
  it('travel in a link, with none on told apart from no set at all', () => {
    const s = setOf('a', ls()); expect(setFrom('?v=1,2,3,4,5&' + setQuery(s))).toEqual({ on: s.on, hi: s.hi }); expect(setFrom('?' + setQuery({ on: [], hi: [] }))).toEqual({ on: [], hi: [] }); expect(setFrom('?item=x')).toBeNull();
    expect(setFrom('?layers=ok.%3Cb%3E.' + 'x'.repeat(99))).toEqual({ on: ['ok'], hi: [] });
  });
  it('ignore anything else the browser had stored', () => { expect(readSets(null)).toEqual([]); expect(readSets([1, { n: 'a' }, { n: 'b', on: ['x'], hi: [] }, { n: '', on: [], hi: [] }])).toEqual([{ n: 'b', on: ['x'], hi: [] }]); });
});
