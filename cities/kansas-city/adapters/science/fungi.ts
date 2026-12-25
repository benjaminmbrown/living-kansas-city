import { defineAdapter, localDate, localTime, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { updatedAt } from '../culture/_updated.ts';
import { fromInat as photoOf, fromWikipedia } from '../../../../server/src/adapters/science/_photos.ts';

/**
 * Mushrooms, gathered from every source that publishes them for the metro, shown together in the "Mushrooms" layer (city.json
 * layer "mushrooms" matches group "Fungus" from this adapter and from the engine's own iNaturalist feed).
 *
 * - iNaturalist (api.inaturalist.org v2): fungi observed in the last 14 days. A mushroom stays put, so a longer window than the
 *   engine's 50-hour wildlife feed is useful. Each one names the engine's copy in props.same, so it is hidden while the engine
 *   already shows it and nothing appears twice.
 * - Mushroom Observer (mushroomobserver.org/api2): the last 60 days. Only records with their own GPS point, or a named place
 *   smaller than about 3 km, are shown; a record filed under a whole county is dropped. A record on the same day, within
 *   200 m and of the same genus as an iNaturalist one is treated as the same find (the API does not say when a find was
 *   posted to both).
 *
 * Observers' names are never shown, except as the photo credit an open licence requires. Photos follow the engine's rule
 * (server/src/adapters/science/_photos.ts): open licences only, the sighting's own photo, then the species' reference photo.
 */
const DAY = 86400e3, B = CITY.bounds;
const r3 = (x: number) => Math.round(x * 1000) / 1000, genus = (s: string) => s.split(/\s+/)[0].toLowerCase();

export type Find = { id: string; src: 'inat' | 'mo'; name: string; species: string; lat: number; lon: number; t: number; approx?: boolean; url: string; image?: string; attribution?: string; status?: string; same?: string; updated?: string };

export function fromInat(o: any, now: number): Find | null {
  const t = ts(o.time_observed_at), [lat, lon] = String(o.location ?? '').split(',').map(Number);
  if (!t || !o.taxon || !Number.isFinite(lat) || !inBounds(lat, lon) || now - t > 14 * DAY || t > now + 36e5) return null;
  const photo = photoOf(o);
  return { id: `inat:${o.id}`, src: 'inat', name: o.taxon.preferred_common_name ?? o.taxon.name, species: o.taxon.name, lat: o.obscured ? Math.round(lat * 10) / 10 : r3(lat), lon: o.obscured ? Math.round(lon * 10) / 10 : r3(lon), approx: !!o.obscured || undefined, t,
    url: `https://www.inaturalist.org/observations/${o.id}`, image: photo?.image, attribution: photo?.attribution, status: o.quality_grade === 'research' ? 'Identification confirmed' : 'Awaiting identification', same: `inaturalist:${o.id}`, updated: updatedAt(o.updated_at) };
}

export function fromMo(o: any, now: number): Find | null {
  const t = localTime(String(o.date ?? '')); if (!t || now - t > 60 * DAY || t > now + DAY) return null;
  const num = (v: unknown) => (v == null || v === '' ? NaN : Number(v));
  let lat = num(o.latitude), lon = num(o.longitude), approx = false;
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || o.gps_hidden) {
    const l = o.location ?? {}, n = +l.latitude_north, s = +l.latitude_south, e = +l.longitude_east, w = +l.longitude_west;
    if (![n, s, e, w].every(Number.isFinite) || (n - s) * 111 > 3 || (e - w) * 111 * Math.cos((n * Math.PI) / 180) > 3) return null;
    lat = (n + s) / 2; lon = (e + w) / 2; approx = true;
  }
  if (!inBounds(lat, lon)) return null;
  const name = String(o.consensus?.name ?? ''); if (!name || /^fungi$/i.test(name)) return null; // "Fungi" means not yet identified
  return { id: `mo:${o.id}`, src: 'mo', name, species: name, lat: r3(lat), lon: r3(lon), approx: approx || undefined, t, url: `https://mushroomobserver.org/${o.id}`, status: o.confidence > 0 ? 'Identification agreed' : 'Proposed identification', updated: updatedAt(o.updated_at) };
}

/** Mushroom Observer finds that repeat an iNaturalist one point at it. */
export function merge(finds: Find[]): Find[] {
  const inat = finds.filter((f) => f.src === 'inat');
  return finds.map((f) => {
    if (f.src !== 'mo') return f;
    const twin = inat.find((i) => localDate(i.t) === localDate(f.t) && genus(i.species) === genus(f.species) && Math.hypot((i.lat - f.lat) * 111e3, (i.lon - f.lon) * 111e3 * Math.cos((f.lat * Math.PI) / 180)) < 200);
    return twin ? { ...f, same: `kc-fungi:${twin.id}` } : f;
  });
}

export const toEntity = (f: Find): Entity => ({
  id: `kc-fungi:${f.id}`, kind: 'wildlife', source: 'kc-fungi', basis: 'observed', label: f.name, lat: f.lat, lon: f.lon, t: f.t, expires: f.t + (f.src === 'inat' ? 14 : 60) * DAY,
  props: { group: 'Fungus', species: f.species, status: f.status, from: f.src === 'inat' ? 'iNaturalist' : 'Mushroom Observer', lastUpdated: f.updated, precision: f.approx ? 'approximate' : 'about 100 m', image: f.image, attribution: f.attribution, url: f.url, same: f.same },
});

export default defineAdapter({
  id: 'kc-fungi',
  version: 2, // 2: last updated
  intervalMs: 3 * 3600e3,
  async poll(ctx) {
    const now = Date.now(), fields = '(id:!t,updated_at:!t,quality_grade:!t,time_observed_at:!t,location:!t,obscured:!t,taxon:(name:!t,preferred_common_name:!t,default_photo:(url:!t,license_code:!t,attribution:!t)),photos:(url:!t,license_code:!t,attribution:!t))';
    const inat = await ctx.json<any>(`https://api.inaturalist.org/v2/observations?nelat=${B.north}&nelng=${B.east}&swlat=${B.south}&swlng=${B.west}&iconic_taxa=Fungi&d1=${localDate(now - 14 * DAY)}&captive=false&geo=true&quality_grade=research,needs_id&order_by=observed_on&order=desc&per_page=200&fields=${fields}`, { timeoutMs: 40000 });
    let mo: any[] = [], moErr: unknown;
    try {
      const d = await ctx.json<any>(`https://mushroomobserver.org/api2/observations?north=${B.north}&south=${B.south}&east=${B.east}&west=${B.west}&date=${localDate(now - 60 * DAY)}-${localDate(now)}&detail=high&format=json`, { timeoutMs: 40000, headers: { 'User-Agent': 'living-kc/1.0' } });
      mo = d?.results ?? [];
    } catch (e) { moErr = e; } // one source down must not empty the layer
    const finds = merge([...(inat.results ?? []).map((o: any) => fromInat(o, now)), ...mo.map((o) => fromMo(o, now))].filter(Boolean) as Find[]);
    let asked = 0;
    for (const f of finds) {
      if (f.image || asked >= 300) continue;
      if (ctx.cacheGet('wp-photo:' + f.species) === undefined) asked++;
      const p = await fromWikipedia(ctx, f.species); if (p) { f.image = p.image; f.attribution = p.attribution; }
    }
    ctx.setEntities(finds.map(toEntity));
    ctx.env('fungi', { inaturalist: finds.filter((f) => f.src === 'inat').length, mushroomObserver: finds.filter((f) => f.src === 'mo').length, mushroomObserverError: moErr ? String(moErr).slice(0, 120) : undefined }, now);
  },
});
