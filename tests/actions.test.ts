import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { layerActions, layerState, plainUrl } from '../web/src/ui/actions.ts';
import { allowed, band, CONTROLS, EVENTS, missed, partOfDay, placeKind, seasonOfDay, VISITS } from '../web/src/ui/counted.ts';
import { CITY } from '../shared/city.ts';

/** The privacy page promises that actions are counted without what they were about. These fail if that stops being true. */
describe('counting actions', () => {
  const got: any[] = [];
  beforeEach(() => { got.length = 0; vi.resetModules(); });
  afterEach(() => vi.unstubAllGlobals());
  const page = (gpc: boolean, ready = true) => { vi.stubGlobal('window', ready ? { umami: { track: (...a: any[]) => got.push(a) } } : {}); vi.stubGlobal('navigator', { globalPrivacyControl: gpc }); };

  it('drops names, addresses, sentences and positions, and keeps the words in the list', () => {
    expect(allowed('open', { panel: 'layers', q: 'pizza', at: 39.0997, name: 'Waldo' })).toEqual({ panel: 'layers' });
    expect(allowed('open', { panel: 'Waldo' })).toEqual({});                       // one plain word, as a search or a name can be
    expect(allowed('select', { kind: 'w499184644' })).toEqual({});                 // which building it was
    expect(allowed('select', { kind: 'building' })).toEqual({ kind: 'building' });
    expect(allowed('search-end', { result: 'none', kind: 'Unity Village', words: 'unity' })).toEqual({ result: 'none' });
    expect(allowed('layer', { layer: 'venues', on: false })).toEqual({ layer: 'venues', on: false });
    expect(allowed('layer', { layer: 'mysecret', on: 'yes' })).toEqual({});
    expect(allowed('tour', { tour: 'Mainstreet', stop: 39.5 })).toEqual({});
    expect(allowed('made-up', { panel: 'layers' })).toBeNull(); expect(allowed('constructor', {})).toBeNull();
  });
  it('takes a choice only with the control it belongs to', () => {
    expect(allowed('use', { area: 'time', control: 'weather', choice: 'weather-fog' })).toEqual({ area: 'time', control: 'weather', choice: 'weather-fog' });
    expect(allowed('use', { area: 'time', control: 'season', choice: 'weather-fog' })).toEqual({ area: 'time', control: 'season' });
    expect(allowed('use', { area: 'time', control: 'weather', choice: 'weather-Waldo' })).toEqual({ area: 'time', control: 'weather' });
  });
  it('counts how a visit went only where the city says so', () => {
    const was = CITY.analytics; try {
      for (const visits of [undefined, false]) { (CITY as any).analytics = { umami: { script: 'https://a.example/s.js', website: 'x', visits } }; for (const n of VISITS) expect(allowed(n, {})).toBeNull(); }
      (CITY as any).analytics = { umami: { script: 'https://a.example/s.js', website: 'x', visits: true } }; expect(allowed('stay', { minutes: '3' })).toEqual({ minutes: '3' });
    } finally { (CITY as any).analytics = was; }
  });
  describe('places and searches', () => {
    const at = (umami: object, f: () => void) => { const was = CITY.analytics; try { (CITY as any).analytics = { umami: { script: 'https://a.example/s.js', website: 'x', ...umami } }; f(); } finally { (CITY as any).analytics = was; } };
    it('names a public place, and only where the city says so', () => { const p = { layer: 'venues', place: 'Union Station' }; at({}, () => { expect(allowed('popular', p)).toBeNull(); expect(allowed('missed', { words: 'ice rink' })).toBeNull(); }); at({ places: true }, () => { expect(allowed('popular', p)).toEqual(p); expect(allowed('missed', { words: 'ice rink' })).toBeNull(); }); });
    it('never names a school, a church or homes that lie in a public layer', () => at({ places: true }, () => {
      const said = (layer: string, place: string) => allowed('popular', { layer, place })?.place;
      for (const [l, n] of [['basketball-courts', 'Belton High School baseball fields'], ['basketball-courts', 'Basehor Sixth Grade Center baseball field'], ['basketball-courts', 'Bishop Miege North Campus baseball fields'], ['sportsfields', 'Tennis court (marked private)'], ['sportsfields', 'Basketball court (access unknown)'], ['sportsfields', 'Tennis court'], ['tennis-courts', 'Tennis court, Park Place Apartments'], ['ball-fields', 'Park Hill South'], ['memorials', 'Trinity Episcopal Church'], ['memorials', 'Eureka School']]) expect(said(l, n), n).toBeUndefined();
      for (const [l, n] of [['sportsfields', 'Middle soccer field, 10th Avenue Park'], ['basketball-courts', 'Loose Park tennis courts'], ['memorials', 'Truman Boyhood Home'], ['bbq', "Arthur Bryant's Barbeque"], ['gardens', 'Frog Pond']]) expect(said(l, n), n).toBe(n);
    }));
    it('never names a home, a school, a house of worship or anything about crime', () => at({ places: true }, () => { for (const layer of ['building', 'subdivision', 'complex', 'street', 'hoas', 'lotlines', 'yards', 'worship', 'schoolfields', 'school-grounds', 'crime-violent', 'police', 'alpr', 'hiring', 'community', 'place', 'other', undefined]) expect(allowed('popular', { layer, place: 'The Waldo family' }), String(layer)).toEqual({}); }));
    it('names it only through that one event', () => at({ places: true, searches: true }, () => { expect(allowed('select', { kind: 'venues', place: 'Union Station', layer: 'venues' })).toEqual({ kind: 'venues' }); }));
    it('keeps a search that found nothing, but not one that looks like an address, a number, a mail address or a sentence', () => {
      expect(missed('  Ice  Rink ')).toBe('ice rink'); expect(missed("arthur bryant's")).toBe("arthur bryant's");
      for (const q of ['1234 main', 'Main Street', 'ward pkwy', '816-555-0100', 'me@mail.example', 'https://a.example', 'a.com', 'ab', 'who lives in the blue house', 'x'.repeat(41), 'unit b']) expect(missed(q), q).toBeNull();
      at({ searches: true }, () => { expect(allowed('missed', { words: 'ice rink' })).toEqual({ words: 'ice rink' }); expect(allowed('missed', { words: '1234 Main St' })).toEqual({}); });
    });
    it('is said on the privacy page of every city that does it', () => { for (const d of readdirSync('cities')) { const u = JSON.parse(readFileSync(join('cities', d, 'city.json'), 'utf8')).analytics?.umami; if (!u?.places && !u?.searches) continue; const t = readFileSync(join('cities', d, 'static', 'privacy.html'), 'utf8').replace(/\s+/g, ' '); if (u.places) expect(t).toContain('count which public places are opened, by name'); if (u.searches) expect(t).toContain('When a search finds nothing, we keep the words'); } });
  });
  it('has every event and control the code uses in the list, and none that nothing uses', () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(join(d, f.name)) : f.name.endsWith('.ts') ? [join(d, f.name)] : []));
    const src = files('web/src').filter((f) => !/counted\.ts$/.test(f)).map((f) => readFileSync(f, 'utf8')).join('\n');
    const events = [...src.matchAll(/\btrack\('([\w-]+)'/g)].map((m) => m[1]); for (const e of events) expect(EVENTS, e).toHaveProperty(e);
    for (const e of Object.keys(EVENTS)) if (!/^(layers?|highlights?)$/.test(e)) expect(events, e).toContain(e); // those four come from layerActions
    const uses = [...src.matchAll(/'data-use': ['`]([\w-]+)|control: '([\w-]+)'|, '(names|trails|plain|ground-light|notifications)'[\])]/g)].map((m) => m[1] ?? m[2] ?? m[3]), known = Object.values(CONTROLS).flatMap((c) => Object.keys(c));
    for (const u of uses) expect(known, u).toContain(u); for (const k of known) expect(uses, k).toContain(k); expect(new Set(known).size).toBe(known.length);
  });
  it('counts a busy event only so often, and says that it stopped', async () => {
    const { track } = await import('../web/src/ui/actions.ts'); page(false);
    for (let i = 0; i < 300; i++) track('select', { kind: 'building' }); track('share', { how: 'copy' });
    expect(got.filter(([n]) => n === 'select')).toHaveLength(100); expect(got.filter(([n]) => n === 'enough')).toEqual([['enough', { of: 'select' }]]); expect(got.at(-1)[0]).toBe('share');
  });
  it('turns numbers into words', () => {
    expect([0.4, 3, 9.9, 20, 400].map((v) => band(v, [3, 6, 10, 20]))).toEqual(['0-3', '3-6', '6-10', '20-plus', '20-plus']);
    expect([3, 8, 13, 19, 23].map(partOfDay)).toEqual(['night', 'morning', 'midday', 'evening', 'night']); expect([1, 100, 200, 300, 360].map(seasonOfDay)).toEqual(['winter', 'spring', 'summer', 'autumn', 'winter']);
    expect(placeKind({ kind: 'Main Street history · stop 3 of 9', text: 'x' })).toBe('place'); expect(placeKind({ kind: 'River', water: 'r1' })).toBe('water'); expect(placeKind({ kind: 'Subdivision', com: {} })).toBe('subdivision');
  });
  it('sends an action, but nothing from a browser with Global Privacy Control', async () => {
    const { track } = await import('../web/src/ui/actions.ts');
    page(false); track('open', { panel: 'layers' }); expect(got).toEqual([['open', { panel: 'layers' }]]);
    page(true); track('open', { panel: 'time' }); expect(got).toHaveLength(1);
  });
  it('keeps what happened before the counter loaded, and sends it once', async () => {
    const { track, flush } = await import('../web/src/ui/actions.ts');
    page(false, false); track('search'); page(false); flush(); flush(); expect(got).toEqual([['search', {}]]);
  });
  it('takes the item and the camera out of a shared link, and keeps a campaign tag', () => {
    const own = 'https://map.example/?item=venue:9&v=1,2,3,4,5&utm_source=x#1,2,3,4,5';
    expect(plainUrl(own, own)).toBe('/?utm_source=x');
    expect(plainUrl('https://other.example/a?v=1', own)).toBe('https://other.example/a?v=1');
  });
  it('counts a whole category as one action, and a highlight that also shows its layer as one', () => {
    const L = (on: boolean, hi = false) => ['a', 'b', 'c'].map((id) => ({ id, on, hi })), was = layerState(L(false));
    expect(layerActions(was, L(false))).toEqual([]);
    expect(layerActions(was, L(true))).toEqual([['layers', { count: 3, on: true }]]);
    expect(layerActions(was, [{ id: 'a', on: true }, { id: 'b', on: false }, { id: 'c', on: false }])).toEqual([['layer', { layer: 'a', on: true }]]);
    expect(layerActions(was, [{ id: 'a', on: true, hi: true }, { id: 'b', on: false }, { id: 'c', on: false }])).toEqual([['highlight', { layer: 'a', on: true }]]);
  });
});
