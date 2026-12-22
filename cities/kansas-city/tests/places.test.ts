import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FILE, toEntity, type Place } from '../adapters/culture/places.ts';
import city from '../city.json';

// fixtures/places-rows.json holds real rows of the 2026-12-16.0 release, trimmed to the columns the bake reads.
const ROWS = new URL('./fixtures/places-rows.json', import.meta.url), BAKE = new URL('../bake/places.py', import.meta.url);
const rows = JSON.parse(readFileSync(ROWS, 'utf8')) as Record<string, any[]>;

/** Run the bake's own selection rules (and website verdicts) over rows, with no network. */
function py(code: string, input: unknown): any {
  const run = `import json,sys,importlib.util\nfrom datetime import date\nspec=importlib.util.spec_from_file_location('places',sys.argv[1]); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)\nx=json.load(sys.stdin)\n${code}`;
  const printed = execFileSync('python3', ['-B', '-c', run, fileURLToPath(BAKE)], { input: JSON.stringify(input), encoding: 'utf8' });
  return JSON.parse(printed.trim().split('\n').pop()!); // the bake's own messages come first
}
const pick = (list: any[]) => py(`out,dropped=m.pick(x,json.loads(${JSON.stringify(JSON.stringify(city.bounds))}),date(2026,12,16)); print(json.dumps([out,dropped]))`, list) as [Place[], Record<string, number>];

describe('the places bake', () => {
  it('drops what a visitor should not be sent to, and says why', () => {
    const open = (r: any) => ({ ...r, operating_status: 'open', sources: [{ dataset: 'meta', update_time: '2026-12-07' }] });
    for (const [row, why] of [
      [rows.closed[0], 'not marked open'],
      [open(rows.noStreet[0]), 'no street address'],
      [open(rows.wingstreet[0]), 'not the topic'],
      [rows.countyCafe[0], 'record over a year old'],
      [rows.harpRaytown.find((r) => r.operating_status === 'open'), 'found closed'],
    ] as const) expect(pick([row]), row.name).toEqual([[], { [why]: 1 }]);
  });
  it('does not publish an address known only from a business registration', () => {
    const r = { ...rows.jones[0], websites: [], sources: [{ dataset: 'BrightQuery', update_time: '2026-11-23' }] };
    expect(pick([r])[1]).toEqual({ 'registration record only': 1 });
  });
  it('merges two records of one shop, and calls a chain shop by its brand rather than its corner', () => {
    expect(pick(rows.jones)[0]).toHaveLength(1);
    const [out] = pick(rows.dutch);
    expect(out.map((p) => p.name.replace('.', ''))).toEqual(['Dutch Bros Coffee']);
  });
  it('keeps two different businesses that share a door', () => {
    const r = rows.jones[0], other = { ...r, id: 'other', name: 'Plowboys Barbeque' };
    expect(pick([r, other])[0]).toHaveLength(2);
  });
  it('keeps a place with no website only when it is a chain shop', () => {
    const r = { ...rows.jones[0], websites: [], brand: null };
    expect(pick([r])).toEqual([[], { 'no website, not a chain': 1 }]);
    expect(pick([{ ...r, brand: 'Jones BBQ' }])[0]).toHaveLength(1);
  });
  it('does not delete a chain because its host was silent once', () => {
    const places = [{ id: 'a', website: 'https://chain.example/1' }, { id: 'b', website: 'https://chain.example/2' }, { id: 'c', website: 'https://gone.example/' }];
    expect(py('print(json.dumps([p["id"] for p in m.drop_dead_sites(x, check=lambda url: None)]))', places)).toEqual(['a', 'b']);
  });
  it('reads no phone numbers and strips tracking from websites', () => {
    const [out] = pick([{ ...rows.jones[0], websites: ['https://example.com/kc?utm_source=bing&id=4&y_source=1_x'], phones: ['+19135550100'] }]);
    expect(out[0].website).toBe('https://example.com/kc?id=4');
    expect(JSON.stringify(out)).not.toContain('5550100');
  });
  it('tells a business that has gone from one that renamed its site or missed a hosting bill', () => {
    const v = (url: string, seen: unknown) => py('print(json.dumps(m.verdict(x[0], x[1])))', [url, seen]);
    expect(v('https://www.brewlabkc.com', ['https://tallboyz.com/', 'Tallboyz Garage'])[0]).toBe('place');
    expect(v('http://rayraesribshack.com', null)).toEqual(['place', 'no answer']);
    expect(v('https://splitlog.coffee/', ['https://splitlogcoffee.shop/', 'Splitlog'])).toBeNull();
    expect(v('http://www.jonesbbqkc.com/', ['http://www.jonesbbqkc.com/', 'Squarespace - Website Expired'])[0]).toBe('link');
  });
});

// About 1 in 5 listings turned out closed or unconfirmed when Overture was trusted alone.
describe('the OpenStreetMap check', () => {
  const cafe = { id: 'a', name: 'Crows Coffee', lat: 38.92, lon: -94.58 };
  const kept = (...mapped: [string, number, number, number][]) => py('print(json.dumps([p["id"] for p in m.on_osm(x[0], x[1], 2026)]))', [[cafe], mapped]) as string[];
  it('keeps a place another map shows nearby under the same name, however each writes it', () => expect(kept(['Crow\'s Coffee', 38.9205, -94.5803, 2025])).toEqual(['a']));
  it('drops one it does not show: another business there, the same name across town, or an entry nobody touched for years', () => {
    expect(kept()).toEqual([]);
    expect(kept(['Jones BBQ', 38.92, -94.58, 2026])).toEqual([]);
    expect(kept(['Crows Coffee', 38.93, -94.58, 2026])).toEqual([]);
    expect(kept(['Crows Coffee', 38.92, -94.58, 2022])).toEqual([]);
  });
  it('lets a check by hand settle it either way, and use the name on the door', () => {
    const by = (check: object, mapped: unknown[]) => py('print(json.dumps([p["name"] for p in m.on_osm(x[0], x[1], 2026, x[2])]))', [[cafe], mapped, { a: check }]) as string[];
    expect(by({ open: true, set: { name: 'New Crow' } }, [])).toEqual(['New Crow']);
    expect(by({ open: false }, [['Crows Coffee', 38.92, -94.58, 2026]])).toEqual([]);
  });
});

describe('kc-places', () => {
  const data = JSON.parse(readFileSync(FILE, 'utf8')) as { release: string; places: Place[] };
  const all = data.places.map((p) => toEntity(p, data.release));
  it('serves every baked place, each topic small enough to be a layer', () => {
    expect(all.every(Boolean)).toBe(true);
    for (const topic of ['bbq', 'coffee', 'drinks']) {
      const n = data.places.filter((p) => p.topic === topic).length;
      expect(n, topic).toBeGreaterThan(25);
      expect(n, topic).toBeLessThanOrEqual(700);
    }
    expect(new Set(data.places.map((p) => p.id)).size).toBe(data.places.length);
    expect(Object.keys(Object.assign({}, ...data.places)).sort()).toEqual(['address', 'category', 'id', 'lat', 'lon', 'name', 'sources', 'topic', 'website']);
  });
  it('falls in exactly one of the three layers, chosen by type', () => {
    const layers = [/^Barbecue$/, /^(Coffee shop|Cafe|Coffee roaster)$/, /^(Brewery|Winery|Distillery)$/];
    expect(all.filter((e) => layers.filter((re) => re.test(String(e!.props.type))).length !== 1)).toEqual([]);
  });
  it('says on the card where the listing came from and which release', () => {
    const e = toEntity({ id: 'a', topic: 'bbq', category: 'Barbecue', name: 'Q', address: '1 Main St, Kansas City, MO', lat: 39.1, lon: -94.58, website: 'https://www.example.com/x', sources: ['meta', 'Foursquare'] }, '2026-12-16.0')!;
    expect(e.props).toMatchObject({ type: 'Barbecue', website: 'example.com', url: 'https://www.example.com/x', from: 'Overture Maps 2026-12-16.0 (Meta, Foursquare)' });
    expect(e.t).toBe(Date.UTC(2026, 11, 16));
  });
  it('will not place a listing without a street address or off the map', () => {
    const p: Place = { id: 'a', topic: 'bbq', category: 'Barbecue', name: 'Q', address: 'Kansas City, MO', lat: 39.1, lon: -94.58, sources: ['meta'] };
    expect(toEntity(p, '2026-12-16.0')).toBeNull();
    expect(toEntity({ ...p, address: '1 Main St', lat: 41 }, '2026-12-16.0')).toBeNull();
  });
});
