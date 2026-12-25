import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { userAgent } from '../../../../server/src/core/http.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { updatedAt } from './_updated.ts';

/**
 * Houses of worship: churches, synagogues, mosques, temples, gurdwaras and others, from OpenStreetMap (amenity=place_of_worship;
 * ODbL, "© OpenStreetMap contributors"), read through Overpass once a day. Buildings and grounds are placed at their centre.
 * "Last updated" is the day the place's own OpenStreetMap entry was last edited; the editor's name comes with it and is not kept.
 * The card gives the faith and denomination as mapped, the street address and the website when the congregation has listed one.
 */
const DAY = 86400e3, B = CITY.bounds;
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export const QUERY = `[out:json][timeout:120];nwr["amenity"="place_of_worship"](${B.south},${B.west},${B.north},${B.east});out center meta qt;`;

const FAITH: Record<string, string> = { christian: 'Christian', muslim: 'Muslim', jewish: 'Jewish', buddhist: 'Buddhist', hindu: 'Hindu', sikh: 'Sikh', unitarian_universalist: 'Unitarian Universalist', bahai: "Bahá'í", jain: 'Jain', shinto: 'Shinto', taoist: 'Taoist', pagan: 'Pagan', scientologist: 'Scientologist', multifaith: 'Multifaith' };
const BUILDING: Record<string, string> = { christian: 'Church', muslim: 'Mosque', jewish: 'Synagogue', buddhist: 'Temple', hindu: 'Temple', sikh: 'Gurdwara', jain: 'Temple', bahai: 'Center' };
/** "roman_catholic" -> "Roman Catholic", "jehovahs_witness" -> "Jehovah's Witnesses" */
export const pretty = (s: string) => { const k = s.split(';')[0].trim(); return k === 'jehovahs_witness' ? "Jehovah's Witnesses" : k === 'mormon' || k === 'latter_day_saints' ? 'Latter-day Saints' : k.replace(/_/g, ' ').replace(/(^|\s)\w/g, (c) => c.toUpperCase()); };

export function toEntity(n: any, t: number): Entity | null {
  const g = n.tags ?? {}, lat = n.lat ?? n.center?.lat, lon = n.lon ?? n.center?.lon;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !inBounds(lat, lon)) return null;
  const rel = String(g.religion ?? ''), faith = FAITH[rel] ?? (rel ? pretty(rel) : undefined), den = g.denomination ? pretty(String(g.denomination)) : undefined;
  const name = plain(g.name ?? '', 100) || `${den ?? faith ?? ''} ${BUILDING[rel] ?? 'place of worship'}`.trim();
  const street = [g['addr:housenumber'], g['addr:street']].filter(Boolean).join(' '), web = String(g.website ?? g['contact:website'] ?? '');
  return {
    id: `kc-worship:${n.type[0]}${n.id}`, kind: 'place', source: 'kc-worship', basis: 'observed', label: name.charAt(0).toUpperCase() + name.slice(1), lat, lon, t,
    props: { type: BUILDING[rel] ?? 'Place of worship', faith, denomination: den, address: plain([street, g['addr:city']].filter(Boolean).join(', '), 120) || undefined,
      services: plain(g.service_times ?? '', 120) || undefined, from: 'OpenStreetMap contributors (ODbL)', lastUpdated: updatedAt(n.timestamp), url: /^https?:\/\//.test(web) ? web : `https://www.openstreetmap.org/${n.type}/${n.id}` },
  };
}

export default defineAdapter({
  id: 'kc-worship',
  version: 2, // 2: last updated
  intervalMs: DAY,
  staleAfterMs: 7 * DAY,
  async poll(ctx) {
    let last: unknown;
    for (const [url, wait] of [[SERVERS[0], 0], [SERVERS[0], 60e3], [SERVERS[0], 180e3], [SERVERS[1], 0], [SERVERS[2], 0]] as [string, number][]) {
      if (wait) await new Promise((ok) => setTimeout(ok, wait));
      try {
        const d = await ctx.json<any>(`${url}?data=${encodeURIComponent(QUERY)}`, { timeoutMs: 150000, headers: { 'User-Agent': `${userAgent()} (${CITY.repo ?? 'living city map'})` } });
        if (!Array.isArray(d?.elements)) throw new Error('no elements');
        const now = Date.now(), out = d.elements.map((n: any) => toEntity(n, now)).filter(Boolean) as Entity[];
        ctx.setEntities(out); ctx.env('worship', { places: out.length, osmBase: d.osm3s?.timestamp_osm_base }, now); return;
      } catch (e) { last = e; }
    }
    throw last ?? new Error('no Overpass server answered');
  },
});
