import { defineAdapter, ts, plain, localDate, localTime } from '../../core/adapter.ts';
import { BOUNDS, CENTER, inBounds, type CityEvent, type Entity } from '../../../../shared/model.ts';
import { fromInat, fromWikipedia } from './_photos.ts';
import { CITY } from '../../../../shared/city.ts';

const ICON: Record<string, string> = { Aves: 'Bird', Mammalia: 'Mammal', Reptilia: 'Reptile', Amphibia: 'Amphibian', Actinopterygii: 'Fish', Insecta: 'Insect', Arachnida: 'Spider', Mollusca: 'Mollusk', Plantae: 'Plant', Fungi: 'Fungus', Animalia: 'Animal', Chromista: 'Seaweed', Protozoa: 'Slime mold' };
const r3 = (v: number) => Math.round(v * 1000) / 1000;

/**
 * iNaturalist, last 48 hours, or the number of days a city sets (city.json wildlife.days, up to wildlife.max sightings, newest first). People are excluded, positions are rounded to about 100 m, and whatever iNaturalist
 * obscured (threatened species, observer's choice) stays obscured. No observer names; photos only when CC0.
 */
const inat = defineAdapter({
  id: 'inaturalist',
  intervalMs: 15 * 60e3,
  async poll(ctx) {
    const now = Date.now(), fields = '(id:!t,quality_grade:!t,time_observed_at:!t,location:!t,obscured:!t,uri:!t,taxon:(name:!t,preferred_common_name:!t,iconic_taxon_name:!t,threatened:!t,default_photo:(url:!t,license_code:!t,attribution:!t)),photos:(url:!t,license_code:!t,attribution:!t))';
    const days = CITY.wildlife?.days ?? 2, keep = days === 2 ? 50 * 36e5 : days * 864e5;
    const base = `https://api.inaturalist.org/v2/observations?nelat=${BOUNDS.north}&nelng=${BOUNDS.east}&swlat=${BOUNDS.south}&swlng=${BOUNDS.west}&d1=${localDate(now - days * 864e5)}&order_by=created_at&order=desc&captive=false&geo=true&without_taxon_id=43584&quality_grade=research,needs_id&per_page=200&fields=${fields}`;
    let rows: any[] = [], total = 0;
    if (days === 2) {
      // animals first: they are what moves through the city
      const [a, b] = [await ctx.json(base + '&iconic_taxa=Aves,Mammalia,Reptilia,Amphibia,Actinopterygii,Mollusca,Animalia,Insecta,Arachnida', { timeoutMs: 40000 }), await ctx.json(base.replace('per_page=200', 'per_page=80') + '&iconic_taxa=Plantae,Fungi,Chromista,Protozoa', { timeoutMs: 40000 })];
      rows = [...a.results, ...b.results]; total = (a.total_results ?? 0) + (b.total_results ?? 0);
    } else {
      // a longer window: page newest first by id, a second apart (iNaturalist asks for about one request a second)
      const max = CITY.wildlife?.max ?? 1500, page = base.replace('order_by=created_at', 'order_by=id');
      for (let below = 0; rows.length < max; ) {
        const d = await ctx.json<any>(page + (below ? `&id_below=${below}` : ''), { timeoutMs: 40000 }); total = Math.max(total, d.total_results ?? 0);
        const r = d.results ?? []; rows.push(...r); if (r.length < 200) break;
        below = r[r.length - 1].id; await new Promise((ok) => setTimeout(ok, 1100));
      }
      rows = rows.slice(0, max);
    }
    const out: Entity[] = [];
    for (const o of rows) {
      const t = ts(o.time_observed_at), [lat, lon] = String(o.location ?? '').split(',').map(Number); if (!t || !o.taxon || !Number.isFinite(lat) || !inBounds(lat, lon) || now - t > keep || t > now + 36e5) continue;
      const common = o.taxon.preferred_common_name as string | undefined, photo = fromInat(o), group = ICON[o.taxon.iconic_taxon_name] ?? 'Living thing';
      out.push({
        id: 'inaturalist:' + o.id, kind: 'wildlife', source: 'inaturalist', basis: 'observed', label: common ?? o.taxon.name, lat: o.obscured ? Math.round(lat * 10) / 10 : r3(lat), lon: o.obscured ? Math.round(lon * 10) / 10 : r3(lon), t, expires: t + keep,
        props: { group, species: o.taxon.name, status: o.quality_grade === 'research' ? 'Identification confirmed' : 'Awaiting identification', threatened: o.taxon.threatened || undefined, obscured: o.obscured || undefined, precision: o.obscured ? 'hidden within about 20 km' : 'about 100 m', image: photo?.image, attribution: photo?.attribution, photoPage: (o.photos ?? []).length && !(photo && !photo.attribution.startsWith('Typical')) ? `https://www.inaturalist.org/observations/${o.id}` : undefined, url: `https://www.inaturalist.org/observations/${o.id}` },
      });
    }
    // no open photo of the sighting or the species on iNaturalist: try the species' Wikipedia image (cached, a few new species a poll)
    let asked = 0;
    for (const e of out) {
      if (e.props.image || asked >= 300) continue;
      const hit = ctx.cacheGet('wp-photo:' + e.props.species); if (hit === undefined) asked++;
      const p = await fromWikipedia(ctx, String(e.props.species)); if (p) { e.props.image = p.image; e.props.attribution = p.attribution; }
    }
    ctx.setEntities(out);
    const groups: Record<string, number> = {}; for (const e of out) groups[e.props.group as string] = (groups[e.props.group as string] ?? 0) + 1;
    ctx.env('wildlife', { observations: total, days, shown: out.length, groups }, out.length ? Math.max(...out.map((e) => e.t)) : now);
  },
});

const ebird = defineAdapter({
  id: 'ebird',
  intervalMs: 30 * 60e3,
  requires: ['EBIRD_API_KEY'],
  async poll(ctx) {
    const headers = { 'x-ebirdapitoken': ctx.secret('EBIRD_API_KEY')! }, q = `lat=${CENTER.lat.toFixed(3)}&lng=${CENTER.lon.toFixed(3)}&dist=30&back=2&maxResults=400`;
    const [recent, notable] = [await ctx.json<any[]>(`https://api.ebird.org/v2/data/obs/geo/recent?${q}&hotspot=true`, { headers }), await ctx.json<any[]>(`https://api.ebird.org/v2/data/obs/geo/recent/notable?${q}&hotspot=true&detail=simple`, { headers })];
    const rare = new Set(notable.map((o) => o.speciesCode)), seen = new Set<string>(), out: Entity[] = [], ev: CityEvent[] = [];
    for (const o of [...notable, ...recent]) {
      const t = localTime(o.obsDt), key = o.locId + o.speciesCode; if (!t || o.locationPrivate || o.obsValid === false || seen.has(key) || !inBounds(o.lat, o.lng)) continue; seen.add(key);
      out.push({ id: `ebird:${key}`, kind: 'wildlife', source: 'ebird', basis: 'observed', label: o.comName, lat: o.lat, lon: o.lng, t, expires: t + 50 * 36e5, props: { group: 'Bird', species: o.sciName, count: o.howMany, place: plain(o.locName, 60), notable: rare.has(o.speciesCode) || undefined, url: `https://ebird.org/hotspot/${o.locId}` } });
      if (rare.has(o.speciesCode) && !ev.some((x) => x.props.code === o.speciesCode)) ev.push({ id: `ebird:rare-${o.speciesCode}-${localDate(t)}`, kind: 'wildlife', source: 'ebird', title: `Rare bird: ${o.comName} at ${plain(o.locName, 50)}`, lat: o.lat, lon: o.lng, place: plain(o.locName, 60), t, severity: 1, basis: 'observed', expires: t + 2 * 864e5, url: `https://ebird.org/hotspot/${o.locId}`, props: { code: o.speciesCode, species: o.sciName } });
    }
    ctx.setEntities(out.slice(0, 400)); ctx.setEvents(ev.slice(0, 30));
  },
});

export default [inat, ebird];
