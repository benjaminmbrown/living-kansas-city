import { createHash } from 'node:crypto';
import { defineAdapter, plain, ts } from '../../../../server/src/core/adapter.ts';
import { inBounds, type CityEvent } from '../../../../shared/model.ts';

/**
 * Highway work zones from the Missouri and Kansas DOTs, both published as WZDx GeoJSON with no key and CC0 in feed_info.license
 * (read 2026-12-20). The parser is Boston's MassDOT one (cities/boston/adapters/roads/traffic.ts), which follows the same standard.
 * Each zone becomes a construction or road-closure event, drawn along its line where the feed gives one.
 */
type P = [number, number];
const HOUR = 3600e3;
const thin = (p: P[], max = 60): P[] => { const k = Math.ceil(p.length / max); return p.filter((_, i) => i % k === 0 || i === p.length - 1).map(([a, b]): P => [+a.toFixed(5), +b.toFixed(5)]); };
const middle = (p: P[]) => p[Math.floor(p.length / 2)];
const hash = (s: string) => createHash('sha1').update(s).digest('hex').slice(0, 12);
const DIR: Record<string, string> = { northbound: ' northbound', southbound: ' southbound', eastbound: ' eastbound', westbound: ' westbound' };
const IMPACT: Record<string, string> = { 'all-lanes-closed': 'all lanes closed', 'some-lanes-closed': 'lanes closed', 'all-lanes-open': 'lanes open', 'alternating-one-way': 'alternating one-way', 'some-lanes-closed-merge-left': 'merge left', 'some-lanes-closed-merge-right': 'merge right', 'flagging': 'flaggers' };

const shout = (s: string) => /[A-Z]{3}/.test(s) && !/[a-z]/.test(s);
const KEEP = /^(N|S|E|W|NW|NE|SW|SE|US|MO|KS|KC|II|III|IV)$/;
const calm = (s: string) => s.split(' ').map((w) => (KEEP.test(w) || /\d/.test(w) && w.length < 4 || w.length === 1 ? w : w[0] + w.slice(1).toLowerCase())).join(' ').replace(/ To /g, ' to ').replace(/ And /g, ' and ');
/**
 * MoDOT files each road twice, plain and with its inventory code: "BENTON BLVD" and "CST BENTON BLVD", "70" and "IS 70".
 * Codes become words, repeats go, and a name that says nothing ("OVERPASS") is dropped.
 */
export function roads(names: string[]): string {
  const out: string[] = [], bare: string[] = [];
  for (const raw of names) {
    const s = String(raw).replace(/\s+/g, ' ').trim(); if (/^\d+[A-Z]?$/.test(s)) { bare.push(s); continue; }
    const ramp = /^RP /.test(s);
    let n = s.replace(/^(CST|PVT|RP) /, '').replace(/^CRD /, 'County Road ').replace(/^RT /, 'Route ').replace(/\bIS ?(\d+) ?([NSEW])?\b/g, (_, d, h) => `I-${d}${h ? ' ' + h : ''}`);
    if (/^(OVERPASS|UNDERPASS|BRIDGE|RAMP)$/i.test(n)) continue;
    if (shout(n)) n = calm(n); if (ramp) n += ' ramp';
    const twin = out.findIndex((x) => x === n || x + ' ramp' === n || x === n + ' ramp'); if (twin >= 0) { if (ramp) out[twin] = n; } else out.push(n);
  }
  for (const b of bare) if (!out.some((x) => new RegExp(`\\b${b}\\b`).test(x))) out.push(b);
  return out.join('/') || 'Road';
}
const said = (s: string) => (shout(s) ? s[0] + s.slice(1).toLowerCase() : s);

function wzdx(id: string, url: string, intervalMs: number) {
  return defineAdapter({
    id, intervalMs,
    async poll(ctx) {
      const d = await ctx.json(url, { timeoutMs: 40e3 });
      if (!Array.isArray(d.features)) throw new Error('unexpected WZDx response');
      const now = Date.now(), out: CityEvent[] = [], upd = ts(d.feed_info?.update_date) ?? now;
      for (const f of d.features) {
        const p = f.properties ?? {}, c = p.core_details ?? {}, g = f.geometry; if (c.event_type && c.event_type !== 'work-zone' && c.event_type !== 'detour') continue;
        const pts = (g?.type === 'LineString' || g?.type === 'MultiPoint' ? g.coordinates : g?.type === 'Point' ? [g.coordinates] : g?.type === 'MultiLineString' ? g.coordinates.flat() : []) as [number, number][]; if (!pts.length) continue;
        const path = pts.map(([lo, la]): P => [la, lo]), [lat, lon] = middle(path), start = ts(p.start_date), end = ts(p.end_date);
        if (!inBounds(lat, lon) || end && end < now || start && start > now + 3 * 864e5) continue;
        const live = !start || start <= now, impact = IMPACT[p.vehicle_impact] ?? '', closed = p.vehicle_impact === 'all-lanes-closed';
        out.push({
          id: `${id}:` + (f.id ?? hash(JSON.stringify([c.road_names, p.start_date, pts[0]]))), kind: closed ? 'road-closure' : 'construction', source: id,
          basis: p.start_date_verified || p.is_start_date_verified ? 'observed' : 'scheduled',
          title: plain(`${roads(c.road_names ?? [])}${DIR[c.direction] ?? ''}: ${c.event_type === 'detour' ? 'detour' : 'work zone'}${impact ? ', ' + impact : ''}`, 110),
          detail: said(plain(c.description, 300)) || undefined, lat, lon, /* when the work began, not when the file was last written: a closure from last year is not news */ t: start && start <= now ? start : ts(c.update_date) ?? upd, start, end,
          severity: closed && live ? 2 : /some-lanes|alternating/.test(p.vehicle_impact ?? '') && live ? 1 : 0, expires: now + HOUR,
          props: { status: live ? 'Active' : 'Upcoming', path: path.length > 1 ? thin(path) : undefined },
        });
      }
      ctx.setEvents(out.slice(0, 500));
    },
  });
}

export default [
  wzdx('modot-work-zones', 'https://traveler.modot.org/timconfig/feed/desktop/mo_wzdx.json', 5 * 60e3),
  wzdx('kdot-work-zones', 'https://kscars.kandrive.gov/carsapi_v1/api/wzdx', 5 * 60e3),
];
