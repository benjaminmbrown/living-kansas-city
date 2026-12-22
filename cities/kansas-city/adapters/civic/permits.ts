import { defineAdapter, localTime, plain, redact, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';
import { geocode, streetAddress, streetName } from './_geocode.ts';

/**
 * Kansas City, Missouri permits (data.kcmo.org "City Issued Permits", w8jz-wjgn), read as three topics:
 *
 * - kcmo-projects: new commercial buildings and additions (Development & permits layer). Homes, decks, canopies, sheds and other
 *   small structures are left out, and the many permits of one project become one marker.
 * - kcmo-openings: commercial buildings and spaces newly cleared to be occupied (same layer). Housing is left out.
 * - kcmo-street-digs: permits now in force to open the street for water, sewer, gas, power or data lines (Street work &
 *   construction layer). Many are at house addresses, so only the street name is shown, at a point rounded to about 100 m.
 *
 * Only permit type, dates, project name and address are requested: no applicant, contractor or parcel fields. The city republishes
 * the file about weekly and it holds some impossible future dates, so "newest" means the newest date that is not in the future;
 * a topic with nothing issued in the last 60 days shows nothing. The records carry no coordinates (see _geocode.ts).
 */
const HOUR = 3600e3, DAY = 24 * HOUR, STALE = 60 * DAY;
const URL = 'https://data.kcmo.org/resource/w8jz-wjgn.json', PAGE = 'https://data.kcmo.org/d/w8jz-wjgn';
type Row = Record<string, string | undefined>;
export type Draft = Omit<CityEvent, 'lat' | 'lon'> & { address: string; blur?: boolean };

const day = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', year: 'numeric' }).format(t);
const when = (s: string | undefined) => localTime(String(s ?? '').slice(0, 19));
const text = (s: unknown, n = 90) => redact(plain(String(s ?? ''), n)).replace(/\s{2,}/g, ' ').trim();
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const DEAD = /void|cancel|withdraw|denied|revoked|expired|hold/i;
/** Small things filed under commercial permits. */
export const SMALL = /\b(decks?|canopy|canopies|carports?|sheds?|trailers?|mail (structure|kiosk|room)|patio|signs?|fenc(e|ing)|retaining wall|pergola|gazebo|trash enclosure|dumpster|shade structure|generator|tent|solar|ramp|warming hut)\b/i;
const HOUSING = /\b(apartments?|apts|townho\w*|lofts?|villas?|flats|duplex|condos?|bungalows?|residences?(?! inn)|remodel|parking)\b/i;
/** Work on a space already in use: not a sign that anything new is opening. */
const REWORK = /\b(renovations?|replacement|landlord|shell|addition)\b/i;
const PERSONAL = /\bresidence\b(?! inn)|\bhome of\b/i;

/** Rows that are live and not dated in the future, with the newest date among them; nothing when the file has gone stale. */
function fresh(rows: Row[], now: number) {
  const ok = rows.map((r) => ({ r, t: when(r.issue_date) })).filter((x): x is { r: Row; t: number } => !!x.t && x.t <= now && !DEAD.test(x.r.permit_status ?? '') && !!x.r.main_address_line1);
  const newest = ok.reduce((m, x) => Math.max(m, x.t), 0);
  return { ok: now - newest > STALE ? [] : ok.sort((a, b) => b.t - a.t), newest };
}

/** "A Person / Acme Auto" -> "Acme Auto": what follows a spaced slash is the business. */
const owner = (project: string) => project.split(/\s+\/\s+/).pop()!;

/** Words that mark a name as a business, a building or a job rather than a person. */
const ORG = /\b(\w*(shop|store|mart|market|house|works|center|centre)s?|plaza|place|park|tower|building|bldg|office|suites?|hotel|inn|school|academy|college|university|church|temple|mosque|ministries|hospital|clinic|medical|dental|health|pharmacy|bank|credit union|restaurant|cafe|coffee|grill|kitchen|pizza|bar|brewery|bakery|foods?|auto|motors?|sales|services?|supply|storage|logistics|industrial|manufacturing|plant|facility|station|airport|terminal|hangar|garage|gym|fitness|salon|spa|studio|gallery|museum|theat(er|re)|library|arena|stadium|club|association|foundation|company|co|inc|llc|corp|group|partners|elevator|addition|expansion|phase|project|development|crossing|landing|village|square|commons|campus|pavilion|retail|commercial|kc|kansas|usa|america)\b/i;
/** The file has no field that says whether a name is a person's, so a name with nothing to mark it as a business is not shown. */
export function safeName(name: string): string {
  const words = name.replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
  return words.length < 2 || /\d/.test(name) || ORG.test(name) ? name : '';
}

export function projects(rows: Row[], now: number): Draft[] {
  const { ok, newest } = fresh(rows, now), by = new Map<string, { name: string; line: string; city: string; t: number; addition: boolean; n: number }>();
  for (const { r, t } of ok) {
    if (t < newest - 120 * DAY) continue;
    const full = owner(text(r.project)), name = safeName(full), line = text(r.main_address_line1, 80);
    if (SMALL.test(`${full} ${line}`) || PERSONAL.test(full)) continue;
    const key = slug(name || streetAddress(line)), g = by.get(key);
    if (g) g.n++; else by.set(key, { name, line, city: text(r.main_address_line2, 60), t, addition: /addition/i.test(r.work_class ?? ''), n: 1 });
  }
  return [...by].map(([key, g]) => {
    const address = streetAddress(g.line), work = g.addition ? 'Addition' : 'New building';
    return { id: `kcmo-projects:${key}`, kind: 'permit', source: 'kcmo-projects', basis: 'observed', title: `${work}: ${g.name || address}`, detail: `Commercial building permit issued ${day(g.t)}${g.n > 1 ? `, one of ${g.n} permits for this project` : ''}`,
      place: `${address}, Kansas City`, t: g.t, severity: 0, url: PAGE, expires: newest + STALE, address: `${address}, ${g.city}`, props: { work, permits: g.n > 1 ? g.n : undefined } } satisfies Draft;
  });
}

/** "Fleet Feet at Brookside Shops Tenant Finish" -> "Fleet Feet at Brookside Shops" */
export function business(project: string): string {
  const s = owner(project), cut = s.replace(/\s*[-–]?\s*\b(tenant (finish|improvements?)|interior finish)\b.*$/i, '').trim();
  return cut.length > 2 ? cut : s;
}

export function openings(rows: Row[], now: number): Draft[] {
  const { ok, newest } = fresh(rows, now), seen = new Set<string>(), out: Draft[] = [];
  for (const { r, t } of ok) {
    if (t < newest - 90 * DAY) continue;
    const raw = text(r.project), line = text(r.main_address_line1, 80);
    if (!raw || HOUSING.test(raw) || REWORK.test(raw) || SMALL.test(`${raw} ${line}`) || PERSONAL.test(raw)) continue;
    const name = safeName(business(raw)), address = streetAddress(line), key = slug(`${name} ${address}`); if (seen.has(key)) continue; seen.add(key);
    out.push({ id: `kcmo-openings:${key}`, kind: 'business', source: 'kcmo-openings', basis: 'observed', title: `Cleared to occupy: ${name || address}`, detail: `Commercial certificate of occupancy issued ${day(t)}. The city's approval to use the space, not an opening date.`,
      place: `${address}, Kansas City`, t, severity: 0, url: PAGE, expires: newest + STALE, address: `${address}, ${text(r.main_address_line2, 60)}`, props: { certificate: 'Commercial occupancy' } });
  }
  return out;
}

const UTILITY: [RegExp, string][] = [[/water/i, 'water line'], [/sanitary|sewer/i, 'sewer'], [/storm/i, 'storm drain'], [/gas|spire/i, 'gas line'], [/electric/i, 'power line'], [/communication/i, 'data and phone lines']];

export function digs(rows: Row[], now: number): Draft[] {
  const { ok, newest } = fresh(rows, now), seen = new Set<string>(), out: Draft[] = [];
  for (const { r, t } of ok) {
    // a date with no time means the whole of that day
    const exp = when(r.expiration_date), end = exp && /T00:00:00/.test(r.expiration_date!) ? exp + DAY : exp;
    const what = UTILITY.find(([re]) => re.test(r.work_class ?? ''))?.[1], street = text(streetName(r.main_address_line1), 60);
    if (!r.permit_number || !end || end < now || !what || !street || /^\d+$/.test(street)) continue;
    const address = streetAddress(text(r.main_address_line1, 80)), key = slug(`${what} ${address}`); if (seen.has(key)) continue; seen.add(key);
    out.push({ id: `kcmo-street-digs:${slug(r.permit_number!)}`, kind: 'public-works', source: 'kcmo-street-digs', basis: 'scheduled', title: `Street opening permit, ${what}: ${street}`,
      detail: `City permit in force until ${day(end - 1)}. Work may not be going on every day.`, place: `${street}, Kansas City`, t, start: t, end, severity: 0, url: PAGE, expires: Math.min(end, newest + STALE),
      address: `${address}, ${text(r.main_address_line2, 60)}`, blur: true, props: { work: what } });
  }
  return out;
}

export function place(d: Draft, at: [number, number]): CityEvent {
  const { address: _a, blur, ...e } = d, round = (x: number) => Math.round(x * (blur ? 1e3 : 1e5)) / (blur ? 1e3 : 1e5);
  return { ...e, lat: round(at[0]), lon: round(at[1]), props: { ...e.props, approx: blur || undefined } };
}

function feed(id: string, where: (now: number) => string, make: (rows: Row[], now: number) => Draft[], lookups: number) {
  return defineAdapter({
    id, intervalMs: 6 * HOUR,
    async poll(ctx: AdapterContext) {
      const now = Date.now(), q = new URLSearchParams({ $select: 'permit_number,issue_date,expiration_date,work_class,permit_status,project,main_address_line1,main_address_line2', $where: where(now), $order: 'issue_date DESC', $limit: '5000' });
      const rows = await ctx.json<Row[]>(`${URL}?${q}`, { timeoutMs: 60000 });
      if (!Array.isArray(rows) || !rows.length) throw new Error('no rows');
      const drafts = make(rows, now).slice(0, 900), out: CityEvent[] = [], budget = { left: lookups };
      let unplaced = 0;
      for (const d of drafts) { const at = await geocode(ctx, d.address, budget); if (at) out.push(place(d, at)); else unplaced++; }
      if (drafts.length && !out.length) throw new Error('no address could be placed');
      ctx.setEvents(out);
      ctx.log(`${out.length} placed, ${unplaced} without a map position`);
    },
  });
}

const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const issued = (now: number, days: number) => `issue_date > '${iso(now - days * DAY)}' AND issue_date < '${iso(now + DAY)}'`;

export default [
  feed('kcmo-projects', (now) => `${issued(now, 185)} AND permit_type = 'CPPU - Building (Commercial)' AND work_class in ('New','Addition','Addition with Change of Occupancy')`, projects, 300),
  feed('kcmo-openings', (now) => `${issued(now, 155)} AND work_class = 'Certificate of Occupancy (Commercial)'`, openings, 300),
  // excavation permits run for months
  feed('kcmo-street-digs', (now) => `${issued(now, 400)} AND expiration_date >= '${iso(now)}' AND permit_status = 'Issued' AND permit_type = 'PW - Excavation'`, digs, 900),
];
