import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { combine, depth, feels, present } from '../adapters/env/weather.ts';

// Real reports from 2026-12-21 22:53Z, trimmed to the fields used
const T = 1797893640, now = (T + 20 * 60) * 1000;
const MKC = { icaoId: 'KMKC', obsTime: T, temp: 13.9, dewp: 9.4, wdir: 170, wspd: 17, wgst: 24, visib: '10+', altim: 1002.5, slp: 1002.5, cover: 'FEW', clouds: [{ cover: 'FEW', base: 2300 }] };
const MCI = { icaoId: 'KMCI', obsTime: T - 60, temp: 12.8, dewp: 9.4, wdir: 180, wspd: 18, wgst: 28, visib: '10+', altim: 1001.4, slp: 1001.4, cover: 'BKN', clouds: [{ cover: 'FEW', base: 2200 }, { cover: 'BKN', base: 25000 }] };
const val = (rows: any[], at = now, snow?: number) => combine(rows, at, snow)?.value as any;

describe('weather from the airports', () => {
  it('leads with downtown whatever the order, in metric units', () => {
    const w = val([MCI, MKC]);
    expect(w.tempC).toBe(13.9); expect(w.windMps).toBe(8.7); expect(w.windDir).toBe(170); expect(w.gustMps).toBe(12.3); expect(w.visibilityM).toBe(16093);
    expect(combine([MCI, MKC], now)!.t).toBe(T * 1000);
  });
  it('fills a value the lead station left out from the next one, and takes the whole wind from one station', () => {
    const w = val([{ ...MKC, wspd: null, wdir: null, wgst: 24, slp: null, altim: null }, MCI]);
    expect(w.tempC).toBe(13.9); expect([w.windMps, w.windDir, w.gustMps]).toEqual([9.3, 180, 14.4]); expect(w.pressureHpa).toBe(1001.4);
    expect(w.sources[0]).toContain('KMKC, KMCI');
  });
  it('adds the high cloud only a staffed station reports, without losing the low cloud', () => {
    const w = val([MKC, MCI]);
    expect([w.cloudLow, w.cloudMid, w.cloudHigh, w.cloud]).toEqual([0.19, 0, 0.75, 0.75]); expect(w.text).toBe('Mostly cloudy'); expect(val([MKC]).cloudHigh).toBeUndefined();
  });
  it('tells a clear sky from a silent ceilometer', () => {
    expect(val([{ ...MKC, cover: 'CLR', clouds: [] }]).cloud).toBe(0);
    expect(val([{ ...MKC, cover: null, clouds: [] }]).cloud).toBeUndefined();
  });
  it('ignores a station that has missed a report, and gives up when all have', () => {
    expect(val([{ ...MKC, obsTime: T - 3 * 3600 }, MCI]).tempC).toBe(12.8);
    expect(combine([MKC, MCI], now + 3 * 3600e3)).toBeUndefined(); expect(combine([], now)).toBeUndefined();
  });
  it('uses the newest of two reports from one station', () => { for (const a of [[{ ...MKC, obsTime: T - 1800, temp: 5 }, MKC], [MKC, { ...MKC, obsTime: T - 1800, temp: 5 }]]) expect(val(a).tempC).toBe(13.9); });
  it('reads variable and calm wind as no direction', () => {
    expect(val([{ ...MKC, wdir: 'VRB', wspd: 2 }]).windDir).toBeUndefined(); expect(val([{ ...MKC, wdir: 0, wspd: 0 }])).toMatchObject({ windMps: 0 });
  });
});

describe('what is falling', () => {
  it('reads each group as what is falling here', () => {
    for (const [s, wx] of [['-RA', 'rain'], ['-DZ BR', 'rain'], ['+TSRA', 'thunder'], ['PL RA BR', 'sleet'], ['-FZRA', 'sleet'], ['RASN', 'sleet'], ['-SN DRSN', 'snow'], ['FZFG', 'fog'],
      ['VCSH', undefined], ['VCTS', undefined], ['DRSN', undefined], ['BLSN', undefined], ['BR', undefined], [null, undefined]] as const) expect(present(s).wx, String(s)).toBe(wx);
  });
  it('takes the intensity from the precipitation group', () => {
    expect(present('BR -RA').strength).toBe('light'); expect(present('RA BR').strength).toBe('moderate'); expect(present('+SN FZFG').strength).toBe('heavy');
  });
  it('says hail only when the station does', () => { expect(val([{ ...MKC, wxString: '+TSRAGR' }])).toMatchObject({ wx: 'thunder', hail: true }); expect(val([{ ...MKC, wxString: 'TSGS' }]).precipMmH).toBeGreaterThan(0); expect(val([{ ...MKC, wxString: '+TSRA' }]).hail).toBeUndefined(); });
  it('rains harder in heavy rain, and snow is not also rain', () => {
    const [a, b, c] = ['-RA', 'RA', '+RA'].map((wxString) => val([{ ...MKC, wxString }]).precipMmH); expect(a).toBeLessThan(b); expect(b).toBeLessThan(c);
    const s = val([{ ...MKC, temp: -3, wxString: '-SN', visib: 1.5, clouds: [{ cover: 'OVX', base: 1500 }] }], now, 0.127);
    expect(s).toMatchObject({ wx: 'snow', rainMmH: 0, snowMmH: 3, cloud: 1, snowDepthM: 0.127, text: 'Light snow', visibilityM: 2414 });
    expect(val([MKC])).toMatchObject({ precipMmH: 0, rainMmH: 0, snowMmH: 0 });
  });
  it('does not rain in a dry thunderstorm', () => { expect(val([{ ...MKC, wxString: 'TS' }]).precipMmH).toBe(0); expect(val([{ ...MKC, wxString: 'TSRA' }]).precipMmH).toBe(5); });
});

describe('snow on the ground', () => {
  it('skips missing days, reads a trace as none and forgets after two days', () => {
    expect(depth([['2026-01-25', '5'], ['2026-01-26', 'M']], '2026-01-26')).toBeCloseTo(0.127);
    expect(depth([['2026-01-25', '5'], ['2026-01-26', 'T']], '2026-01-26')).toBe(0);
    expect(depth([['2026-01-23', '5'], ['2026-01-26', 'M']], '2026-01-26')).toBeUndefined(); expect(depth([], '2026-01-26')).toBeUndefined();
  });
});

describe('feels like', () => {
  it('matches the NWS wind chill and heat index tables', () => {
    expect(feels(-17.8, 6.7)! * 1.8 + 32).toBeCloseTo(-19, 0); // 0 °F, 15 mph
    expect(feels(32.2, 2, 70)! * 1.8 + 32).toBeCloseTo(106, 0); // 90 °F, 70 %
    expect(feels(18, 10, 50)).toBe(18);
  });
});

it('never asks the model service whose free tier is for non-commercial use', () => {
  expect(readFileSync(new URL('../adapters/env/weather.ts', import.meta.url), 'utf8')).not.toMatch(/open-?meteo/i);
});
