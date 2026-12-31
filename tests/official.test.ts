import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { check, CITY } from '../shared/city.ts';
import { official } from '../web/src/ui/official.ts';

/** People look for the offender registry in the layers. They must be led to the state's own, current record, and no name or address of it may be on the map, where it would go stale beside a home. */
describe('official records', () => {
  const kc = JSON.parse(readFileSync('cities/kansas-city/city.json', 'utf8')), all = kc.text.official;
  it('are found by the words people use, and not shown to those who look for something else', () => { for (const q of ['offender', 'sex offenders', 'Registered', 'registry', 'megan']) expect(official(all, q).map((o) => o.name), q).toEqual(['Registered offenders']); for (const q of ['', 'reg', 'parks', 'trees', 'crime']) expect(official(all, q), q).toEqual([]); expect(official(undefined, 'offender')).toEqual([]); });
  it('lead to government sites of both states', () => { const u = all[0].links.map((l: string[]) => new URL(l[1]).hostname); expect(u.some((h: string) => h.endsWith('missouri.gov'))).toBe(true); expect(u.some((h: string) => h.endsWith('ks.gov'))).toBe(true); expect(u.every((h: string) => h.endsWith('.gov'))).toBe(true); });
  it('need words, a sentence and safe links', () => { const c = (o: object) => () => check({ ...CITY, text: { ...CITY.text, official: [o] } } as never, CITY.id); expect(c(all[0])).not.toThrow(); expect(c({ ...all[0], links: [['x', 'http://a.example']] })).toThrow(/official/); expect(c({ ...all[0], say: '' })).toThrow(/official/); });
});
