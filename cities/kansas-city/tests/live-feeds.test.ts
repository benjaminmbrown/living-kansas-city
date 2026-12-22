import { describe, expect, it } from 'vitest';
import air, { areas, observations } from '../adapters/env/air.ts';
import clouds, { cloudsValue } from '../adapters/env/clouds.ts';
import radar, { radarValue } from '../adapters/env/radar.ts';

// trimmed rows of the real reportingarea.dat, 2026-12-21
const MARC = 'Mid-America Regional Council';
const FILE = [
  `12/21/26|12/20/26||CST|-1|Y|Y|Kansas City|MO|39.1220|-94.5520|PM2.5|54|Moderate|No||${MARC}`,
  `12/21/26|12/21/26|17:00|CST|0|O|Y|Kansas City|MO|39.1220|-94.5520|PM2.5|41|Good|No||${MARC}`,
  `12/21/26|12/21/26|17:00|CST|0|O|N|Kansas City|MO|39.1220|-94.5520|OZONE|27|Good|No||${MARC}`,
  `12/21/26|12/21/26|17:00|CST|0|O|N|Kansas City|MO|39.1220|-94.5520|PM10|55|Moderate|No||${MARC}`,
  `12/21/26|12/21/26||CST|0|F|Y|Kansas City|MO|39.1220|-94.5520|PM2.5||Good|No||${MARC}`,
  `12/21/26|12/21/26|17:00|EST|0|O|Y|Boston Metro|MA|42.3500|-71.0500|PM2.5|99|Moderate|No||Elsewhere`,
].join('\r\n');
const AT = Date.UTC(2026, 11, 21, 23, 0); // 17:00 in Kansas City in December

const ctx = (body: unknown) => {
  const got: any = { entities: undefined, env: [] };
  return { got, c: { json: async () => body, text: async () => body as string, setEntities: (l: any) => (got.entities = l), env: (...a: any[]) => got.env.push(a) } as any };
};

describe('air-quality', () => {
  it('takes only current observations inside the map: no forecasts, no yesterday, no other city', () => {
    const o = observations(FILE, AT + 3600e3);
    expect(o.map((x) => [x.pollutant, x.aqi])).toEqual([['PM2.5', 41], ['OZONE', 27], ['PM10', 55]]);
    expect(o[0].t).toBe(AT);
    expect(o[0].agency).toBe(MARC);
  });
  it('shows the area once, at its highest reading, as received and marked preliminary', () => {
    const [e, ...more] = areas(observations(FILE, AT + 3600e3));
    expect(more).toEqual([]);
    expect(e.props).toMatchObject({ status: 'Moderate', color: '#ffff00', credit: `${MARC} and EPA AirNow` });
    expect(e.props.note).toMatch(/Preliminary/);
    expect(e.expires).toBe(AT + 4 * 3600e3);
  });
  it('drops a reading more than four hours old, and the poll fails instead of showing it', async () => {
    expect(observations(FILE, AT + 4 * 3600e3 + 1)).toEqual([]);
    const { c, got } = ctx(FILE);
    const realNow = Date.now; Date.now = () => AT + 9 * 3600e3;
    try { await expect(air.poll!(c)).rejects.toThrow(/last 4 hours/); } finally { Date.now = realNow; }
    expect(got.entities).toBeUndefined(); expect(got.env).toEqual([]);
  });
});

describe('radar', () => {
  // the shape Boston's adapter reads from n0q_0.json
  const meta = { meta: { valid: '2026-12-21T23:00:00Z' } };
  it('asks for a Kansas City image at the frame time, with an hour of earlier frames', () => {
    const { t, value } = radarValue(meta, AT + 60e3);
    expect(t).toBe(AT);
    expect(value.url).toContain('BBOX=-96,38,-93.2,40&WIDTH=560&HEIGHT=400');
    expect(value.url).toContain('TIME=2026-12-21T23:00:00Z');
    expect(value.tiles).toContain('USCOMP-N0Q-202612212300/{z}/{x}/{y}.png');
    expect(value.frames).toHaveLength(13);
    expect(value.frames[0].t).toBe(AT - 3600e3);
    expect(value.frames[12].url).toBe(value.url);
  });
  it('refuses a stale or undated composite, so old rain is never drawn as current', async () => {
    expect(() => radarValue(meta, AT + 46 * 60e3)).toThrow(/46 minutes old/);
    expect(() => radarValue({ meta: {} }, AT)).toThrow(/no radar valid time/);
    const { c, got } = ctx({ meta: { valid: '2020-01-01T00:00:00Z' } });
    await expect(radar.poll!(c)).rejects.toThrow(/minutes old/);
    expect(got.env).toEqual([]);
  });
});

describe('clouds', () => {
  const meta = { meta: { valid: '2026-12-21T23:00:00Z' } };
  it('names one Kansas City picture for the newest scan, dated by the scan and not by the clock', () => {
    const { t, value } = cloudsValue(meta, AT + 4 * 60e3);
    expect(t).toBe(AT); expect(value.t).toBe(AT);
    expect(value.url).toContain('LAYERS=conus_ch13');
    expect(value.url).toContain('BBOX=-96,38,-93.2,40&WIDTH=560&HEIGHT=400');
    expect(value.url).toMatch(/&scan=20261221230000$/);
  });
  it('refuses a stale or undated picture, so old cloud is never drawn as current', async () => {
    expect(() => cloudsValue(meta, AT + 31 * 60e3)).toThrow(/31 minutes old/);
    expect(() => cloudsValue({ meta: {} }, AT)).toThrow(/no satellite scan time/);
    const { c, got } = ctx({ meta: { valid: '2020-01-01T00:00:00Z' } });
    await expect(clouds.poll!(c)).rejects.toThrow(/minutes old/);
    expect(got.env).toEqual([]);
  });
});
