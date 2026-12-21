import { defineAdapter } from '../../../../server/src/core/adapter.ts';
import { VENUES } from './_venues.ts';

/** Kansas City's venues as map items (layer "Venues"). Their cards list coming events and, from the event history, recent ones. */
const CHECKED = Date.parse('2026-12-21T12:00:00Z');
export default defineAdapter({
  id: 'venues',
  intervalMs: 24 * 3600e3,
  async poll(ctx) {
    ctx.setEntities(VENUES.map((v) => ({
      id: 'venues:' + v.key, kind: 'venue' as const, source: 'venues', label: v.name, lat: v.lat, lon: v.lon, t: CHECKED, basis: 'observed' as const,
      props: { venue: v.key, kind: v.kind },
    })));
  },
});
