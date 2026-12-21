import { defineAdapter, localTime, plain, ts, xmlAll, xmlText, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { userAgent } from '../../../../server/src/core/http.ts';
import { inBounds } from '../../../../shared/model.ts';
import { emit, guess, type Raw } from './_events.ts';
import { matchVenue } from './_venues.ts';
import type { Entity } from '../../../../shared/model.ts';

/**
 * Events around the metro, gathered from every source that publishes them openly. Each event keeps a link to its own page.
 *
 * - Visit KC (visitkc.com, the region's tourism bureau): the event listing its own site uses (/wp-json/vkc/v1/events), one request
 *   per day for the next 7 days, 5 s apart as its robots.txt asks. Coordinates come with each listing.
 * - City calendars on CivicPlus (Shawnee, Prairie Village, De Soto, Spring Hill, Lansing): the public RSS.aspx calendar feeds.
 *   Addresses are placed with the US Census geocoder (public domain), cached a month; an address it cannot place is left off.
 * - KU (calendar.ku.edu, Localist's documented public API): events inside the map only.
 */
const H = 3600e3, DAY = 24 * H;
export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const day = (d = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Chicago' }).format(new Date(Date.now() + d * DAY));

// ---- Visit KC ----------------------------------------------------------------------------------
const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
/** One card of the listing: its id, title, venue, category and link. */
export function visitCard(html: string) {
  const id = /post-(\d+)/.exec(html)?.[1], text = plain(html.replace(/<\/(div|span|p|h\d|a)>/g, '|'), 2000).split('|').map((s) => s.trim()).filter(Boolean);
  const link = [...html.matchAll(/href="(https:\/\/www\.visitkc\.com\/events\/[^"]+)"/g)].map((m) => m[1]).find((u) => !/\/events\/type\//.test(u));
  // the text runs: date chip, category, title, venue(s)
  const i = text.findIndex((s) => /^[A-Z][a-z]{2} \d{1,2}$/.test(s));
  return id ? { id, category: text[i + 1], title: text[i + 2], venue: text[i + 3], link } : null;
}
export function visitDay(d: any, dateIso: string): Raw[] {
  const at = new Map<number, [number, number]>((d?.markers ?? []).map((m: any) => [Number(m.postId), [Number(m.lat), Number(m.lng)]]));
  const start = localTime(dateIso), out: Raw[] = [];
  for (const p of d?.posts ?? []) {
    if (p.type !== 'event') continue;
    const c = visitCard(String(p.content ?? '')); if (!c?.title || !start) continue;
    const ll = at.get(Number(c.id));
    out.push({ id: `${c.id}-${dateIso}`, title: c.title, start, allDay: true, kind: guess(`${c.title} ${c.category}`, 'community'), where: c.venue, lat: ll?.[0], lon: ll?.[1], url: c.link, detail: [c.venue, c.category].filter(Boolean).join(' · '), props: { category: c.category } });
  }
  return out;
}
const visitkc = defineAdapter({
  id: 'visitkc-events',
  version: 3, // 2: category on each event; 3: venues for the places it lists
  intervalMs: 6 * H,
  async poll(ctx: AdapterContext) {
    const raws: Raw[] = [];
    for (let i = 0; i < 7; i++) {
      const date = day(i), d = await ctx.json<any>(`https://www.visitkc.com/wp-json/vkc/v1/events?start_date=${date}`, { timeoutMs: 30000, headers: { 'User-Agent': userAgent() } });
      raws.push(...visitDay(d, date)); if (i < 6) await wait(5000);
    }
    // every place Visit KC lists events at becomes a venue (unless it is already a known one), so its card lists them
    const places = new Map<string, Entity>(), now = Date.now();
    for (const r of raws) {
      if (!r.where || r.lat == null || r.lon == null || !inBounds(r.lat, r.lon) || matchVenue(r.where)) continue;
      const key = 'vk-' + slug(r.where); r.props = { ...r.props, venue: key };
      if (!places.has(key)) places.set(key, { id: 'venues:' + key, kind: 'venue', source: 'visitkc-events', basis: 'observed', label: plain(r.where, 80), lat: r.lat, lon: r.lon, t: now, props: { venue: key, from: 'Visit KC' } });
    }
    emit(ctx, 'visitkc-events', raws, { kind: 'community', max: 400, requirePlace: true });
    ctx.setEntities([...places.values()]);
  },
});

// ---- CivicPlus city calendars --------------------------------------------------------------------
const CITIES: [string, string, string][] = [
  ['shawnee-calendar', 'www.cityofshawnee.org', 'Shawnee, KS'], ['prairie-village-calendar', 'www.prairievillageks.gov', 'Prairie Village, KS'],
  ['de-soto-calendar', 'www.desotoks.us', 'De Soto, KS'], ['spring-hill-calendar', 'www.springhillks.gov', 'Spring Hill, KS'], ['lansing-calendar', 'www.lansingks.org', 'Lansing, KS'],
];
const clock = (s: string) => { const m = /(\d{1,2}):(\d{2})\s*([AP]M)/i.exec(s); return m ? `${String((+m[1] % 12) + (/p/i.test(m[3]) ? 12 : 0)).padStart(2, '0')}:${m[2]}` : null; };
/** "December 21, 2026" + "07:00 PM - 11:59 PM" to start and end times (all-day when there is no time). */
export function civicTimes(dates: string, times: string) {
  const m = /([A-Za-z]+) (\d{1,2}), (\d{4})/.exec(dates); if (!m || !MON[m[1].slice(0, 3).toLowerCase()]) return null;
  const d = `${m[3]}-${String(MON[m[1].slice(0, 3).toLowerCase()]).padStart(2, '0')}-${m[2].padStart(2, '0')}`, [a, b] = times.split('-').map((s) => clock(s));
  const all = !a || (a === '00:00' && b === '23:59'); // "12:00 AM - 11:59 PM" is how CivicPlus writes a whole day
  return { start: localTime(all ? d : `${d} ${a}`)!, end: !all && b && b !== '23:59' ? localTime(`${d} ${b}`) : undefined, allDay: all };
}
/** The address lines of a CivicPlus description ("Location: <br>11110 Johnson Drive<br>Shawnee, KS 66203<br>"). */
export function civicAddress(description: string) {
  const html = description.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
  const m = /Location:<\/strong>\s*(?:<br\s*\/?>)?([\s\S]*?)<strong>/i.exec(html); if (!m) return '';
  return m[1].split(/<br\s*\/?>/i).map((s) => plain(s, 120)).filter(Boolean).join(', ');
}
async function geocode(ctx: AdapterContext, address: string): Promise<[number, number] | null> {
  if (!/\d/.test(address)) return null;
  const k = 'geo:' + address.toLowerCase(), hit = ctx.cacheGet<[number, number] | null>(k); if (hit !== undefined) return hit;
  let at: [number, number] | null = null;
  try {
    const d = await ctx.json<any>(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(address)}`, { timeoutMs: 20000 });
    const c = d?.result?.addressMatches?.[0]?.coordinates; if (c && inBounds(c.y, c.x)) at = [c.y, c.x];
  } catch { return null; } // not cached: try again next time
  ctx.cacheSet(k, at, 30 * DAY); await wait(300);
  return at;
}
const civic = CITIES.map(([id, host, city]) => defineAdapter({
  id,
  intervalMs: 6 * H,
  async poll(ctx: AdapterContext) {
    const xml = await ctx.text(`https://${host}/RSSFeed.aspx?ModID=58&CID=All-calendar.xml`, { timeoutMs: 30000 }), raws: Raw[] = [];
    for (const { inner: x } of xmlAll(xml, 'item')) {
      const tm = civicTimes(xmlText(x, 'calendarEvent:EventDates'), xmlText(x, 'calendarEvent:EventTimes')); if (!tm?.start) continue;
      const title = plain(xmlText(x, 'title'), 110), address = civicAddress(xmlText(x, 'description')), at = address ? await geocode(ctx, address) : null, link = xmlText(x, 'link');
      raws.push({ id: /EID=(\d+)/.exec(link)?.[1] ?? link, title, start: tm.start, end: tm.end, allDay: tm.allDay, t: ts(xmlText(x, 'pubDate')), kind: guess(title, /council|commission|board|committee|hearing/i.test(title) ? 'public-meeting' : 'community'),
        where: address || city, lat: at?.[0], lon: at?.[1], url: link, detail: address || undefined });
    }
    emit(ctx, id, raws, { kind: 'community', requirePlace: true });
  },
}));

// ---- KU (Localist) -------------------------------------------------------------------------------
const ku = defineAdapter({
  id: 'ku-events',
  intervalMs: 6 * H,
  async poll(ctx: AdapterContext) {
    const raws: Raw[] = [];
    for (let page = 1; page <= 3; page++) {
      const d = await ctx.json<any>(`https://calendar.ku.edu/api/2/events?days=7&pp=100&page=${page}`, { timeoutMs: 40000 });
      for (const { event: e } of d.events ?? []) {
        if (e.private || e.experience === 'virtual' || e.status !== 'live') continue;
        for (const { event_instance: i } of e.event_instances ?? []) raws.push({ id: i.id, title: e.title, start: ts(i.start), end: ts(i.end), t: ts(e.updated_at), kind: guess(e.title, 'university'), where: [e.location_name, e.address].filter(Boolean).join(', '),
          lat: +e.geo?.latitude || undefined, lon: +e.geo?.longitude || undefined, url: e.localist_url, allDay: i.all_day });
      }
      if (!d.page || d.page.current >= d.page.total) break;
      await wait(1500);
    }
    emit(ctx, 'ku-events', raws, { kind: 'university', requirePlace: true }); // events outside the map (most of Lawrence) are dropped
  },
});

export default [visitkc, ...civic, ku];
