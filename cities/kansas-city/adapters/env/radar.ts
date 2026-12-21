import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';

/**
 * Precipitation radar over the Kansas City region: the NEXRAD composite served by the Iowa Environmental Mesonet. Adapted from
 * Boston's `radar` feed (cities/boston/adapters/env/weather.ts). The page draws `url` through the same-origin image relay.
 */
const HOST = 'https://mesonet.agron.iastate.edu';
/** Wider than the map, so weather can be seen coming in. 200 px per degree, as Boston's. */
export const BOX = { west: -96.0, south: 38.0, east: -93.2, north: 40.0 };
const WIDTH = 560, HEIGHT = 400, MAX_AGE = 45 * 60e3;

export function radarValue(meta: any, now: number) {
  const t = ts(meta?.meta?.valid); if (!t) throw new Error('no radar valid time');
  if (now - t > MAX_AGE) throw new Error('radar composite is ' + Math.round((now - t) / 60e3) + ' minutes old');
  const tiles = (x: number) => `${HOST}/cache/tile.py/1.0.0/ridge::USCOMP-N0Q-${new Date(x).toISOString().replace(/\D/g, '').slice(0, 12)}/{z}/{x}/{y}.png`;
  const image = (x: number) => `${HOST}/cgi-bin/wms/nexrad/n0q-t.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=nexrad-n0q-wmst&STYLES=&SRS=EPSG:4326&BBOX=${BOX.west},${BOX.south},${BOX.east},${BOX.north}&WIDTH=${WIDTH}&HEIGHT=${HEIGHT}&FORMAT=image/png&TRANSPARENT=TRUE&TIME=${new Date(x).toISOString().slice(0, 19)}Z`;
  const frames = Array.from({ length: 13 }, (_, i) => t - (12 - i) * 5 * 60e3).map((x) => ({ t: x, url: image(x), tiles: tiles(x) }));
  return {
    t,
    value: {
      provider: 'IEM NEXRAD composite (base reflectivity n0q)', url: image(t), tiles: tiles(t), tileScheme: 'xyz', tileZoom: [1, 10],
      bounds: BOX, width: WIDTH, height: HEIGHT, cors: { tiles: true, url: false }, frames, units: 'dBZ color table n0q',
      attribution: 'NEXRAD: NOAA/NWS, composite by Iowa Environmental Mesonet',
    },
  };
}

export default defineAdapter({
  id: 'radar',
  intervalMs: 4 * 60e3,
  staleAfterMs: 25 * 60e3,
  async poll(ctx) {
    const { t, value } = radarValue(await ctx.json(`${HOST}/data/gis/images/4326/USCOMP/n0q_0.json`, { timeoutMs: 30000 }), Date.now());
    ctx.env('radar', value, t);
  },
});
