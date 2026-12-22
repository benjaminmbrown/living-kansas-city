/**
 * Subdivision and apartment complex names for the map's lettering, as small static files the page reads by view.
 *
 *   python cities/kansas-city/bake/names_osm.py <region.osm.pbf> osm.json
 *   CITY=kansas-city npx tsx cities/kansas-city/bake/names.ts osm.json cities/kansas-city/static/names [shapes.json]
 *
 * shapes.json, when asked for, holds each label with the outlines and tags of the records it was made from, for details.py.
 *
 * Sources: OpenStreetMap (landuse=residential, building=apartments, place=neighbourhood) and Platte County's recorded
 * subdivisions with their lot counts. The same name nearby is one label, plat wording is taken off, and names already on
 * the map as a town or neighborhood are left out. Plats of a few lots are left out, since those are often a family's own land.
 */
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { toX, toZ } from '../../../shared/geo.ts';
import { inBounds } from '../../../shared/model.ts';

/** `k` is the OSM tag or the county's plat type, `r` OSM's residential=*, `a` square metres (0 when mapped as a point). */
export interface Raw { src: 'osm' | 'platte'; k: string; r?: string | null; n: string; lat: number; lon: number; a: number; lots?: number; id?: string; g?: number[][][]; web?: string; wd?: string; wc?: string; cv?: number }
/** One label: metres from the centre, area in square metres, and whether it is an apartment complex. */
export interface Name { n: string; x: number; z: number; a: number; c: boolean; id?: string; of?: Raw[] }
/** name, x, z, size in metres (the square root of the area), 1 for a complex, and the id its details are kept under */
export type Row = [string, number, number, number, 0 | 1, string?];

const MIN_AREA = 25e3, MIN_PLATTE_AREA = 12e3, MIN_RURAL = 200e3, MIN_LOTS = 8, NEAR = 2000, PLACE_NEAR = 4000, CELL = 8000;
const ORD = String.raw`(?:\d+\s*(?:st|nd|rd|th)|(?:twenty|thirty)?[ -]?(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth)|tenth|eleventh|twelfth|(?:thir|four|fif|six|seven|eigh|nine)teenth|twentieth|thirtieth)`;
const LEADING = /^(?:final|amended|corrected)?\s*(?:re-?plat|relplat|resurvey|plat|lot split|lots?|tracts?|blocks?|phase|minor subdivision|survey)\b/i;
const PLAT = new RegExp(String.raw`[\s,:–-]*(?:\b${ORD}\s*)?\b(?:an?\s+)?(?:final\s+)?(?:${ORD}\s*plat|re-?plat|relplat|resurvey|lot split|plat|phase|(?:lots?|tracts?|blocks?|units?|sections?|s-)\s*(?:- )?(?:\d|[a-z]\b)|no\.?\s*\d)(?![a-z]).*$`, 'i');
const TAIL = new RegExp(String.raw`(?<!\b(?:on|at|and|of|&))[\s,–-]+(?:${ORD}(?: addi?tion)?|[ivx]+|[1-9])$`, 'i');
const BUILDING = /(?:^|[\s,-]+)\b(?:(?:buildi\w+|bldg)\.?\s*#?\w{1,3}|(?:office\s*(?:\/|and|&)\s*)?club\s?house|office)$/i;
const GENERIC = /^(?:the\s+)?(?:apartments?|house|home|homestead|country home|residences?|townhomes|condominiums|subdivision|clubhouse|leasing|core|town center)$/i;
/** Homes for care or refuge are not neighborhoods, and a shelter's place is not ours to point out. */
const CARE = /\b(?:nursing|assisted living|rehabilitation|hospice|memory care|shelter|refuge|rose brooks|hope house|safe ?home|safe ?haven|transitional|recovery|halfway|group home|treatment)\b/i;
const FARMSTEAD = /(?:'s|s') (?:farm|place|house|ranch|homestead)$|\b(?:residence|homestead)$/i;
/** A plat recorded under a person's or a firm's name rather than a place's. */
const person = (n: string) => /^[A-Z]\.? ?[A-Z]\.? (?!Acres|Estates|Addition)[A-Z][a-z]+/.test(n) || /\band sons\b|\b(?:brothers|bros)\.?$|\bestate$/i.test(n);
const TRADE = /\b(?:plaza|business|industrial|\w*center|centre|church|soccer|baseball|athletic|airworld|logistics|hospital|school|bank|storage|office|commercial|retail|market|marketplace|shops|shopping|hotel|airport|cemetery|corporate|detention|complex|casino|fire station|city hall|medical|tech|auto|chapel of|horizons|warehouse|marina|roadway)\b/i;
const COMPLEX = /\b(?:apartments?|apts?|lofts?|condominiums?|condos?|flats|towers?|mobile home|town ?hom?es?|town ?houses?)\b/i;

/** Neighborhoods mapped as an area: the map bake letters only the ones mapped as a point. */
const AREAS = /^place=(neighbourhood|quarter)$/;

const SMALL = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'in', 'of', 'on', 'the', 'to']);
/** Names recorded in capitals, in the usual case. */
const recase = (s: string) => s.toLowerCase().split(' ').map((w, i) => i && SMALL.has(w) ? w : /^[ivx]+$/.test(w) ? w.toUpperCase() : w.replace(/(^|[-/(.])([a-z])/g, (_, a, b) => a + b.toUpperCase()).replace(/^(Mc|O')([a-z])/, (_, a, b) => a + b.toUpperCase())).join(' ');

/** The name people use, without plat numbers, lots, phases and building numbers; null when nothing of a name is left. */
export function clean(raw: string): string | null {
  let s = raw.split(';')[0].replace(/[‘’]/g, "'").replace(/\([^)]*\)|_/g, ' ').replace(/\s+/g, ' ').trim();
  if (LEADING.test(s) || CARE.test(s)) return null;
  s = s.replace(new RegExp(`^${ORD} addition to `, 'i'), '').replace(PLAT, '');
  for (let was = ''; was !== s;) { was = s; s = s.replace(BUILDING, '').replace(TAIL, '').replace(/[\s,:–-]+$/, ''); }
  if ((!/[a-z]/.test(s) || !/[A-Z]/.test(s)) && (s.includes(' ') || s.length > 4)) s = recase(s);
  if (/\S \S.* subdivision$/i.test(s) && !/\b(?:road|street|avenue|drive|lane) subdivision$/i.test(s)) s = s.replace(/ subdivision$/i, '');
  if (s.length < 3 || s.length > 40 || !/[a-z]{2}/i.test(s) || GENERIC.test(s) || new RegExp(`^${ORD}$`, 'i').test(s)) return null;
  return s;
}

/** What makes two spellings the same name. */
const key = (n: string) => n.toLowerCase().replace(/&/g, ' and ').replace(/['.]/g, '').replace(/[^a-z0-9]+/g, ' ').replace(/^ ?the /, '').replace(/^kansas city /, '').replace(/ (?:subdivision|apartments?|apts?|apartment homes)$/, '').trim();

function usable(r: Raw, n: string): boolean {
  if (r.src === 'platte') return /^(Subdivision|Condominium)$/.test(r.k) && (r.lots ?? 0) >= MIN_LOTS && r.a >= MIN_PLATTE_AREA && !TRADE.test(n) && !person(n);
  if (r.k === 'building=apartments') return true;
  if (r.k === 'building=residential') return COMPLEX.test(n);
  if (AREAS.test(r.k)) return r.a >= MIN_AREA;
  if (r.k !== 'landuse=residential' || FARMSTEAD.test(n) || (!isComplex(r, n) && person(n))) return false;
  return r.a >= (r.r === 'rural' ? MIN_RURAL : isComplex(r, n) ? 0 : MIN_AREA) && (r.a > 0 || isComplex(r, n));
}
const isComplex = (r: Raw, n: string) => r.k.startsWith('building=') || /^(apartments|condominium|trailer_park|mobile)$/.test(r.r ?? '') || COMPLEX.test(n);

export function build(raw: Raw[]): Name[] {
  const on = raw.filter((r) => r.src === 'osm' && r.k.startsWith('place=') && (!r.a || !AREAS.test(r.k))).map((r) => ({ k: key(r.n), x: toX(r.lon), z: toZ(r.lat), d: Math.max(PLACE_NEAR, Math.sqrt(r.a)) }));
  // the county counts the lots: a tract it knows to have only a few is left out whichever source draws it
  const few = raw.filter((r) => r.src === 'platte' && r.lots && r.lots < MIN_LOTS && !raw.some((o) => o.src === 'platte' && o !== r && clean(o.n) === clean(r.n))).map((r) => ({ k: key(clean(r.n) ?? ''), x: toX(r.lon), z: toZ(r.lat), d: NEAR }));
  const by = new Map<string, { r: Raw; n: string; x: number; z: number }[]>();
  for (const r of raw) {
    const n = clean(r.n); if (!n || !usable(r, n)) continue;
    const k = key(n), x = toX(r.lon), z = toZ(r.lat);
    if (!k || [...on, ...few].some((p) => p.k === k && Math.hypot(p.x - x, p.z - z) < p.d)) continue;
    by.set(k, [...(by.get(k) ?? []), { r, n, x, z }]);
  }
  const out: Name[] = [];
  for (const all of by.values()) {
    while (all.length) {
      const g = all.splice(0, 1); // everything of this name within reach of anything already in the group
      for (let i = 0; i < g.length; i++) for (let j = all.length - 1; j >= 0; j--) if (Math.hypot(g[i].x - all[j].x, g[i].z - all[j].z) < NEAR) g.push(...all.splice(j, 1));
      const sum = (s: Raw['src']) => g.filter((m) => m.r.src === s).reduce((t, m) => t + m.r.a, 0), a = Math.max(sum('osm'), sum('platte'));
      const main = sum('osm') >= sum('platte') ? 'osm' : 'platte', own = g.filter((m) => m.r.src === main), w = own.reduce((t, m) => t + (m.r.a || 1), 0);
      const cx = own.reduce((t, m) => t + m.x * (m.r.a || 1), 0) / w, cz = own.reduce((t, m) => t + m.z * (m.r.a || 1), 0) / w;
      // on the part nearest the middle, so the name of a scattered subdivision never lands on a neighbour
      const at = own.reduce((b, m) => (Math.hypot(m.x - cx, m.z - cz) < Math.hypot(b.x - cx, b.z - cz) ? m : b));
      const named = [...g].sort((p, q) => +(q.r.src === 'osm') - +(p.r.src === 'osm') || q.r.a - p.r.a)[0];
      // the id of the record the label stands on: unique, since each record goes to one label
      out.push({ n: named.n, x: Math.round(at.x), z: Math.round(at.z), a, c: g.every((m) => isComplex(m.r, m.n)), id: at.r.id, of: g.map((m) => m.r) });
    }
  }
  return out.sort((p, q) => q.a - p.a || p.n.localeCompare(q.n));
}

export function cells(list: Name[], cell: number): Record<string, Row[]> {
  const o: Record<string, Row[]> = {};
  for (const p of list) { const row: Row = [p.n, p.x, p.z, Math.round(Math.sqrt(p.a)), p.c ? 1 : 0]; if (p.id) row.push(p.id); (o[`${Math.floor(p.x / cell)}_${Math.floor(p.z / cell)}`] ??= []).push(row); }
  return o;
}

/** ArcGIS features to records. Areas come in Web Mercator square metres, larger than the ground by 1/cos² of the latitude. */
export const plats = (subs: any[], lots: Map<number, number>): Raw[] => subs.filter((f) => f.centroid && f.attributes.CONVEYNAME && inBounds(f.centroid.y, f.centroid.x)).map(({ attributes: a, centroid: c, geometry: g }) => ({ src: 'platte', ...(a.FID != null ? { id: `p${a.FID}` } : {}), ...(g?.rings ? { g: g.rings } : {}), cv: a.CONVEYID, k: a.d_CONVEYTY, n: a.CONVEYNAME, lat: c.y, lon: c.x, a: a.Shape__Area * Math.cos((c.y * Math.PI) / 180) ** 2, lots: lots.get(a.CONVEYID) }));

/** Platte County's recorded subdivisions, each with how many lots it has. */
async function platte(): Promise<Raw[]> {
  const S = 'https://services.arcgis.com/KP64F8Xif9MkUwD4/arcgis/rest/services', { userAgent } = await import('../../../server/src/core/http.ts');
  const get = async (p: string, q: Record<string, string>) => { const r = await fetch(`${S}/${p}/FeatureServer/0/query?${new URLSearchParams({ f: 'json', ...q })}`, { headers: { 'User-Agent': userAgent() } }), d: any = await r.json(); if (!r.ok || d.error || !Array.isArray(d.features)) throw new Error(`${p}: ${r.status} ${JSON.stringify(d.error ?? '')}`); await new Promise((ok) => setTimeout(ok, 1500)); return d; };
  const pages = async (p: string, q: Record<string, string>) => { const out: any[] = []; for (;;) { const d = await get(p, { ...q, resultOffset: String(out.length), resultRecordCount: '1000' }); out.push(...d.features); if (!d.exceededTransferLimit || !d.features.length) return out; } };
  const lots = new Map<number, number>();
  for (const f of await pages('Property_Lots', { where: "d_SCDIV1TY='Lot'", groupByFieldsForStatistics: 'CONVEYID', orderByFields: 'CONVEYID', outStatistics: JSON.stringify([{ statisticType: 'count', onStatisticField: 'FID', outStatisticFieldName: 'lots' }]) })) lots.set(f.attributes.CONVEYID, f.attributes.lots);
  const subs = await pages('Subdivisions', { where: '1=1', outFields: 'FID,CONVEYID,CONVEYNAME,d_CONVEYTY,Shape__Area', returnGeometry: 'true', geometryPrecision: '6', returnCentroid: 'true', outSR: '4326', orderByFields: 'FID' });
  return plats(subs, lots);
}

async function main([osmFile, outDir, shapes]: string[]) {
  const osm: Raw[] = JSON.parse(readFileSync(osmFile, 'utf8')).map((r: any) => ({ src: 'osm', ...r })), pc = await platte();
  // towns named on the map from areas.geojson, whose own point may lie outside the bounds
  const towns: Raw[] = JSON.parse(readFileSync(new URL('../areas.geojson', import.meta.url), 'utf8')).features.map((f: any) => {
    const p: number[][] = f.geometry.coordinates.flat(f.geometry.type === 'Polygon' ? 1 : 2), lon = p.map((q) => q[0]), lat = p.map((q) => q[1]), w = Math.min(...lon), e = Math.max(...lon), s = Math.min(...lat), n = Math.max(...lat);
    return { src: 'osm', k: 'place=town', n: f.properties.name, lat: (s + n) / 2, lon: (w + e) / 2, a: (toX(e) - toX(w)) * (toZ(s) - toZ(n)) };
  });
  const list = build([...osm, ...pc, ...towns]), files = cells(list, CELL);
  mkdirSync(outDir, { recursive: true }); for (const f of readdirSync(outDir)) if (/^(meta|-?\d+_-?\d+)\.json$/.test(f)) rmSync(join(outDir, f));
  let bytes = 0; for (const [k, rows] of Object.entries(files)) { const s = JSON.stringify(rows); bytes += s.length; writeFileSync(join(outDir, k + '.json'), s); }
  writeFileSync(join(outDir, 'meta.json'), JSON.stringify({ cell: CELL, cells: Object.keys(files).sort(), license: 'ODbL 1.0, https://opendatacommons.org/licenses/odbl/1-0/', credit: ['© OpenStreetMap contributors', 'City of Parkville and Platte County, Missouri'] }));
  if (shapes) writeFileSync(shapes, JSON.stringify({ cell: CELL, labels: Object.entries(files).flatMap(([cell, rows]) => rows.map((r) => { const l = list.find((p) => p.id === r[5])!; return { cell, id: r[5], n: r[0], x: r[1], z: r[2], c: !!r[4], of: l.of }; })) }));
  console.log(JSON.stringify({ osm: osm.length, platteInBounds: pc.length, platteWithLots: pc.filter((r) => r.lots).length, platteUsed: pc.filter((r) => { const n = clean(r.n); return n && usable(r, n); }).length, labels: list.length, subdivisions: list.filter((p) => !p.c).length, complexes: list.filter((p) => p.c).length, fromPlatteOnly: list.length - build([...osm, ...towns]).length, files: Object.keys(files).length, bytes }));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
