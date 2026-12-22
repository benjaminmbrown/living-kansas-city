import { describe, expect, it } from 'vitest';
import { listed, type Listed } from '../web/src/ui/list.ts';

const at = (id: string, name: string, x: number, sub = ''): Listed => ({ id, name, sub, x, z: 0 });
const all = [at('a', 'Loose Park tennis courts', 900), at('b', 'Tennis courts', 100, 'Harmony Middle School'), at('c', 'Swope Park tennis courts', 500)];
const names = (q: string, x = 0, n?: number) => listed(all, q, { x, z: 0 }, n).rows.map((r) => r.id).join('');

describe('the list of a layer', () => {
  it('starts with what is nearest to the view, so it changes as the map moves', () => { expect(names('')).toBe('bca'); expect(names('', 1000)).toBe('acb'); });
  it('narrows by name or by the place it is in', () => { expect(names('swope')).toBe('c'); expect(names('harmony')).toBe('b'); expect(names('golf')).toBe(''); });
  it('says how many there are when it does not show them all', () => { const r = listed(all, '', { x: 0, z: 0 }, 2); expect([r.rows.length, r.total]).toEqual([2, 3]); });
});
