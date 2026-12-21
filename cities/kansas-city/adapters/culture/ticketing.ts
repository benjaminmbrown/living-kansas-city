/** Concerts, shows and games from Ticketmaster and SeatGeek, ported from cities/boston/adapters/culture/ticketing.ts: 30 miles around
 * downtown Kansas City, the next 7 days. Dormant until TICKETMASTER_API_KEY / SEATGEEK_CLIENT_ID is in the server environment. */
import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';
import { emit, type Raw } from './_events.ts';
import type { EventKind } from '../../../../shared/model.ts';

const iso = (d: number) => new Date(Date.now() + d * 86400e3).toISOString().slice(0, 19);
/** Ticketmaster Discovery v2: free key, 5,000 calls/day. */
const tm = defineAdapter({
  id: 'ticketmaster', intervalMs: 3600e3, requires: ['TICKETMASTER_API_KEY'],
  async poll(ctx) {
    const raws: Raw[] = [], K: Record<string, EventKind> = { Music: 'concert', 'Arts & Theatre': 'theater', Sports: 'sports', Film: 'film', Miscellaneous: 'community' };
    for (let page = 0; page < 3; page++) {
      const d = await ctx.json(`https://app.ticketmaster.com/discovery/v2/events.json?apikey=${encodeURIComponent(ctx.secret('TICKETMASTER_API_KEY')!)}&latlong=39.0997,-94.5786&radius=30&unit=miles&size=100&page=${page}&sort=date,asc&startDateTime=${iso(-0.25)}Z&endDateTime=${iso(7)}Z`);
      for (const e of d._embedded?.events ?? []) {
        const v = e._embedded?.venues?.[0], code = e.dates?.status?.code;
        raws.push({ id: e.id, title: e.name, start: ts(e.dates?.start?.dateTime), where: v?.name, city: v?.city?.name, lat: +v?.location?.latitude || undefined, lon: +v?.location?.longitude || undefined, url: e.url, kind: K[e.classifications?.[0]?.segment?.name] ?? 'community', cancelled: /cancel|postpone/.test(code ?? ''), severity: 1 });
      }
      if (!(d.page?.totalPages > page + 1)) break;
    }
    emit(ctx, 'ticketmaster', raws, { kind: 'concert', requirePlace: true });
  },
});
const sg = defineAdapter({
  id: 'seatgeek', intervalMs: 3600e3, requires: ['SEATGEEK_CLIENT_ID'],
  async poll(ctx) {
    const d = await ctx.json(`https://api.seatgeek.com/2/events?client_id=${encodeURIComponent(ctx.secret('SEATGEEK_CLIENT_ID')!)}&lat=39.0997&lon=-94.5786&range=30mi&per_page=150&sort=datetime_utc.asc&datetime_utc.gte=${iso(-0.25)}&datetime_utc.lte=${iso(7)}`);
    emit(ctx, 'seatgeek', (d.events ?? []).map((e: any): Raw => ({ id: e.id, title: e.short_title ?? e.title, start: e.time_tbd ? undefined : ts(e.datetime_utc + 'Z'), where: e.venue?.name, city: e.venue?.city, lat: e.venue?.location?.lat, lon: e.venue?.location?.lon, url: e.url, severity: 1,
      kind: /concert|music/.test(e.type) ? 'concert' : /theater|comedy|dance|broadway/.test(e.type) ? 'theater' : /sports|nba|nhl|mlb|ncaa|hockey|soccer|basketball/.test(e.type) ? 'sports' : undefined })), { kind: 'concert', requirePlace: true });
  },
});
export default [tm, sg];
