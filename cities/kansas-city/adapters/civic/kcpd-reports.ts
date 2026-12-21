import { defineAdapter, localTime } from '../../../../server/src/core/adapter.ts';
import type { CityEvent } from '../../../../shared/model.ts';

/**
 * KCPD reported crimes (data.kcmo.org f7wj-ckmw "KCPD Crime Data 2026", public domain), shown the way the
 * Boston police reports are: one weekly count per patrol division, placed at the division's average report
 * location. No report is ever shown as a point.
 *
 * Only property and theft offences are counted. Assault, sex, domestic, drug, weapon and homicide records are
 * never counted, and the address, race, sex, age and involvement columns are never requested.
 * The dataset has one row per person involved, so reports are counted by distinct report number.
 */
const DAY = 86400e3;
const GROUPS: [RegExp, string][] = [
  [/motor vehicle theft|theft of vehicle parts/i, 'vehicle theft'], [/theft from motor vehicle/i, 'theft from cars'],
  [/burglary|breaking and entering/i, 'break-ins'], [/^robbery/i, 'robbery'], [/vandalism|destruction of property/i, 'vandalism'],
  [/identity theft|false pretenses|swindle|credit card|embezzlement|forgery|counterfeit|fraud|impersonation/i, 'fraud'],
  [/shoplifting|larceny|theft from building|pocket-picking|purse-snatching|coin-operated/i, 'larceny'],
];
export const group = (s: string) => GROUPS.find(([re]) => re.test(s))?.[1];
export const DIVISION: Record<string, string> = { CPD: 'Central', EPD: 'East', MPD: 'Metro', SPD: 'South', SCP: 'Shoal Creek', NPD: 'North' };
const blur = (x: number) => Math.round(x * 100) / 100;
const day = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric' }).format(t);

export function summarize(rows: Record<string, any>[]): CityEvent[] {
  const parsed = rows.map((r): Record<string, any> => ({ ...r, t: localTime(String(r.report_date ?? '').slice(0, 19)) })).filter((r) => r.t);
  const newest = Math.max(0, ...parsed.map((r) => r.t!)); if (!newest) return [];
  const seen = new Set<string>(), by = new Map<string, { c: Map<string, number>; la: number; lo: number; k: number; n: number }>();
  for (const r of parsed) {
    const g = group(String(r.description ?? '')), d = DIVISION[r.area]; if (!g || !d || r.t! <= newest - 7 * DAY) continue;
    const key = `${r.report}|${g}`; if (seen.has(key)) continue; seen.add(key);
    const x = by.get(r.area) ?? { c: new Map(), la: 0, lo: 0, k: 0, n: 0 }; by.set(r.area, x);
    x.c.set(g, (x.c.get(g) ?? 0) + 1); x.n++;
    const [lo, la] = r.location?.coordinates ?? []; if (Number.isFinite(la) && la > 38 && la < 40) { x.la += la; x.lo += lo; x.k++; }
  }
  const out: CityEvent[] = [];
  for (const [a, x] of by) {
    const top = [...x.c].sort((p, q) => q[1] - p[1]).slice(0, 6).map(([k, v]) => `${k} ${v}`).join(', ');
    out.push({ id: 'kcpd-reports:' + a, kind: 'crime-report', source: 'kcpd-reports', basis: 'historical', severity: 0, t: newest,
      title: `${DIVISION[a]} Patrol: ${x.n} property and theft reports in the week to ${day(newest)}`, detail: top, place: `${DIVISION[a]} Patrol Division, KCPD`,
      lat: x.k ? blur(x.la / x.k) : undefined, lon: x.k ? blur(x.lo / x.k) : undefined, expires: newest + 10 * DAY, props: { count: x.n, district: a, approx: true } });
  }
  return out;
}

export default defineAdapter({
  id: 'kcpd-reports',
  intervalMs: 6 * 3600e3,
  async poll(ctx) {
    const last = await ctx.json<any[]>('https://data.kcmo.org/resource/f7wj-ckmw.json?$select=max(report_date)%20as%20m', { timeoutMs: 40000 });
    const m = localTime(String(last[0]?.m ?? '').slice(0, 19)); if (!m) throw new Error('no rows');
    const since = new Date(m - 8 * DAY).toISOString().slice(0, 10);
    const q = new URLSearchParams({ $select: 'report,report_date,description,area,location', $where: `report_date >= '${since}'`, $limit: '20000' });
    ctx.setEvents(summarize(await ctx.json<any[]>(`https://data.kcmo.org/resource/f7wj-ckmw.json?${q}`, { timeoutMs: 60000 })));
  },
});
