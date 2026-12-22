import { defineAdapter, localTime, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

/**
 * Kansas City, Missouri 311 reported issues (data.kcmo.org d4px-6rwg, public domain).
 * The city republishes the queue about once a week, so this shows the last three days of the newest
 * published batch and keeps them until the next batch replaces them.
 *
 * Privacy: anything about a person, an animal, a home's own service or a code complaint against a
 * property is dropped. Public infrastructure keeps its reported spot with the street name only; the rest
 * is rounded to about 100 m and shown without a street. House numbers are never published, and an address with a unit in it is always rounded.
 */
const DAY = 86400e3;
export const SENSITIVE = /animal|bite|cruelty|neglect|stray|wildlife|tent|sleeping|encamp|homeless|healthy homes|rental|landlord|tenant|lodging|food safety|restaurant|health code|noise|rats|zoning|property violation|open to entry|board ?up|junk vehicle|weeds|dangerous|abatement|abandoned|parking|billing|account|meter|no water|pressure|cart|missed|opportunity for improvement|management review|research|request update|use only|internal|pilot|cancellation|do not plant|police|kcpd/i;
const TOPIC: [RegExp, string, 0 | 1][] = [
  [/main break|break on water main|hydrant|street\/yard leak|leak or repair|sinkhole|sewer backup|storm drain|flood/i, 'water', 1],
  [/\btrees?\b|limbs down|trimming/i, 'tree', 0], [/streetlight|lights out|pole damaged/i, 'light', 0],
  [/traffic signal|malfunction|signal timing/i, 'signal', 1], [/pothole/i, 'pothole', 0], [/street maintenance|pavement(?! marking)/i, 'road surface', 0],
  [/snow|ice|plow/i, 'snow', 0], [/sidewalk|curb|crosswalk|pavement marking/i, 'sidewalk', 0],
  [/sign/i, 'sign', 0], [/dumping|litter|sweeping|debris/i, 'litter', 0], [/park|playground/i, 'park', 0],
];
const sentence = (s: string) => { const t = plain(s, 120); return t.slice(0, 1).toUpperCase() + t.slice(1).toLowerCase(); };
/** "813 E 31st Ter Kansas City 64109" -> "E 31st Ter" */
export const street = (a: unknown) => plain(String(a ?? '').replace(/\s+(Kansas City|KC|Grandview|Raytown|Independence)\b.*$/i, '').replace(/\s+\d{5}(-\d{4})?$/, '').replace(/^\d[\d/&-]*[A-Z]?\s+/, ''), 60);
/** An apartment, unit or suite: somebody's door, so the report is placed roughly and no street is named. */
export const UNIT = /\b(apt|apartment|unit|ste|suite|rm|room|lot|trlr)\b|#/i;
const blur = (x: number) => Math.round(x * 1000) / 1000;
const day = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' }).format(t);

export function event(r: Record<string, any>, newest: number): CityEvent | null {
  const type = plain(String(r.issue_type ?? ''), 80).replace(/\s{2,}/g, ' '), sub = plain(String(r.issue_sub_type ?? ''), 80);
  const service = `${type} ${sub}`, lat = +r.latitude, lon = +r.longitude, t = localTime(String(r.open_date_time ?? '').slice(0, 19));
  if (!type || !t || !Number.isFinite(lat) || !inBounds(lat, lon) || SENSITIVE.test(service)) return null;
  const hit = TOPIC.find(([re]) => re.test(service)), exact = !!hit && !UNIT.test(String(r.incident_address ?? '')), st = exact ? street(r.incident_address) : '';
  const label = sub && !/^none$/i.test(sub) ? sub : type, status = String(r.current_status ?? '').toLowerCase();
  return {
    id: `kcmo-311:${r.reported_issue}`, kind: '311', source: 'kcmo-311', title: `${sentence(label)}${st ? ': ' + st : ''}`,
    detail: `Reported to KCMO 311 on ${day(t)}${status ? ', ' + status : ''}`, lat: exact ? lat : blur(lat), lon: exact ? lon : blur(lon),
    place: st ? `${st}, Kansas City` : 'Kansas City', t, start: t, severity: /resolved|closed/.test(status) ? 0 : (hit?.[2] ?? 0), basis: 'observed',
    expires: newest + 9 * DAY, props: { topic: hit?.[1] ?? 'other', status, approx: exact ? undefined : true },
  };
}

export default defineAdapter({
  id: 'kcmo-311',
  version: 2, // 1: no street for an address with a unit; 2: street upkeep is its own topic, not a pothole
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const q = new URLSearchParams({ $select: 'reported_issue,current_status,open_date_time,issue_type,issue_sub_type,incident_address,latitude,longitude', $order: 'open_date_time DESC', $limit: '3000' });
    const rows = await ctx.json<any[]>(`https://data.kcmo.org/resource/d4px-6rwg.json?${q}`, { timeoutMs: 40000 });
    const newest = localTime(String(rows[0]?.open_date_time ?? '').slice(0, 19));
    if (!newest) throw new Error('no rows');
    const out: CityEvent[] = [];
    for (const r of rows) {
      const e = event(r, newest);
      if (e && e.t >= newest - 3 * DAY) out.push(e);
    }
    ctx.setEvents(out.slice(0, 800));
  },
});
