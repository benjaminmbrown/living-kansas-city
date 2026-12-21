import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/**
 * Kansas City radio stations, one marker at each station's licensed transmitter, with a Listen button where a stream is known.
 *
 * Stations: Wikipedia's lists of radio stations in Missouri and Kansas, cities of license in the metro (read 2026-12-21).
 * Transmitter sites: FCC contours API (geo.fcc.gov/api/contours, antenna_lat/antenna_lon of the licensed record, public domain),
 * except KOJH-LP, a low-power station the API does not cover, placed at its Radio Browser location (marked approx).
 * Streams: Radio Browser (radio-browser.info, data free to use). A stream is linked only when the station's own call sign appears
 * in its Radio Browser entry; frequency-only matches turned up stations in other states and were dropped. The stream address is
 * refreshed from Radio Browser every day, and only https streams that passed Radio Browser's last check are offered (an http
 * stream cannot play on an https page).
 * Websites: Wikidata (P856, CC0) where it has one.
 */
type Station = { call: string; freq: string; city: string; lat: number; lon: number; rb?: string; web?: string; site?: 'approx' };
export const STATIONS: Station[] = [
  {call: "KBEQ-FM", freq: "104.3 FM", city: "Kansas City, MO", lat: 39.08306, lon: -94.48051},
  {call: "KCFX", freq: "101.1 FM", city: "Harrisonville, MO", lat: 39.02223, lon: -94.51384},
  {call: "KCKC", freq: "102.1 FM", city: "Kansas City, MO", lat: 39.11389, lon: -94.6794},
  {call: "KCMO", freq: "710 AM", city: "Kansas City, MO", lat: 39.31889, lon: -94.4969},
  {call: "KCTE", freq: "1510 AM", city: "Independence, MO", lat: 39.07056, lon: -94.44968, rb: "c5485fbe-092b-4e53-b4b4-fdf08a204393"},
  {call: "KCUR-FM", freq: "89.3 FM", city: "Kansas City, MO", lat: 39.08306, lon: -94.48051, rb: "b18e21f1-e48c-4376-b17f-8cdbf20baca1", web: "https://www.kcur.org"},
  {call: "KCXL", freq: "1140 AM", city: "Liberty, MO", lat: 39.23833, lon: -94.39995, rb: "6b80b139-be15-40ba-a7e6-60772659df47"},
  {call: "KDMR", freq: "1190 AM", city: "Kansas City, MO", lat: 39.06361, lon: -94.51051},
  {call: "KJNW", freq: "88.5 FM", city: "Kansas City, MO", lat: 39.07334, lon: -94.48523, web: "http://life885.com/"},
  {call: "KKFI", freq: "90.1 FM", city: "Kansas City, MO", lat: 39.08473, lon: -94.47995, web: "http://www.kkfi.org/"},
  {call: "KLRX", freq: "97.3 FM", city: "Lee's Summit, MO", lat: 39.09056, lon: -94.4719, web: "http://www.klove.com/"},
  {call: "KMVG", freq: "890 AM", city: "Gladstone, MO", lat: 39.18445, lon: -94.45801},
  {call: "KMXV", freq: "93.3 FM", city: "Kansas City, MO", lat: 39.01584, lon: -94.5069},
  {call: "KOJH-LP", freq: "104.7 FM", city: "Kansas City, MO", lat: 39.10095, lon: -94.58204, site: "approx", rb: "680d17ba-bcf4-4e9b-94e5-7bf21b1066be", web: "https://www.kojhfm.org/"},
  {call: "KPRS", freq: "103.3 FM", city: "Kansas City, MO", lat: 39.01584, lon: -94.5069},
  {call: "KPRT", freq: "1590 AM", city: "Kansas City, MO", lat: 39.06806, lon: -94.53634},
  {call: "KWJC", freq: "91.9 FM", city: "Liberty, MO", lat: 39.12306, lon: -94.39023, web: "https://www.air1.com/"},
  {call: "KZPT", freq: "99.7 FM", city: "Kansas City, MO", lat: 39.02223, lon: -94.51384},
  {call: "WDAF-FM", freq: "106.5 FM", city: "Liberty, MO", lat: 39.07334, lon: -94.48523, web: "http://www.1065thewolf.com/"},
  {call: "WHB", freq: "810 AM", city: "Kansas City, MO", lat: 39.30583, lon: -94.57523, rb: "1350a6dd-bca2-498a-a961-eea13ce281e0"},
  {call: "KCCV-FM", freq: "92.3 FM", city: "Olathe, KS", lat: 38.93611, lon: -94.84496, web: "http://www.bottradionetwork.com"},
  {call: "KCHZ", freq: "95.7 FM", city: "Ottawa, KS", lat: 39.0125, lon: -95.02969},
  {call: "KCMO-FM", freq: "94.9 FM", city: "Shawnee, KS", lat: 39.09056, lon: -94.4719},
  {call: "KCZZ", freq: "1480 AM", city: "Mission, KS", lat: 39.06806, lon: -94.70274},
  {call: "KDTD", freq: "1340 AM", city: "Kansas City, KS", lat: 39.11389, lon: -94.6794},
  {call: "KFKF-FM", freq: "94.1 FM", city: "Kansas City, KS", lat: 39.01584, lon: -94.5069},
  {call: "KKLO", freq: "1410 AM", city: "Leavenworth, KS", lat: 39.27333, lon: -94.90774},
  {call: "KMBZ-FM", freq: "98.1 FM", city: "Kansas City, KS", lat: 39.07334, lon: -94.48523},
  {call: "KQRC-FM", freq: "98.9 FM", city: "Leavenworth, KS", lat: 39.02223, lon: -94.51384},
  {call: "KYYS", freq: "1250 AM", city: "Kansas City, KS", lat: 39.185, lon: -94.45801, rb: "424b1c2b-3984-40e1-a521-f64437c9bb89"}
];

const MIRRORS = ['de1', 'de2', 'fi1'].map((m) => `https://${m}.api.radio-browser.info`);
const DAY = 86400e3;

/** Stations that share a tower sit a few metres apart around it, so each marker can be clicked. */
export function spread(list: Station[]) {
  const at = new Map<string, number>(), n = new Map<string, number>();
  for (const s of list) { const k = `${s.lat},${s.lon}`; n.set(k, (n.get(k) ?? 0) + 1); }
  return list.map((s) => {
    const k = `${s.lat},${s.lon}`, total = n.get(k)!, i = at.get(k) ?? 0; at.set(k, i + 1);
    if (total === 1) return { ...s };
    const a = (2 * Math.PI * i) / total, r = 0.0006; // about 60 m
    return { ...s, lat: s.lat + r * Math.sin(a), lon: s.lon + (r * Math.cos(a)) / Math.cos((s.lat * Math.PI) / 180) };
  });
}

export function entities(streams: Map<string, { url: string; ok: boolean }>, t: number): Entity[] {
  return spread(STATIONS).filter((s) => inBounds(s.lat, s.lon)).map((s) => {
    const st = s.rb ? streams.get(s.rb) : undefined, stream = st?.ok && st.url.startsWith('https://') ? st.url : undefined;
    return {
      id: `kc-radio:${s.call}`, kind: 'place' as const, source: 'kc-radio', basis: 'observed' as const, label: `${s.call} ${s.freq}`, lat: s.lat, lon: s.lon, t,
      props: { frequency: s.freq, licensedTo: s.city, transmitter: s.site === 'approx' ? 'Approximate location' : 'FCC licensed site', stream, url: s.web, listen: stream ? `${s.call} ${s.freq}` : undefined },
    };
  });
}

export default defineAdapter({
  id: 'kc-radio',
  intervalMs: DAY,
  staleAfterMs: 7 * DAY,
  async poll(ctx) {
    const ids = STATIONS.flatMap((s) => (s.rb ? [s.rb] : [])), streams = new Map<string, { url: string; ok: boolean }>();
    let last: unknown;
    for (const m of MIRRORS) {
      try {
        const rows = await ctx.json<any[]>(`${m}/json/stations/byuuid?uuids=${ids.join(',')}`, { timeoutMs: 20000, headers: { 'User-Agent': 'living-kc/1.0' } });
        for (const r of rows) streams.set(r.stationuuid, { url: String(r.url_resolved || r.url || ''), ok: r.lastcheckok === 1 });
        last = undefined; break;
      } catch (e) { last = e; }
    }
    if (last) throw last;
    ctx.setEntities(entities(streams, Date.now()));
  },
});
