import { describe, expect, it } from 'vitest';
import { fact } from '../web/src/ui/facts.ts';

// Cards once read "Az Rate -0.031", "Depth Km 5", "Zhr 120" on the live site.
describe('extra facts on a card', () => {
  it('leave out numbers only a tracking program wants', () => { for (const k of ['azRate', 'elRate', 'norad', 'elementsAgeH']) expect(fact(k, 1)).toBeNull(); });
  it('are said in words', () => {
    expect(fact('zhr', 120)).toEqual(['Meteors an hour at best', '120']); expect(fact('illumination', 0.5)).toEqual(['Lit', '50%']);
    expect(fact('mag', 2.4)).toEqual(['Magnitude', '2.4']); expect(fact('depthKm', 5)![1]).toMatch(/^(5 km|3\.1 miles)$/);
  });
  it('keep a name nobody planned for', () => expect(fact('houseStyle', 'Tudor')).toEqual(['House style', 'Tudor']));
});
