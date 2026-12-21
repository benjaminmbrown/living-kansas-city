import type { AdapterContext } from '../../../../server/src/core/adapter.ts';
import { inBounds } from '../../../../shared/model.ts';

/**
 * Street addresses placed with the US Census geocoder (public domain), as the city calendars do. Answers, including "no match",
 * are cached for a month. One request at a time with a pause, and at most `left` new ones per poll; the rest wait for the next.
 */
const DAY = 86400e3;
const wait = (ms: number) => new Promise((ok) => setTimeout(ok, ms));

export async function geocode(ctx: AdapterContext, address: string, budget: { left: number }): Promise<[number, number] | null> {
  const k = 'geo:' + address.toLowerCase(), hit = ctx.cacheGet<[number, number] | null>(k); if (hit !== undefined) return hit;
  if (budget.left <= 0 || ctx.signal.aborted) return null;
  budget.left--;
  let at: [number, number] | null = null;
  try {
    const d = await ctx.json<any>(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?benchmark=Public_AR_Current&format=json&address=${encodeURIComponent(address)}`, { timeoutMs: 20000 });
    const c = d?.result?.addressMatches?.[0]?.coordinates; if (c && inBounds(c.y, c.x)) at = [c.y, c.x];
  } catch { return null; } // not cached: tried again next time
  ctx.cacheSet(k, at, 30 * DAY); await wait(250);
  return at;
}

const SUFFIX = /^(\d+[A-Z]?\s.*\b(?:St|Ave|Rd|Blvd|Dr|Ter|Pl|Pkwy|Trfy|Ct|Cir|Way|Ln|Hwy|Broadway|Paseo|Trail|Trl|Plz|Plaza|Sq|Walk)\b)/i;
/** "9100 N Revere St BLDG 1" -> "9100 N Revere St": building, suite and structure notes stop the geocoder matching. */
export const streetAddress = (line1: unknown) => { const s = String(line1 ?? '').replace(/\s+/g, ' ').trim(); return SUFFIX.exec(s)?.[1] ?? s; };
/** "9100 N Revere St" -> "N Revere St" */
export const streetName = (line1: unknown) => streetAddress(line1).replace(/^\d[\d/&-]*[A-Z]?\s+/i, '');
