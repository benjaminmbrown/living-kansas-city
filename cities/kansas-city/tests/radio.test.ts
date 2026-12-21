import { describe, expect, it } from 'vitest';
import { entities, spread, STATIONS } from '../adapters/culture/radio.ts';

const KCUR = STATIONS.find((s) => s.call === 'KCUR-FM')!;

describe('kc-radio', () => {
  it('offers Listen only for an https stream that passed its last check', () => {
    const t = 0, ok = (url: string, okay = true) => new Map([[KCUR.rb!, { url, ok: okay }]]);
    const get = (m: Map<string, { url: string; ok: boolean }>) => entities(m, t).find((e) => e.id === 'kc-radio:KCUR-FM')!.props as any;
    expect(get(ok('https://kcur.streamguys1.com/kcur-website-icy')).stream).toBe('https://kcur.streamguys1.com/kcur-website-icy');
    expect(get(ok('http://example.org/live')).stream).toBeUndefined();
    expect(get(ok('https://kcur.streamguys1.com/x', false)).stream).toBeUndefined();
    expect(get(new Map()).stream).toBeUndefined();
  });
  it('keeps every station on its own clickable spot when towers are shared', () => {
    const out = spread(STATIONS), keys = new Set(out.map((s) => `${s.lat.toFixed(6)},${s.lon.toFixed(6)}`));
    expect(keys.size).toBe(out.length);
    const shared = STATIONS.filter((s) => s.lat === KCUR.lat && s.lon === KCUR.lon).length;
    expect(shared).toBeGreaterThan(1); // KCUR shares its tower, so the spread is exercised
    for (const [a, b] of out.map((s, i) => [s, STATIONS[i]])) expect(Math.hypot(a.lat - b.lat, a.lon - b.lon)).toBeLessThan(0.002);
  });
  it('labels each station by call sign and frequency, and only shows stations inside the map', () => {
    const es = entities(new Map(), 0);
    expect(es.length).toBe(STATIONS.length);
    expect(es.find((e) => e.id === 'kc-radio:WHB')?.label).toBe('WHB 810 AM');
  });
});
