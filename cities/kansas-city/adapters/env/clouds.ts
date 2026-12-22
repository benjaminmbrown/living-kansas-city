import { defineAdapter, ts } from '../../../../server/src/core/adapter.ts';

/**
 * Where the clouds are over the Kansas City region: GOES-19 longwave infrared (ABI band 13) as served by the Iowa Environmental
 * Mesonet. This only names the newest picture and its scan time; the page reads it through the image relay (web/src/live/clouds.ts).
 */
const HOST = 'https://mesonet.agron.iastate.edu';
/** The radar box: it covers the whole cloud layer around the map, and the picture blends into drawn cloud inside its edge. */
export const BOX = { west: -96.0, south: 38.0, east: -93.2, north: 40.0 };
const WIDTH = 560, HEIGHT = 400, MAX_AGE = 30 * 60e3;
/** [grey level, kelvin] read off IEM's published band 13 color ramp (/images/goes_c13.png). Colder than the first, the ramp turns to color. */
const GREY: [number, number][] = [[250, 257.4], [238, 259.4], [103, 279.2], [93, 283.1], [78, 287], [6, 298.9]];

export function cloudsValue(meta: any, now: number) {
  const t = ts(meta?.meta?.valid); if (!t) throw new Error('no satellite scan time');
  if (now - t > MAX_AGE) throw new Error('satellite picture is ' + Math.round((now - t) / 60e3) + ' minutes old');
  // the service always answers with its latest picture; the scan time on the end only keeps an earlier one from being reused
  const url = `${HOST}/cgi-bin/wms/goes_east.cgi?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=conus_ch13&STYLES=&SRS=EPSG:4326&BBOX=${BOX.west},${BOX.south},${BOX.east},${BOX.north}&WIDTH=${WIDTH}&HEIGHT=${HEIGHT}&FORMAT=image/png&TRANSPARENT=TRUE&scan=${new Date(t).toISOString().replace(/\D/g, '').slice(0, 14)}`;
  return {
    t,
    value: {
      provider: 'IEM GOES-19 longwave infrared (band 13)', url, t, maxAgeMs: MAX_AGE, bounds: BOX, width: WIDTH, height: HEIGHT, grey: GREY,
      attribution: 'GOES-19: NOAA, imagery by Iowa Environmental Mesonet',
    },
  };
}

export default defineAdapter({
  id: 'clouds',
  intervalMs: 5 * 60e3,
  staleAfterMs: 25 * 60e3,
  async poll(ctx) {
    const { t, value } = cloudsValue(await ctx.json(`${HOST}/data/gis/images/GOES/conus/channel13/GOES-19_C13.json`, { timeoutMs: 30000 }), Date.now());
    ctx.env('clouds', value, t);
  },
});
