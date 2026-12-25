import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { userAgent } from '../../../../server/src/core/http.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { CITY } from '../../../../shared/city.ts';
import { updatedAt } from '../culture/_updated.ts';

/**
 * Surveillance cameras mapped in OpenStreetMap (ODbL, "© OpenStreetMap contributors"), read through the Overpass API once a day.
 *
 * - License plate readers (surveillance:type=ALPR): Flock Safety, Genetec, Motorola and others, much of it mapped by DeFlock
 *   volunteers. Layer "License plate readers".
 * - Public and traffic cameras (man_made=surveillance with surveillance=public or traffic). Cameras tagged "outdoor" (most often
 *   on private property) and "indoor" are left out.
 *
 * Positions are as mapped. A camera's facing direction is used when it is a compass bearing or a cardinal letter. Plate readers
 * with a direction get a view cone on the map (props.cone). OpenStreetMap records the direction only, so the cone's size is
 * illustrative: 40 m long and 40 degrees wide for every reader, and the card says so.
 *
 * "Last updated" is the day the camera's own entry was last edited; the editor's name comes with it and is not kept.
 */
const DAY = 86400e3, B = CITY.bounds;
const SERVERS = ['https://overpass-api.de/api/interpreter', 'https://overpass.private.coffee/api/interpreter', 'https://overpass.kumi.systems/api/interpreter'];
export const QUERY = `[out:json][timeout:90];(node["surveillance:type"="ALPR"](${B.south},${B.west},${B.north},${B.east});node["man_made"="surveillance"]["surveillance:type"="camera"]["surveillance"~"^(public|traffic)$"](${B.south},${B.west},${B.north},${B.east}););out meta qt;`;
const CARD: Record<string, number> = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
export function bearing(v: unknown): number | undefined {
  const s = String(v ?? '').trim().split(/[;,]/)[0].toUpperCase(); if (!s) return undefined;
  if (s in CARD) return CARD[s];
  const n = Number(s); return Number.isFinite(n) && n >= 0 && n <= 360 ? n % 360 : undefined;
}

export function toEntity(n: any, t: number): Entity | null {
  const g = n.tags ?? {}; if (!Number.isFinite(n.lat) || !Number.isFinite(n.lon) || !inBounds(n.lat, n.lon)) return null;
  const alpr = g['surveillance:type'] === 'ALPR', maker = plain(g.manufacturer ?? g.brand ?? '', 60) || undefined, operator = plain(g.operator ?? '', 80) || undefined;
  const heading = bearing(g['camera:direction'] ?? g.direction);
  return {
    id: `kc-cameras:${n.id}`, kind: 'camera', source: 'kc-cameras', basis: 'observed', lat: n.lat, lon: n.lon, heading, t,
    label: alpr ? `License plate reader${maker ? ` (${maker})` : ''}` : g.surveillance === 'traffic' ? 'Traffic camera' : 'Public camera',
    props: { type: alpr ? 'ALPR' : g.surveillance === 'traffic' ? 'Traffic' : 'Public', maker, operator, model: plain(g.model ?? '', 60) || undefined, facing: heading != null ? `${Math.round(heading)}°` : undefined, cone: alpr && heading != null ? [40, 40] : undefined, view: alpr && heading != null ? 'Cone shows the direction it faces; its size is illustrative' : undefined, from: 'OpenStreetMap contributors (ODbL)', lastUpdated: updatedAt(n.timestamp), url: `https://www.openstreetmap.org/node/${n.id}` },
  };
}

export default defineAdapter({
  id: 'kc-cameras',
  version: 3, // 2: view cones, 3: last updated
  intervalMs: DAY,
  staleAfterMs: 7 * DAY,
  async poll(ctx) {
    let last: unknown;
    // the main server first, twice more after a wait when it is busy (the mirrors can be months behind), then the mirrors
    for (const [url, wait] of [[SERVERS[0], 0], [SERVERS[0], 60e3], [SERVERS[0], 180e3], [SERVERS[1], 0], [SERVERS[2], 0]] as [string, number][]) {
      if (wait) await new Promise((ok) => setTimeout(ok, wait));
      try {
        const d = await ctx.json<any>(`${url}?data=${encodeURIComponent(QUERY)}`, { timeoutMs: 120000, headers: { 'User-Agent': `${userAgent()} (${CITY.repo ?? 'living city map'})` } });
        if (!Array.isArray(d?.elements)) throw new Error('no elements');
        const now = Date.now(), out = d.elements.map((n: any) => toEntity(n, now)).filter(Boolean) as Entity[];
        ctx.setEntities(out); ctx.env('cameras', { alpr: out.filter((e) => e.props.type === 'ALPR').length, other: out.filter((e) => e.props.type !== 'ALPR').length, osmBase: d.osm3s?.timestamp_osm_base, server: url }, now);
        return;
      } catch (e) { last = e; }
    }
    throw last ?? new Error('no Overpass server answered');
  },
});
