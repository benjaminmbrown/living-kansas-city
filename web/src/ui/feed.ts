import type { CityEvent } from '../../../shared/model.ts';

/** What the short list on the opening screen shows. The full list under "See all activity" leaves nothing out. */
const DAY = 864e5, /** kinds worth going out for */ OUT = ['festival', 'fireworks', 'parade', 'concert', 'sports', 'theater', 'market', 'museum'];
type E = Pick<CityEvent, 'id' | 'kind' | 'severity' | 't' | 'start' | 'end' | 'expires'>;
/** Road work that began long ago is still so, but it is not news: a bridge closed for two years would head the list for two years. Something urgent always is. */
export const oldWork = (e: E, now: number) => (e.kind === 'road-closure' || e.kind === 'construction') && e.severity < 3 && now - (e.start ?? e.t) > 14 * DAY;
/** A date's own toLocale..String sets up a new format each time it is called, which for the list of a whole city held up the picture for 70 ms: each is set up once. */
const formats = new Map<string, Intl.DateTimeFormat>(), format = (locale: string, tz: string, o: Intl.DateTimeFormatOptions) => { const k = locale + tz + JSON.stringify(o); let f = formats.get(k); if (!f) formats.set(k, (f = new Intl.DateTimeFormat(locale, { ...o, timeZone: tz }))); return f; };
const day = (t: number, tz: string) => format('en-CA', tz, { year: 'numeric', month: '2-digit', day: '2-digit' }).format(t);
/** "today" for something that is on all day or whose hour is not known (it is then given as midnight), else the hour it begins, as "7 PM" or "6:39 AM". */
export function when(start: number, tz: string, locale = 'en-US'): string {
  const [h, m] = format('en-GB', tz, { hour: '2-digit', minute: '2-digit' }).format(start).split(':').map(Number);
  return !(h % 24) && !m ? 'today' : format(locale, tz, { hour: 'numeric', ...(m ? { minute: '2-digit' as const } : {}) }).format(start);
}
/** What is on today and not over, for when there is little news: a few kinds rather than many of one, and what has an hour first, soonest on top. */
export function onToday<T extends E>(events: Iterable<T>, now: number, tz: string, most: number): T[] {
  const d = day(now, tz), l = [...events].filter((e) => e.start != null && Math.abs(e.start - now) < 1.1 * DAY /* most are of other days */ && day(e.start, tz) === d && (e.end ?? e.expires ?? Infinity) > now && (OUT.includes(e.kind) || (e.kind === 'satellite-pass' && e.severity > 0)) && (when(e.start, tz) === 'today' || e.end != null || e.start > now - 3 * 36e5));
  const of = new Map<string, number>(), turn = new Map<T, number>(); for (const e of l.sort((a, b) => a.start! - b.start! || (a.id < b.id ? -1 : 1))) { const n = of.get(e.kind) ?? 0; of.set(e.kind, n + 1); turn.set(e, n); }
  const rank = (e: T) => (OUT.indexOf(e.kind) + OUT.length) % OUT.length, timed = (e: T) => when(e.start!, tz) !== 'today';
  return l.sort((a, b) => turn.get(a)! - turn.get(b)! || rank(a) - rank(b)).slice(0, most).sort((a, b) => Number(timed(b)) - Number(timed(a)) || (timed(a) ? a.start! - b.start! : 0));
}
