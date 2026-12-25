import { defineAdapter, distM } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { updated as day, updatedAt } from '../culture/_updated.ts';

/**
 * The "Rail traffic" layer: how many trains a day the crossing inventory reports, and where the rail yards are.
 *
 * Crossings: FRA Crossing Inventory (Form 6180.71), current records, data.transportation.gov dataset m2f8-22s6.
 *   Open, public crossings only. Every at-grade one; bridges over or under only when a train count is reported.
 *   Field meanings follow the FRA instructions for the form (Part II, item 1): day thru (6 AM to 6 PM), night thru (6 PM to
 *   6 AM), switching (per day, whatever the dataset's own column note says) and urban rapid transit movements are separate
 *   movements and add up. The passenger count is NOT added: passenger and commuter trains are already counted as thru trains.
 *   These are figures railroads and states filed, often years ago. They are not live and are marked 'estimated'.
 * Yards: North American Rail Network "Rail Yards" (FRA, distributed by BTS in the National Transportation Atlas Database).
 *   The data is yard track lines; each yard is shown as one point on its longest piece of track.
 */
const DAY = 86400e3, B = CITY.bounds;
export const CROSSINGS = 'https://data.transportation.gov/resource/m2f8-22s6.json';
export const YARDS = 'https://services.arcgis.com/xOi1kZaI0eWDREZv/arcgis/rest/services/NTAD_Rail_Yards/FeatureServer/0';
const YARDS_PAGE = 'https://www.arcgis.com/home/item.html?id=e8579994d57049a6a702c3fa4af01fcf';
const report = (id: string) => `https://safetydata.fra.dot.gov/OfficeofSafety/PublicSite/Crossing/Crossing.aspx?phasetype=C&rpttype=I&txtcrossingnum=${encodeURIComponent(id)}`;
export const MAX_CROSSINGS = 1500;
const FETCH_LIMIT = 5000, SAME_YARD_M = 5000;

/** Only these columns are asked for: the records also carry contact numbers and free-text notes, which are not wanted. */
export const COLUMNS = ['crossingid', 'revisiondate', 'railroadname', 'street', 'highwayname', 'cityname', 'crossingtype', 'crossingposition', 'crossingclosed', 'latitude', 'longitude',
  'totaldaylightthrutrains', 'totalnighttimethrutrains', 'totalswitchingtrains', 'totaltransittrains', 'trainsperweek', 'trainsperyear', 'numberpassengertrainperday', 'maximumtimetablespeed'];

type Row = Record<string, string | undefined>;

const num = (v: unknown) => (v == null || v === '' || !Number.isFinite(Number(v)) || Number(v) < 0 ? undefined : Number(v));

/** Reported movements a day, or undefined when the record has no count at all. */
export function trainsADay(r: Row): number | undefined {
  const parts = [r.totaldaylightthrutrains, r.totalnighttimethrutrains, r.totalswitchingtrains, r.totaltransittrains].map(num);
  return parts.every((p) => p === undefined) ? undefined : parts.reduce<number>((a, p) => a + (p ?? 0), 0);
}

/** Title case for names filed in capitals; names that already have lower case are left as filed. */
export function titled(s: string): string {
  const t = s.replace(/\s+/g, ' ').trim();
  if (/[a-z]/.test(t)) return t;
  return t.toLowerCase().replace(/(^|[\s\-/(.])([a-z])/g, (_, a, c) => a + c.toUpperCase()).replace(/\b(Kcs|Bnsf|Kc|Ks|Up|Ns|Us|Ne|Nw|Se|Sw)\b/g, (w) => w.toUpperCase());
}

const POSITION: Record<string, string> = { 'At Grade': 'Road crosses the tracks at street level', 'RR Over': 'Railroad bridge over the road', 'RR Under': 'Road bridge over the railroad' };

/**
 * Kansas City Terminal's tracks end near the Blue River, west of 94.40 W. Six of its records are filed up to 25 km east of there
 * (Genessee Street, which is in the West Bottoms, among them), so their positions are wrong and they are left out.
 */
export const misplaced = (r: Row) => /^Kansas City Terminal/i.test(r.railroadname ?? '') && Number(r.longitude) > -94.4;

export function crossings(rows: Row[], max = MAX_CROSSINGS): { entities: Entity[]; dropped: number } {
  const kept: { n: number; e: Entity }[] = [];
  for (const r of rows) {
    const id = r.crossingid, lat = Number(r.latitude), lon = Number(r.longitude), pos = String(r.crossingposition ?? '');
    if (!id || r.crossingtype !== 'Public' || r.crossingclosed !== 'No' || !POSITION[pos] || !inBounds(lat, lon) || misplaced(r)) continue;
    const n = trainsADay(r), weekly = num(r.trainsperweek);
    if (pos !== 'At Grade' && !n && !weekly) continue;
    const road = titled(r.street || r.highwayname || ''), year = num(r.trainsperyear);
    const counted = year && year >= 1970 && year <= new Date().getFullYear() ? String(year) : undefined;
    const revised = Date.parse(`${r.revisiondate ?? ''}Z`);
    const trains = n ? String(n) : weekly ? `Less than 1 (about ${weekly} a week)` : n === 0 ? 'None reported' : 'Not reported';
    const passenger = num(r.numberpassengertrainperday), speed = num(r.maximumtimetablespeed);
    const props = Object.fromEntries(Object.entries({
      type: POSITION[pos],
      railroad: r.railroadname,
      trainsADay: trains,
      ofWhichPassenger: passenger && n && passenger <= n ? String(passenger) : undefined,
      countAsOf: counted ?? 'Count year not given',
      topSpeed: speed ? `${speed} mph` : undefined,
      note: 'Figures filed in the federal inventory, not a live count',
      from: 'Federal Railroad Administration crossing inventory',
      lastUpdated: day(r.revisiondate ?? ''),
      url: report(id),
    }).filter(([, v]) => v != null && v !== ''));
    const what = pos === 'At Grade' ? 'Railroad crossing' : pos === 'RR Over' ? 'Rail bridge' : 'Bridge over the tracks';
    kept.push({ n: n ?? 0, e: { id: `kc-rail:x:${id}`, kind: 'place', source: 'kc-rail', basis: 'estimated', label: road ? `${what}, ${road}` : what, lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5, t: Number.isFinite(revised) ? revised : 0, props } });
  }
  // If there are ever too many for one layer, the busiest stay.
  kept.sort((a, b) => b.n - a.n);
  return { entities: kept.slice(0, max).map((k) => k.e), dropped: Math.max(0, kept.length - max) };
}

const OWNERS: Record<string, string> = { BNSF: 'BNSF Railway', UP: 'Union Pacific', NS: 'Norfolk Southern', CPKC: 'Canadian Pacific Kansas City' };

/** The point half way along a line, as [lat, lon], and the line's length in metres. */
export function halfway(path: number[][]): { at: [number, number]; m: number } | null {
  if (!path?.length) return null;
  const seg = path.slice(1).map((p, i) => distM(path[i][1], path[i][0], p[1], p[0])), total = seg.reduce((a, d) => a + d, 0);
  let left = total / 2;
  for (let i = 0; i < seg.length; i++) {
    if (left <= seg[i] && seg[i] > 0) { const f = left / seg[i], a = path[i], b = path[i + 1]; return { at: [a[1] + (b[1] - a[1]) * f, a[0] + (b[0] - a[0]) * f], m: total }; }
    left -= seg[i];
  }
  return { at: [path[0][1], path[0][0]], m: total };
}

/** "Mill St (BNSF)" reads as "Mill St yard (BNSF)". */
const yardLabel = (name: string) => name.replace(/^(.*?)(\s*\([^)]*\))?$/, '$1 yard$2');

/** One place per yard: pieces with the same owner and name (with or without "Yard") close together are the same yard. */
export function yards(features: any[], updated: number | undefined, now: number): Entity[] {
  type Yard = { name: string; code: string; owner: string; at: [number, number]; m: number; oid: number };
  const pieces: Yard[] = [];
  for (const f of features) {
    const a = f.attributes ?? {}, code = String(a.RROWNER1 ?? '').trim();
    const name = titled(String(a.YARDNAME ?? '')).replace(/\s+Yard\b/i, '').trim();
    const best = (f.geometry?.paths ?? []).map(halfway).filter(Boolean).sort((x: any, y: any) => y.m - x.m)[0];
    if (!name || !best) continue;
    const owner = OWNERS[code] ?? (a.RROWNER1_NAME ? titled(String(a.RROWNER1_NAME)).replace(/\bLlc\b/, 'LLC') : code);
    pieces.push({ name, code, owner, at: best.at, m: best.m, oid: Number(a.OBJECTID) });
  }
  // Longest first, so a yard's marker sits on its main body of track.
  pieces.sort((a, b) => b.m - a.m);
  const found: Yard[] = [];
  for (const p of pieces) if (!found.some((y) => y.code === p.code && y.name.toLowerCase() === p.name.toLowerCase() && distM(y.at[0], y.at[1], p.at[0], p.at[1]) < SAME_YARD_M)) found.push(p);
  return found.filter((y) => inBounds(y.at[0], y.at[1])).map((y) => ({
    id: `kc-rail:yard:${y.oid}`, kind: 'place', source: 'kc-rail', basis: 'observed', label: yardLabel(y.name), lat: Math.round(y.at[0] * 1e5) / 1e5, lon: Math.round(y.at[1] * 1e5) / 1e5, t: updated ?? now,
    props: Object.fromEntries(Object.entries({
      type: 'Rail yard',
      railroad: y.owner,
      from: 'North American Rail Network (FRA and BTS)',
      lastUpdated: updatedAt(updated),
      url: YARDS_PAGE,
    }).filter(([, v]) => v != null && v !== '')),
  }));
}

export default defineAdapter({
  id: 'kc-rail',
  version: 2, // 2: last updated
  intervalMs: DAY,
  staleAfterMs: 7 * DAY,
  async poll(ctx) {
    const now = Date.now(), failed: string[] = [], counts = { crossings: 0, yards: 0, dropped: 0 };
    try {
      const q = new URLSearchParams({
        $select: COLUMNS.join(','),
        $where: `statecode in('20','29') AND crossingtype='Public' AND crossingclosed='No' AND latitude::number between ${B.south} and ${B.north} AND longitude::number between ${B.west} and ${B.east}`,
        $order: 'crossingid', $limit: String(FETCH_LIMIT),
      });
      const rows = await ctx.json<Row[]>(`${CROSSINGS}?${q}`, { timeoutMs: 60000 });
      if (rows.length >= FETCH_LIMIT) throw new Error('more crossings than one request holds');
      const c = crossings(rows);
      if (!c.entities.length) throw new Error('no crossings returned');
      ctx.setEntities(c.entities, 'crossings');
      counts.crossings = c.entities.length; counts.dropped = c.dropped;
    } catch (e) { failed.push(`crossings: ${(e as Error).message}`); }
    try {
      const meta = await ctx.json<any>(`${YARDS}?f=json`, { timeoutMs: 40000 });
      const q = new URLSearchParams({ where: '1=1', geometry: `${B.west},${B.south},${B.east},${B.north}`, geometryType: 'esriGeometryEnvelope', inSR: '4326', spatialRel: 'esriSpatialRelIntersects', outFields: 'OBJECTID,YARDNAME,RROWNER1,RROWNER1_NAME', returnGeometry: 'true', outSR: '4326', f: 'json' });
      const d = await ctx.json<any>(`${YARDS}/query?${q}`, { timeoutMs: 40000 });
      if (d?.error) throw new Error(d.error.message);
      if (d?.exceededTransferLimit) throw new Error('more yard pieces than one request holds');
      const y = yards(d.features ?? [], Number(meta?.editingInfo?.dataLastEditDate) || undefined, now);
      if (!y.length) throw new Error('no yards returned');
      ctx.setEntities(y, 'yards');
      counts.yards = y.length;
    } catch (e) { failed.push(`yards: ${(e as Error).message}`); }
    if (failed.length === 2) throw new Error(failed.join('; '));
    for (const f of failed) ctx.log(f);
  },
});
