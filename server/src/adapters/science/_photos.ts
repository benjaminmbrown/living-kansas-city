import { plain, type AdapterContext } from '../../core/adapter.ts';
import { userAgent } from '../../core/http.ts';
import { CITY, ENGINE } from '../../../../shared/city.ts';

/** Wikimedia asks automated clients to say who they are and to go gently: name the map's public repository, one lookup a second. */
const WM = () => ({ 'User-Agent': `${userAgent()} (${CITY.repo ?? ENGINE.repo})` });
const pause = () => new Promise((ok) => setTimeout(ok, 1100));

/**
 * A picture for a wildlife sighting, only under a licence that allows any use with credit (CC0, public domain, CC BY, CC BY-SA).
 * Non-commercial (NC), no-derivatives (ND) and all-rights-reserved photos are never shown: a city site may carry ads or links.
 *
 * In order: the sighting's own photo; the species' reference photo on iNaturalist; the lead image of the species' Wikipedia
 * article, licence read from Wikimedia Commons. The caption carries the credit the licence asks for.
 */
export type Photo = { image: string; attribution: string };
const OPEN = new Set(['cc0', 'cc-by', 'cc-by-sa', 'pd']);
export const open = (code: unknown) => OPEN.has(String(code ?? '').toLowerCase());
/** Commons LicenseShortName, e.g. "CC BY-SA 4.0", "Public domain", "CC0", "CC BY-NC 2.0" */
export const openCommons = (name: string) => /^(cc0|public domain|pd\b|cc[ -]by(-sa)?[ -]\d)/i.test(name.trim()) && !/nc|nd/i.test(name);
const med = (u: string) => u.replace(/\/(square|small|thumb)\./, '/medium.');

export function fromInat(o: any): Photo | undefined {
  const own = (o.photos ?? []).find((p: any) => open(p.license_code));
  if (own?.url) return { image: med(String(own.url)), attribution: plain(own.attribution ?? 'iNaturalist', 160) };
  const ref = o.taxon?.default_photo;
  if (ref?.url && open(ref.license_code)) return { image: med(String(ref.url)), attribution: `Typical photo of the species, not this sighting. ${plain(ref.attribution ?? '', 140)}`.trim() };
  return undefined;
}

/** The lead image of a species' English Wikipedia article, when Commons says its licence is open. Cached per species. */
export async function fromWikipedia(ctx: AdapterContext, species: string): Promise<Photo | undefined> {
  const key = 'wp-photo:' + species, hit = ctx.cacheGet<Photo | null>(key); if (hit !== undefined) return hit ?? undefined;
  let out: Photo | null = null;
  try {
    await pause();
    const s = await ctx.json<any>(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(species.replace(/ /g, '_'))}`, { timeoutMs: 15000, headers: WM() });
    const src: string | undefined = s?.originalimage?.source ?? s?.thumbnail?.source, file = src && decodeURIComponent(src.split('?')[0].split('/').pop()!.replace(/^\d+px-/, ''));
    if (file && s.type === 'standard') {
      const q = await ctx.json<any>(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=640&titles=${encodeURIComponent('File:' + file)}`, { timeoutMs: 15000, headers: WM() });
      const ii: any = Object.values(q?.query?.pages ?? {})[0], info = ii?.imageinfo?.[0], md = info?.extmetadata ?? {};
      const lic = String(md.LicenseShortName?.value ?? ''), raw = plain(String(md.Artist?.value ?? ''), 80), who = /see below|ci-dessous|unknown|^$/i.test(raw) ? 'Wikimedia Commons contributor' : raw;
      if (info?.thumburl && openCommons(lic)) out = { image: info.thumburl, attribution: `Typical photo of the species, not this sighting. ${who}, ${lic}, via Wikimedia Commons` };
    }
  } catch { ctx.cacheSet(key, null, 86400e3); return undefined; } // a failed lookup (rate limit, timeout) is retried tomorrow, not in 30 days
  ctx.cacheSet(key, out, 30 * 86400e3);
  return out ?? undefined;
}
