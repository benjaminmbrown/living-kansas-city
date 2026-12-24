import { readFileSync } from 'node:fs';
import { defineAdapter, plain } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';
import { updated } from './_updated.ts';

/**
 * Barbecue, coffee, and breweries/wineries/distilleries, from the Overture Maps places theme. The list is a file in the repo,
 * places/places.json, baked from one named release by bake/places.py (which holds the selection rules); this adapter only
 * reads it. Licences and attribution: places/NOTICE. Listings come from automated sources and some will be out of date, so
 * each card says where it came from and which release.
 */
const DAY = 86400e3;
export const FILE = new URL('../../places/places.json', import.meta.url);
const SOURCE_NAMES: Record<string, string> = { meta: 'Meta', Microsoft: 'Microsoft', Foursquare: 'Foursquare', BrightQuery: 'BrightQuery', AllThePlaces: 'AllThePlaces', Uberall: 'Uberall', DAC: 'DAC', PinMeTo: 'PinMeTo', RenderSEO: 'RenderSEO', Krick: 'Krick', Birdeye: 'Birdeye', OpenTravel: 'OpenTravel Alliance' };

export interface Place { id: string; topic: string; category: string; name: string; address: string; lat: number; lon: number; website?: string; sources: string[] }

export function toEntity(p: Place, release: string): Entity | null {
  const address = plain(p.address, 120), label = plain(p.name, 100);
  if (!label || !/^\d/.test(address) || !inBounds(p.lat, p.lon)) return null;
  const url = /^https?:\/\//.test(p.website ?? '') ? p.website : undefined;
  return {
    id: `kc-places:${p.id}`, kind: 'place', source: 'kc-places', basis: 'observed', label, lat: p.lat, lon: p.lon, t: Date.parse(release.slice(0, 10)),
    props: {
      type: p.category, address, website: url ? new URL(url).hostname.replace(/^www\./, '') : undefined,
      from: `Overture Maps ${release} (${p.sources.map((s) => SOURCE_NAMES[s] ?? s).join(', ')})`,
      lastUpdated: updated(release),
      note: 'Automated listing; check it is open before you go', url,
    },
  };
}

export default defineAdapter({
  id: 'kc-places',
  version: 2,
  intervalMs: DAY,
  async poll(ctx) {
    const d = JSON.parse(readFileSync(FILE, 'utf8')) as { release: string; places: Place[] };
    const out = d.places.map((p) => toEntity(p, d.release)).filter(Boolean) as Entity[];
    if (!out.length) throw new Error('places.json holds no usable places');
    ctx.setEntities(out);
    ctx.env('places', { places: out.length, release: d.release }, Date.parse(d.release.slice(0, 10)));
  },
});
