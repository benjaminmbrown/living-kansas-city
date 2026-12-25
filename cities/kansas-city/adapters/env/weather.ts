import { defineAdapter, localDate, MPS_PER_KNOT, ts, type AdapterContext } from '../../../../server/src/core/adapter.ts';

/**
 * Current weather from the metro's airport stations (hourly METARs and the specials between them), so the sky over the
 * scene is an observation, not a model. Replaces the engine's feed of the same name.
 *
 * One request covers five stations. Downtown (KMKC, 3 km from the centre) leads; a value it leaves out is taken from the
 * next station that has it, because a sensor that is out of service reports nothing. Snow on the ground is the daily
 * climate record for KMCI. Rain and snow rates are the middle of the band the reported intensity stands for.
 */
export const STATIONS = ['KMKC', 'KMCI', 'KOJC', 'KIXD', 'KLXT'];
const AWC = `https://aviationweather.gov/api/data/metar?ids=${STATIONS.join(',')}&format=json&hours=2`;
const ACIS = 'https://data.rcc-acis.org/StnData?params=';
/** A routine METAR is up to an hour old, plus a few minutes to arrive; past this the station has missed one. */
const FRESH = 100 * 60e3;
type Wx = 'clear' | 'cloudy' | 'fog' | 'rain' | 'snow' | 'sleet' | 'thunder';
type Strength = 'light' | 'moderate' | 'heavy';

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const r = (v: number | undefined, n = 1) => (v === undefined ? undefined : Math.round(v * 10 ** n) / 10 ** n);
const COVER: Record<string, number> = { CLR: 0, SKC: 0, NSC: 0, NCD: 0, CAVOK: 0, FEW: 0.19, SCT: 0.44, BKN: 0.75, OVC: 1, OVX: 1, VV: 1 };

/** Weather groups → what the scene draws. Weather in the vicinity, and snow only blowing or drifting, is not falling here. */
export function present(wxString: unknown): { wx?: Wx; strength: Strength; hail: boolean } {
  const g = String(wxString ?? '').split(/\s+/).filter((x) => x && !/VC/.test(x) && !/(DR|BL)SN/.test(x)), has = (re: RegExp) => g.some((x) => re.test(x));
  const wx: Wx | undefined = has(/TS/) ? 'thunder' : has(/PL|FZRA|FZDZ|GS|GR/) || (has(/RA|DZ/) && has(/SN/)) ? 'sleet' : has(/SN|SG/) ? 'snow' : has(/RA|DZ|UP/) ? 'rain' : has(/FG/) ? 'fog' : undefined;
  // the sign belongs to the group that has the precipitation, not to a mist or fog group beside it
  const p = g.find((x) => /RA|DZ|SN|SG|PL|GS|GR|UP/.test(x)) ?? '';
  return { wx, strength: p.startsWith('+') ? 'heavy' : p.startsWith('-') || (/DZ/.test(p) && !/RA/.test(p)) ? 'light' : 'moderate', hail: has(/GR|GS/) };
}

/** Rain bands: light to 2.5 mm/h, moderate to 7.6, heavy above. New snow is mm of depth an hour. */
const RAIN: Record<Strength, number> = { light: 1.2, moderate: 5, heavy: 10 }, SNOW: Record<Strength, number> = { light: 3, moderate: 12, heavy: 30 };
const WET: Partial<Record<Wx, string>> = { rain: 'rain', snow: 'snow', sleet: 'wintry mix' };

export interface Obs {
  station: string; t: number; tempC?: number; dewC?: number; windMps?: number; windDir?: number; gustMps?: number; pressureHpa?: number;
  visibilityM?: number; wx?: Wx; strength: Strength; hail: boolean; raining: boolean; layers?: { amount: number; baseM?: number }[];
}
export function parse(m: any): Obs | undefined {
  const t = ts(m?.obsTime); if (!t || typeof m.icaoId !== 'string') return undefined;
  const wspd = num(m.wspd), vis = /^([\d.]+)/.exec(String(m.visib ?? '')), knots = (v: unknown) => (num(v) === undefined ? undefined : (v as number) * MPS_PER_KNOT);
  // no layers with a stated cover is a clear sky; no layers and no cover is a ceilometer that said nothing
  const layers = m.clouds?.length ? m.clouds.map((l: any) => ({ amount: COVER[l.cover] ?? 0, baseM: num(l.base) === undefined ? undefined : l.base * 0.3048 })) : COVER[m.cover] === 0 ? [] : undefined;
  return {
    station: m.icaoId, t, tempC: num(m.temp), dewC: num(m.dewp), windMps: knots(m.wspd), windDir: wspd === 0 ? undefined : num(m.wdir), gustMps: knots(m.wgst),
    pressureHpa: num(m.slp) ?? num(m.altim), visibilityM: vis ? Math.round(+vis[1] * 1609.344) : undefined, ...present(m.wxString), raining: /RA|DZ/.test(String(m.wxString ?? '')), layers,
  };
}

/** Relative humidity by the Magnus formula. */
const rh = (t?: number, d?: number) => (t === undefined || d === undefined ? undefined : Math.min(100, 100 * Math.exp((17.625 * d) / (243.04 + d) - (17.625 * t) / (243.04 + t))));
/** NWS feels-like: wind chill at 10 °C and below in a breeze, heat index from about 27 °C, otherwise the air temperature. */
export function feels(t?: number, wind = 0, hum?: number): number | undefined {
  if (t === undefined) return undefined;
  const kmh = wind * 3.6; if (t <= 10 && kmh > 4.8) return 13.12 + 0.6215 * t - 11.37 * kmh ** 0.16 + 0.3965 * t * kmh ** 0.16;
  if (t < 26.7 || hum === undefined) return t;
  const f = t * 1.8 + 32, h = hum;
  const hi = -42.379 + 2.04901523 * f + 10.14333127 * h - 0.22475541 * f * h - 6.83783e-3 * f * f - 5.481717e-2 * h * h + 1.22874e-3 * f * f * h + 8.5282e-4 * f * h * h - 1.99e-6 * f * f * h * h;
  return Math.max(t, (hi - 32) / 1.8);
}

export function combine(rows: any[], now: number, snowDepthM?: number): { value: Record<string, unknown>; t: number } | undefined {
  // newest fresh report from each station, in station order; a report without a temperature cannot lead
  const best = new Map<string, Obs>();
  for (const m of rows) { const o = parse(m); if (o && now - o.t < FRESH && o.t < now + 10 * 60e3 && !(best.get(o.station)!?.t >= o.t)) best.set(o.station, o); }
  const list = STATIONS.map((s) => best.get(s)).filter((o): o is Obs => !!o), lead = list.find((o) => o.tempC !== undefined); if (!lead) return undefined;
  const order = [lead, ...list.filter((o) => o !== lead)], used = new Set([lead.station]);
  const from = <T>(f: (o: Obs) => T | undefined): T | undefined => { for (const o of order) { const v = f(o); if (v !== undefined) { used.add(o.station); return v; } } return undefined; };
  // speed, direction and gust come from one station, so they describe one wind
  const wind = order.find((o) => o.windMps !== undefined); if (wind) used.add(wind.station);
  const layers = from((o) => o.layers);
  // automatic stations see cloud only to about 3.7 km; only one with an observer reports higher layers
  const tall = order.find((o) => o.layers?.some((l) => (l.baseM ?? 0) >= 6000)); if (tall) used.add(tall.station);
  const band = (a: { amount: number; baseM?: number }[] | undefined, lo: number, hi: number) => a && Math.max(0, ...a.filter((l) => (l.baseM ?? 0) >= lo && (l.baseM ?? 0) < hi).map((l) => l.amount));
  const low = band(layers, 0, 2000), mid = band(layers, 2000, 6000), high = tall ? band(tall.layers, 6000, 2e4) : undefined;
  const cloud = layers || tall ? Math.max(low ?? 0, mid ?? 0, high ?? 0) : undefined;
  const wx = lead.wx ?? (cloud !== undefined && cloud >= 0.6 ? 'cloudy' : 'clear'), hum = rh(lead.tempC, lead.dewC);
  const wet = WET[wx], falling = !!wet || (wx === 'thunder' && (lead.raining || lead.hail)), snow = wx === 'snow';
  const text = wet ? (lead.strength === 'moderate' ? wet : `${lead.strength} ${wet}`) : wx === 'thunder' ? 'thunderstorm' : wx === 'fog' ? 'fog'
    : cloud === undefined ? undefined : cloud < 0.1 ? 'clear' : cloud < 0.3 ? 'mostly clear' : cloud < 0.6 ? 'partly cloudy' : cloud < 0.9 ? 'mostly cloudy' : 'cloudy';
  const out = {
    tempC: r(lead.tempC), feelsC: r(feels(lead.tempC, wind?.windMps, hum)), dewC: r(lead.dewC), humidity: r(hum, 0),
    windMps: r(wind?.windMps), windDir: r(wind?.windDir, 0), gustMps: r(wind?.gustMps), pressureHpa: r(from((o) => o.pressureHpa)), visibilityM: from((o) => o.visibilityM),
    cloud: r(cloud, 2), cloudLow: r(low, 2), cloudMid: r(mid, 2), cloudHigh: r(high, 2),
    // the water in new snow is about a tenth of its depth
    precipMmH: !falling ? 0 : snow ? r(SNOW[lead.strength] / 10, 2) : RAIN[lead.strength], rainMmH: falling && !snow ? RAIN[lead.strength] : 0, snowMmH: snow ? SNOW[lead.strength] : 0,
    snowDepthM: r(snowDepthM, 3), hail: lead.hail || undefined, text: text && text[0].toUpperCase() + text.slice(1), wx,
    sources: [`NWS airport observation, ${STATIONS.filter((s) => used.has(s)).join(', ')}`, snowDepthM === undefined ? undefined : 'NWS climate record (snow depth), KMCI'].filter(Boolean),
  };
  return { value: Object.fromEntries(Object.entries(out).filter(([, v]) => v !== undefined)), t: lead.t };
}

/** The last reported depth, from rows of [date, inches]. M is missing, T a trace; more than two days old says nothing about today. */
export function depth(rows: unknown, today: string): number | undefined {
  for (const [date, v] of [...((rows as [string, string][]) ?? [])].reverse()) {
    if ((Date.parse(today) - Date.parse(date)) / 864e5 > 2) return undefined;
    if (v === 'T') return 0;
    if (/^\d+(\.\d+)?$/.test(v)) return +v * 0.0254;
  }
  return undefined;
}
async function snowDepth(ctx: AdapterContext): Promise<number | undefined> {
  const today = localDate(), had = ctx.cacheGet<{ rows: unknown }>('snow-depth'); if (had) return depth(had.rows, today);
  let rows: unknown = [];
  try {
    const d = await ctx.json<any>(ACIS + encodeURIComponent(JSON.stringify({ sid: 'KMCI', sdate: localDate(Date.now() - 3 * 864e5), edate: today, elems: ['snwd'] })), { timeoutMs: 15000 });
    rows = d?.data ?? [];
  } catch (e: any) { ctx.log('climate record unavailable: ' + e.message); }
  ctx.cacheSet('snow-depth', { rows }, 2 * 3600e3);
  return depth(rows, today);
}

export default defineAdapter({
  id: 'weather-now',
  intervalMs: 5 * 60e3,
  staleAfterMs: 40 * 60e3,
  async poll(ctx) {
    const [rows, snow] = await Promise.all([ctx.json<any[]>(AWC), snowDepth(ctx)]);
    const w = combine(Array.isArray(rows) ? rows : [], Date.now(), snow); if (!w) throw new Error('no fresh airport observation');
    ctx.env('weather', w.value, w.t, 'observed');
  },
});
