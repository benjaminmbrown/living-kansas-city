import { describe, expect, it } from 'vitest';
import { sections } from '../web/src/live/layers.ts';

describe('sections of the layers panel', () => {
  for (const folded of [true, false]) it(`start ${folded ? 'closed' : 'open'} and keep what a visitor did`, () => {
    const s = sections(folded); let kept: string[] = []; expect(s.open(kept, 'Nature')).toBe(!folded);
    kept = s.keep(kept, 'Nature', folded); expect(s.open(kept, 'Nature')).toBe(folded); expect(s.open(kept, 'Fun')).toBe(!folded); expect(s.keep(kept, 'Nature', folded)).toEqual(kept);
    kept = s.keep(kept, 'Nature', !folded); expect(kept).toEqual([]);
  });
  it('do not read the choices of one way of starting as those of the other', () => { expect(sections(true).name).not.toBe(sections(false).name); });
});
