import { defineAdapter, plain, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import { userAgent } from '../../../../server/src/core/http.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { openCommons } from '../../../../server/src/adapters/science/_photos.ts';

/**
 * Photography: geotagged photographs of the metro from Wikimedia Commons (commons.wikimedia.org API, geosearch + imageinfo).
 * Only files whose licence allows any use with credit are kept (CC0, public domain, CC BY, CC BY-SA); each card carries the credit
 * Commons gives. One photo per ~75 m patch, newest upload first, so the layer covers the city instead of piling up downtown.
 * Refreshed daily, about one request a second (Wikimedia asks automated clients to identify themselves and go gently).
 */
const DAY = 86400e3, B = CITY.bounds, API = 'https://commons.wikimedia.org/w/api.php';
const UA = () => ({ 'User-Agent': `${userAgent()} (${CITY.repo ?? 'living city map'})` });
const pause = (ms = 1000) => new Promise((ok) => setTimeout(ok, ms));
export const MAX = 2500;

/** Circle centres covering the bounds: 10 km circles every 14 km, split into four 5 km circles where one hits the 500 cap. */
export function grid(step = 14000): [number, number][] {
  const out: [number, number][] = [], dLat = step / 111320;
  for (let la = B.south + dLat / 2; la < B.north + dLat / 2; la += dLat) {
    const dLon = step / (111320 * Math.cos((la * Math.PI) / 180));
    for (let lo = B.west + dLon / 2; lo < B.east + dLon / 2; lo += dLon) out.push([la, lo]);
  }
  return out;
}
const quarter = ([la, lo]: [number, number]): [number, number][] => { const d = 3500 / 111320, e = 3500 / (111320 * Math.cos((la * Math.PI) / 180)); return [[la + d, lo - e], [la + d, lo + e], [la - d, lo - e], [la - d, lo + e]]; };

type Hit = { pageid: number; title: string; lat: number; lon: number };
async function around(ctx: AdapterContext, [la, lo]: [number, number], r: number): Promise<Hit[]> {
  const d = await ctx.json<any>(`${API}?action=query&format=json&list=geosearch&gsnamespace=6&gslimit=500&gsradius=${r}&gscoord=${la.toFixed(5)}|${lo.toFixed(5)}`, { timeoutMs: 30000, headers: UA() });
  await pause();
  return (d?.query?.geosearch ?? []).map((g: any) => ({ pageid: g.pageid, title: g.title, lat: g.lat, lon: g.lon }));
}

/** "<a href=..>Jane Doe</a>" and similar Commons artist markup to a short credit; placeholders become a generic credit. */
export const credit = (artist: unknown) => { const s = plain(String(artist ?? ''), 80); return !s || /see below|ci-dessous|unknown/i.test(s) ? 'Wikimedia Commons contributor' : s; };
const isPhoto = (title: string) => /\.(jpe?g|png|webp|tiff?)$/i.test(title) && !/\b(map|logo|seal|flag|diagram|chart|plan|coat of arms|signature|locator)\b/i.test(title);

/** Commons dates come as "2019-05-04 12:01:33", "Taken on 4 May 2019", "c. 1961-1965" and worse: an ISO day, or the plain words, never cut mid-word. */
export function takenOn(raw: unknown): string | undefined {
  const s = plain(String(raw ?? ''), 80).replace(/^(taken|published|created|uploaded)( on| in)?:?\s+/i, ''), iso = /^\d{4}(-\d{2}(-\d{2})?)?(?=$|[\sT,;(])/.exec(s);
  if (iso) return iso[0]; if (!/\d{4}/.test(s)) return undefined;
  return s.length <= 32 ? s : /\b(?:1[89]|20)\d{2}\b/.exec(s)?.[0];
}

export function toEntity(h: Hit, info: any, t: number): Entity | null {
  const md = info?.extmetadata ?? {}, lic = String(md.LicenseShortName?.value ?? '');
  if (!info?.thumburl || !openCommons(lic) || !inBounds(h.lat, h.lon)) return null;
  const name = plain(String(md.ObjectName?.value ?? h.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '').replace(/[_-]+/g, ' ')), 90);
  const taken = takenOn(md.DateTimeOriginal?.value);
  return {
    id: `kc-photos:${h.pageid}`, kind: 'place', source: 'kc-photos', basis: 'observed', label: name || 'Photograph', lat: h.lat, lon: h.lon, t,
    props: { type: 'Photograph', taken, image: info.thumburl, attribution: `${credit(md.Artist?.value)}, ${lic}, via Wikimedia Commons`, from: 'Wikimedia Commons', url: info.descriptionurl },
  };
}

/** One per ~75 m patch, so a cluster of fifty shots of one fountain shows as one. */
export function spread(hits: Hit[], max = MAX): Hit[] {
  const seen = new Set<string>(), out: Hit[] = [];
  for (const h of hits.sort((a, b) => b.pageid - a.pageid)) { const k = `${Math.round(h.lat / 0.0007)},${Math.round(h.lon / 0.0009)}`; if (seen.has(k) || !isPhoto(h.title)) continue; seen.add(k); out.push(h); if (out.length >= max) break; }
  return out;
}

export default defineAdapter({
  id: 'kc-photos',
  version: 2, // 2: whole dates
  intervalMs: DAY,
  staleAfterMs: 7 * DAY,
  async poll(ctx) {
    const all = new Map<number, Hit>();
    for (const c of grid()) {
      const hits = await around(ctx, c, 10000);
      if (hits.length >= 500) for (const q of quarter(c)) for (const h of await around(ctx, q, 5000)) all.set(h.pageid, h);
      for (const h of hits) all.set(h.pageid, h);
    }
    const pick = spread([...all.values()]), out: Entity[] = [], now = Date.now();
    for (let i = 0; i < pick.length; i += 50) {
      const batch = pick.slice(i, i + 50);
      const d = await ctx.json<any>(`${API}?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=640&iiextmetadatafilter=LicenseShortName|Artist|ObjectName|DateTimeOriginal&pageids=${batch.map((h) => h.pageid).join('|')}`, { timeoutMs: 40000, headers: UA() });
      for (const h of batch) { const e = toEntity(h, d?.query?.pages?.[h.pageid]?.imageinfo?.[0], now); if (e) out.push(e); }
      await pause();
    }
    if (!out.length) throw new Error(`no photos (${all.size} files found)`);
    ctx.setEntities(out);
    ctx.env('photos', { found: all.size, shown: out.length }, now);
  },
});
