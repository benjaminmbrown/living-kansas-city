import { defineAdapter, ts, plain, redact } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';

/**
 * National Weather Service alerts and local storm reports for Kansas City. Adapted from Boston's (cities/boston/adapters/env/alerts.ts).
 * Zones and counties were looked up from the NWS points API on a 5 x 5 grid over the map bounds (2026-12-20): every point is
 * served by the Pleasant Hill office (EAX).
 */
const ZONES = 'KSZ103,KSZ104,KSZ105,MOZ028,MOZ029,MOZ037,MOZ043,KSC091,KSC103,KSC209,MOC037,MOC047,MOC095,MOC165';
const OFFICE = 'EAX';
/** Non-weather messages belong to a civic emergency feed, not here. */
const CIVIL = /child abduction|amber|blue alert|civil|law enforcement|911|local area emergency|evacuation|shelter|hazardous materials|nuclear|radiological|administrative|test|missing|ashanti|demo/i;

const alerts = defineAdapter({
  id: 'nws-alerts',
  intervalMs: 60e3,
  staleAfterMs: 10 * 60e3,
  async poll(ctx) {
    const d = await ctx.json(`https://api.weather.gov/alerts/active?zone=${ZONES}`, { headers: { accept: 'application/geo+json' } });
    const ev: CityEvent[] = [], seen = new Set<string>();
    for (const f of d.features ?? []) {
      const p = f.properties; if (p.status !== 'Actual' || p.messageType === 'Cancel' || CIVIL.test(p.event)) continue;
      const end = ts(p.ends) ?? ts(p.expires); if (end && end < Date.now()) continue;
      const start = ts(p.onset) ?? ts(p.effective), name: string = p.event, where = plain(p.areaDesc, 120);
      const key = name + p.areaDesc + start; if (seen.has(key)) continue; seen.add(key);
      let sev: 0 | 1 | 2 | 3 = p.severity === 'Extreme' ? 3 : p.severity === 'Severe' ? 2 : p.severity === 'Moderate' ? 1 : 0;
      if (/Tornado Warning|Flash Flood Emergency|Blizzard Warning|Ice Storm Warning/.test(name)) sev = 3;
      else if (/Warning$/.test(name) && sev < 2 && !/Freez/.test(name)) sev = 2;
      const ring: [number, number][] | undefined = f.geometry?.type === 'Polygon' ? f.geometry.coordinates[0].map(([x, y]: number[]) => [y, x]) : f.geometry?.type === 'MultiPolygon' ? f.geometry.coordinates[0][0].map(([x, y]: number[]) => [y, x]) : undefined;
      const c = ring && ring.reduce((s, q) => [s[0] + q[0] / ring.length, s[1] + q[1] / ring.length], [0, 0]);
      ev.push({
        id: 'nws-alerts:' + p.id, kind: /Air Quality/.test(name) ? 'air-quality' : 'weather-alert', source: 'nws-alerts',
        title: sentence(name) + (start && start > Date.now() + 3600e3 ? ` from ${clock(start)}` : '') + (end ? ` until ${clock(end)}` : ''),
        detail: plain([p.headline && p.parameters?.NWSheadline?.[0], String(p.description ?? '').replace(/\n(?!\n)/g, ' ')].filter(Boolean).join('. '), 700),
        ...(c && inBounds(c[0], c[1], 0.3) ? { lat: c[0], lon: c[1] } : {}), place: where, t: ts(p.sent) ?? Date.now(), start, end, severity: sev,
        basis: p.certainty === 'Observed' ? 'observed' : 'estimated', url: 'https://www.weather.gov/eax/', expires: end ?? ts(p.expires),
        props: { event: name, urgency: p.urgency, certainty: p.certainty, office: p.senderName, ...(ring ? { polygon: ring } : {}) },
      });
    }
    ctx.setEvents(ev);
  },
});
const sentence = (s: string) => s[0] + s.slice(1).toLowerCase();
const clock = (t: number) => new Intl.DateTimeFormat('en-US', { timeZone: CITY.tz, weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(t);

/** NWS local storm reports: snow totals, wind and hail damage, flooding seen by spotters. */
const lsr = defineAdapter({
  id: 'storm-reports',
  intervalMs: 10 * 60e3,
  async poll(ctx) {
    const iso = (t: number) => new Date(t).toISOString().slice(0, 16) + 'Z';
    const now = Date.now(), d = await ctx.json(`https://mesonet.agron.iastate.edu/geojson/lsr.geojson?wfos=${OFFICE}&sts=${iso(Math.floor(now / 6e5) * 6e5 - 24 * 3600e3)}&ets=${iso(Math.floor(now / 6e5) * 6e5 + 6e5)}`, { timeoutMs: 40000 });
    const ev: CityEvent[] = [], seen = new Set<string>();
    for (const f of d.features ?? []) {
      const p = f.properties, [lon, lat] = f.geometry?.coordinates ?? []; if (p.wfo !== OFFICE || lat == null || !inBounds(lat, lon, 0.05)) continue;
      const t = ts(p.valid), kind = String(p.typetext ?? ''), mag = p.magf ?? p.magnitude; if (!t) continue;
      const id = `storm-reports:${p.type}-${t}-${lat.toFixed(2)}-${lon.toFixed(2)}`; if (seen.has(id)) continue; seen.add(id);
      const q = mag ? ` ${mag} ${String(p.unit ?? '').toLowerCase() === 'inch' ? 'in' : String(p.unit ?? '').toLowerCase()}` : '';
      ev.push({ id, kind: /FLOOD/.test(kind) ? 'flood' : 'weather-alert', source: 'storm-reports', title: `${sentence(kind.replace(/TSTM/, 'thunderstorm').replace(/WND/, 'wind').replace(/DMG/, 'damage').replace(/GST/, 'gust'))}${q} reported in ${p.city.replace(/^\d+(\.\d+)? [NSEW]+ /, '')}`, detail: redact(plain(p.remark, 300)) || undefined, lat, lon, place: p.city, t, severity: /TORNADO|DMG|FLOOD|HAIL/.test(kind) ? 2 : 1, basis: 'observed', expires: t + 24 * 3600e3, props: { type: kind, magnitude: q.trim() || undefined, reporter: p.source } });
    }
    ctx.setEvents(ev);
  },
});

export default [alerts, lsr];
