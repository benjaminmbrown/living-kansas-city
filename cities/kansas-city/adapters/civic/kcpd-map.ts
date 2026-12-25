import { readFileSync } from 'node:fs';
import { defineAdapter, localTime, type AdapterContext } from '../../../../server/src/core/adapter.ts';
import type { AreaMap } from '../../../../shared/model.ts';
import { toX, toZ } from '../../../../shared/geo.ts';

/**
 * How many crimes were reported to KCPD in the last twelve months, counted in squares of ground: one map for assaults, robberies and threats,
 * one for theft and damage ("KCPD Crime Data <year>" on data.kcmo.org, public domain, refreshed by the city about weekly).
 *
 * What leaves this file is counts in bands. No report, address or place of a report is sent to the page, and:
 * - the person columns (involvement, race, sex, age) and the address are never requested;
 * - a report with a domestic violence flag on any of its rows, or a sexual, family or kidnapping offence, is left out whole, since a square of homes could point at one;
 * - a square with fewer than FLOOR reports says only that, the same as a square with none.
 * There is one row per person and offence, so reports are counted by report number. Warrants, crashes, missing people and calls for help carry no
 * offence description and are not counted.
 */
const DAY = 86400e3, CELL = 250, API = 'https://data.kcmo.org', PAGE = 25000;
export const FLOOR = 5;
/** at least this many reports: the wording and the colour */
export const BANDS: [number, string, string][] = [[0, `Fewer than ${FLOOR} reports`, '#5f7385'], [FLOOR, '5 to 9 reports', '#f0d56a'], [10, '10 to 24 reports', '#f29a3c'], [25, '25 to 49 reports', '#e4552d'], [50, '50 to 99 reports', '#b51f3c'], [100, '100 or more reports', '#74104f']];
const WITHHELD = /rape|fondling|sodomy|sexual|incest|prostitut|commercial sex|pornograph|family offenses|kidnap|servitude|trafficking|dv related|curfew/i;
export const KINDS: Record<string, RegExp> = {
  'crime-violent': /assault|murder|manslaughter|homicide|robbery|intimidation|extortion/i,
  'crime-property': /theft|larceny|shoplift|burglary|vandalism|arson|stolen property|swindle|fraud|credit card|embezzle|forgery|impersonation|pocket-picking|purse-snatching|coin-operated/i,
};
export interface Row { report?: string; report_date?: string; description?: string; dvflag?: boolean; location?: { coordinates?: [number, number] } }
interface Report { kinds: number; out: boolean; at: [number, number] | null }
const NAMES = Object.keys(KINDS);

/** Adds rows to the reports seen so far, by report number. */
export function gather(rows: Row[], into = new Map<string, Report>()) {
  for (const r of rows) {
    if (!r.report) continue; let x = into.get(r.report); if (!x) into.set(r.report, (x = { kinds: 0, out: false, at: null }));
    const d = r.description ?? ''; if (r.dvflag === true || WITHHELD.test(d)) x.out = true; NAMES.forEach((k, i) => { if (KINDS[k].test(d)) x.kinds |= 1 << i; });
    const [lon, lat] = r.location?.coordinates ?? []; if (!x.at && Number.isFinite(lon) && Number.isFinite(lat)) x.at = [toX(lon!), toZ(lat!)];
  }
  return into;
}
type Ring = [number, number][];
/** Whether a point is in the city: in an odd number of its rings. */
const inside = (rings: Ring[], x: number, z: number) => { let odd = false; for (const q of rings) for (let i = 1; i < q.length; i++) { const a = q[i - 1], b = q[i]; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) odd = !odd; } return odd; };
/** The banded maps. Squares outside the city stay empty, whatever was reported there: other departments cover them. */
export function draw(reports: Map<string, Report>, city: Ring[], from: string, to: string): Record<string, AreaMap> {
  const P = city.flat(), lo = (i: 0 | 1) => Math.floor(P.reduce((m, p) => Math.min(m, p[i]), Infinity) / CELL), hi = (i: 0 | 1) => Math.ceil(P.reduce((m, p) => Math.max(m, p[i]), -Infinity) / CELL);
  const c0 = lo(0), r0 = lo(1), w = hi(0) - c0, h = hi(1) - r0, on = new Uint8Array(w * h); for (let i = 0; i < on.length; i++) on[i] = +inside(city, (c0 + (i % w) + 0.5) * CELL, (r0 + Math.floor(i / w) + 0.5) * CELL);
  const day = (s: string) => new Date(Date.parse(s)).toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'long', day: 'numeric' });
  return Object.fromEntries(NAMES.map((name, k) => {
    const n = new Uint32Array(w * h); for (const x of reports.values()) { if (x.out || !(x.kinds & (1 << k)) || !x.at) continue; const c = Math.floor(x.at[0] / CELL) - c0, r = Math.floor(x.at[1] / CELL) - r0; if (c >= 0 && r >= 0 && c < w && r < h) n[r * w + c]++; }
    const runs: number[] = []; for (let i = 0; i < n.length; ) { const at = (j: number) => (on[j] ? BANDS.filter((b) => n[j] >= b[0]).length : 0), v = at(i); let e = i + 1; while (e < n.length && e - i < 65535 && at(e) === v) e++; runs.push(v, (e - i) & 255, (e - i) >> 8); i = e; }
    return [name, { asOf: to, x0: c0 * CELL, z0: r0 * CELL, cell: CELL, w, h, classes: BANDS.map(([, a, b]) => [a, b] as [string, string]), rows: [['Reported', `${day(from)} to ${day(to)}`], ['Counted in', 'A square of ground about 820 ft on a side']], runs: Buffer.from(runs).toString('base64') }];
  }));
}
/** A year's dataset, found by its exact name so that next year's needs no change here, and used only while the city marks it public domain. */
export async function dataset(ctx: Pick<AdapterContext, 'json'>, year: number): Promise<string | null> {
  const name = `KCPD Crime Data ${year}`, d = await ctx.json<any>(`${API}/api/catalog/v1?${new URLSearchParams({ names: name, domains: 'data.kcmo.org', only: 'dataset' })}`, { timeoutMs: 40000 });
  const r = d.results?.find((x: any) => x.resource?.name === name && /^public domain$/i.test(x.metadata?.license ?? '')); return /^\w{4}-\w{4}$/.test(r?.resource.id ?? '') ? r.resource.id : null;
}
let limits: Ring[] | null = null;
const cityLimits = () => (limits ??= JSON.parse(readFileSync(new URL('../../areas.geojson', import.meta.url), 'utf8')).features.filter((f: any) => f.properties.name === 'Kansas City, MO').flatMap((f: any) => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).flat()).map((q: [number, number][]) => q.map(([lon, lat]): [number, number] => [toX(lon), toZ(lat)])));
let shown = '';

export default defineAdapter({
  id: 'kcpd-map',
  intervalMs: DAY,
  async poll(ctx) {
    let year = new Date().getUTCFullYear(), id = await dataset(ctx, year); if (!id) id = await dataset(ctx, --year); if (!id) throw new Error('no dataset of this name under the public domain');
    const last = await ctx.json<any[]>(`${API}/resource/${id}.json?$select=max(report_date)%20as%20m`, { timeoutMs: 40000 }), m = localTime(String(last[0]?.m ?? '').slice(0, 19)); if (!m) throw new Error('no rows');
    const to = String(last[0].m).slice(0, 10); if (shown === to) return; const from = new Date(Date.parse(to) - 364 * DAY).toISOString().slice(0, 10), reports = new Map<string, Report>(), sets = [id];
    if (+from.slice(0, 4) < year) { const before = await dataset(ctx, year - 1); if (!before) throw new Error(`no dataset for ${year - 1}, which the twelve months reach into`); sets.push(before); }
    for (const set of sets) for (let o = 0; ; o += PAGE) {
      const q = new URLSearchParams({ $select: 'report,description,dvflag,location', $where: `report_date >= '${from}'`, $order: ':id', $limit: String(PAGE), $offset: String(o) }), rows = await ctx.json<Row[]>(`${API}/resource/${set}.json?${q}`, { timeoutMs: 90000 });
      gather(rows, reports); if (rows.length < PAGE) break;
    }
    if (reports.size < 10000) throw new Error(`only ${reports.size} reports in a year`);
    for (const [k, v] of Object.entries(draw(reports, cityLimits(), from, to))) ctx.setMap(k, v, m); shown = to;
  },
});
