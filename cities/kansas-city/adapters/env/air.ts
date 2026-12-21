import { defineAdapter, localTime } from '../../../../server/src/core/adapter.ts';
import { inBounds, type Entity } from '../../../../shared/model.ts';

/**
 * Air Quality Index for the reporting areas inside the map, from EPA AirNow's public hourly file. Only observations are used
 * (no forecasts), and the numbers and category names are published as received; the AirNow data guidelines ask for that, for
 * credit to the reporting agency and the AirNow program, and for the data to be marked preliminary.
 */
const URL = 'https://files.airnowtech.org/airnow/today/reportingarea.dat';
const MAX_AGE = 4 * 3600e3;
/** The official AQI colors, by category name. */
const COLOR: Record<string, string> = { Good: '#00e400', Moderate: '#ffff00', 'Unhealthy for Sensitive Groups': '#ff7e00', Unhealthy: '#ff0000', 'Very Unhealthy': '#8f3f97', Hazardous: '#7e0023' };

export interface Obs { area: string; state: string; lat: number; lon: number; pollutant: string; aqi: number; category: string; agency: string; t: number }

/**
 * Pipe-separated fields: issue date, valid date, valid time, zone, day offset, type (O observed, F forecast, Y yesterday),
 * primary, area, state, lat, lon, pollutant, AQI, category, action day, discussion, agency.
 */
export function observations(text: string, now: number): Obs[] {
  const out: Obs[] = [];
  for (const line of text.split('\n')) {
    const f = line.replace(/\r$/, '').split('|'); if (f[5] !== 'O') continue;
    const lat = +f[9], lon = +f[10], aqi = f[12] === '' ? NaN : +f[12], d = /^(\d\d)\/(\d\d)\/(\d\d)$/.exec(f[1] ?? '');
    if (!d || !inBounds(lat, lon) || !(aqi >= 0)) continue;
    const t = localTime(`20${d[3]}-${d[1]}-${d[2]} ${f[2]}`);
    if (!t || now - t > MAX_AGE) continue;
    out.push({ area: f[7], state: f[8], lat, lon, pollutant: f[11], aqi, category: f[13], agency: f[16] ?? '', t });
  }
  return out;
}

/** One marker per reporting area, showing its highest reading (which is what the AQI is). */
export function areas(obs: Obs[]): Entity[] {
  const by = new Map<string, Obs[]>();
  for (const o of obs) by.set(`${o.state}:${o.area}`, [...(by.get(`${o.state}:${o.area}`) ?? []), o]);
  return [...by].map(([key, list]) => {
    const top = list.reduce((m, x) => (x.aqi > m.aqi ? x : m)), t = Math.max(...list.map((x) => x.t));
    return {
      id: 'air-quality:' + key, kind: 'sensor', source: 'air-quality', basis: 'observed', label: `Air quality: ${top.area}, ${top.state}`, lat: top.lat, lon: top.lon, t, expires: t + MAX_AGE,
      props: {
        readings: list.map((x) => ({ name: x.pollutant, value: x.aqi, unit: 'AQI' })), status: top.category, color: COLOR[top.category],
        note: 'Preliminary data for the whole reporting area, not one monitor', credit: [top.agency, 'EPA AirNow'].filter(Boolean).join(' and '), url: 'https://www.airnow.gov/',
      },
    };
  });
}

export default defineAdapter({
  id: 'air-quality',
  intervalMs: 60 * 60e3,
  staleAfterMs: 3 * 3600e3,
  async poll(ctx) {
    const obs = observations(await ctx.text(URL, { timeoutMs: 40000 }), Date.now());
    if (!obs.length) throw new Error('no AirNow observation in bounds from the last 4 hours');
    ctx.setEntities(areas(obs));
    const top = obs.reduce((m, x) => (x.aqi > m.aqi ? x : m));
    ctx.env('air', {
      aqi: top.aqi, category: top.category, pm25Aqi: obs.find((x) => x.pollutant === 'PM2.5')?.aqi,
      stations: obs.map((x) => ({ name: x.area, pollutant: x.pollutant, aqi: x.aqi, category: x.category, t: x.t })),
      sources: [`${top.agency} and EPA AirNow (preliminary)`],
    }, top.t, 'observed');
  },
});
