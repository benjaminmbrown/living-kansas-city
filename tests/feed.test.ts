import { describe, expect, it } from 'vitest';
import { oldWork, onToday, when } from '../web/src/ui/feed.ts';

/** The first thing every visitor read was road work from 570 days ago, on a day with concerts and an exhibit. */
const TZ = 'America/Chicago', at = (h: number, d = 28, m = 0) => Date.UTC(2026, 11, d, h + 6, m), now = at(10), DAY = 864e5;
const e = (id: string, kind: string, start: number, o: object = {}) => ({ id, kind, severity: 0, t: start, start, ...o }) as any;
describe('the short list of city activity', () => {
  it('road work is news for two weeks, however large, unless it is urgent', () => {
    expect(oldWork(e('a', 'road-closure', now - 570 * DAY, { severity: 2 }), now)).toBe(true); expect(oldWork(e('a', 'road-closure', now - 3 * DAY, { severity: 2 }), now)).toBe(false);
    expect(oldWork(e('a', 'road-closure', now - 570 * DAY, { severity: 3 }), now)).toBe(false); expect(oldWork(e('a', 'fire', now - 30 * DAY, { severity: 2 }), now)).toBe(false); });
  it('says the hour where one is known, and only "today" where the source gives none', () => { expect(when(at(0), TZ)).toBe('today'); expect(when(at(19), TZ)).toBe('7 PM'); expect(when(at(6, 28, 39), TZ)).toBe('6:39 AM'); });
  it('offers what is on today: not tomorrow, not what is over, not a burger special', () => {
    const l = [e('exhibit', 'museum', at(0)), e('show', 'concert', at(19), { end: at(21) }), e('tomorrow', 'concert', at(19, 29)), e('over', 'concert', at(7), { end: at(9) }), e('burger', 'community', at(0)), e('unseen', 'satellite-pass', at(18), { end: at(19) }), e('seen', 'satellite-pass', at(18), { severity: 1, end: at(19) })];
    expect(onToday(l, now, TZ, 5).map((x: any) => x.id)).toEqual(['seen', 'show', 'exhibit']); });
  it('sets up no date format for each happening: with the 566 of a real day that held up the picture for 70 ms', () => {
    const l = Array.from({ length: 600 }, (_, i) => e('m' + i, 'museum', at(i % 24))), D = Date.prototype, was = [D.toLocaleDateString, D.toLocaleTimeString, D.toLocaleString, Intl.DateTimeFormat] as const; let n = 0; const count = (f: any) => function (this: any, ...a: any[]) { n++; return new.target ? new f(...a) : f.apply(this, a); };
    try { D.toLocaleDateString = count(was[0]) as any; D.toLocaleTimeString = count(was[1]) as any; D.toLocaleString = count(was[2]) as any; (Intl as any).DateTimeFormat = count(was[3]); expect(onToday(l, now, TZ, 5).length).toBe(5); } finally { [D.toLocaleDateString, D.toLocaleTimeString, D.toLocaleString] = was as any; (Intl as any).DateTimeFormat = was[3]; }
    expect(n).toBeLessThan(6); });
  it('shows several kinds before a second of one', () => { const l = [...'abcdef'].map((c) => e(c, 'museum', at(0))).concat(e('band', 'concert', at(0)), e('play', 'theater', at(0))); expect(onToday(l, now, TZ, 4).map((x: any) => x.kind).sort()).toEqual(['concert', 'museum', 'museum', 'theater']); });
  it('the day is the city\'s own, not the one in London', () => { const late = at(23); expect(onToday([e('x', 'concert', at(23, 28, 30)), e('y', 'concert', at(19, 29))], late, TZ, 5).map((x: any) => x.id)).toEqual(['x']); });
});
