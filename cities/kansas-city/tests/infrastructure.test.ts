import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../../../shared/city.ts';
import { inBounds } from '../../../shared/model.ts';
import { canHighlight, layer, LAYERS } from '../../../web/src/live/layers.ts';
import { load, toEntity } from '../adapters/civic/facilities.ts';

/** The Infrastructure group: what the city runs on. Each kind of place is a layer of its own, and power lines and tracks can be highlighted. */
const d = load(), all = d.places.map((f) => toEntity(f, d.asOf)!), named = (n: string) => all.find((e) => e.label === n);
describe('infrastructure', () => {
  it('has its layers in one group, and lines that can be highlighted', () => {
    for (const id of ['power', 'rails', 'towers', 'tanks', 'railtraffic', 'power-facilities', 'water-facilities', 'police', 'fire-stations', 'city-halls']) expect(layer(id).group, id).toBe('Infrastructure');
    for (const id of ['power', 'rails', 'police']) expect(canHighlight(layer(id)), id).toBe(true);
  });
  it('puts every place in exactly one layer, on the map', () => {
    expect(all.length).toBeGreaterThan(500); expect(all.every((e) => e && inBounds(e.lat!, e.lon!))).toBe(true); expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
    const ls = LAYERS.filter((l) => l.group === 'Infrastructure'), at = CITY.layers!.filter((l: any) => l.sources === '^kc-facilities$') as any[]; expect(at.length).toBe(6); expect(ls.length).toBeGreaterThanOrEqual(10);
    for (const e of all) expect(at.filter((l) => new RegExp(l.where.layer).test(String(e.props.layer))).length, e.label).toBe(1);
  });
  it('tells the two Kansas Cities apart', () => {
    expect(named('Kansas City City Hall')!.props.at).toContain('Kansas City, Missouri'); expect(named('Municipal Office Building')!.props.at).toContain('Kansas City, Kansas');
    expect(all.filter((e) => /(^|, )Kansas City$/.test(String(e.props.at ?? '')))).toEqual([]);
  });
  it('does not call a jail, a laboratory or a chamber of commerce something else', () => {
    expect(all.find((e) => /Jail - Central/.test(e.label))!.props.type).toBe('Jail'); expect(named('Kansas City Police Crime Laboratory')!.props.type).toBe('Police facility'); expect(all.some((e) => /Chamber of Commerce/.test(e.label))).toBe(false);
  });
  it('gives a railroad its full name where the map has only its letters (tools/bake/rails.py ... --same "KCT=Kansas City Terminal Railway")', () => {
    const t = readFileSync(new URL('../static/rails/index.json', import.meta.url), 'utf8'); expect(t).toContain('"Kansas City Terminal Railway"');
  });
  it('keeps a city hall and its annex next door apart, and does not claim to know what a pumping station pumps', () => {
    expect(named('Belton City Hall')).toBeTruthy(); expect(named('Belton City Hall Annex')).toBeTruthy();
    for (const e of all.filter((e) => e.props.type === 'Pumping station' && !e.props.runBy && e.props.name)) expect(e.props.whatItPumps, e.id).toBe('Not recorded on the map');
  });
  it('knows where the waste goes, and says that a closed landfill is closed', () => {
    const w = all.filter((e) => e.props.layer === 'facility-waste'), park = named("Lee's Summit Resource Recovery Park")!; expect(w.length).toBeGreaterThan(30); expect(park.props.status).toMatch(/stopped taking waste in April 2019/); expect(park.props.from).not.toBe('OpenStreetMap');
    for (const n of ['Johnson County Landfill', 'Courtney Ridge Landfill']) expect(named(n)!.props.type, n).toBe('Landfill'); expect(w.some((e) => /Clothing|Planet Aid/.test(e.label))).toBe(false);
  });
  it('says when it was last updated, and when a place has no recorded name', () => {
    for (const e of all) expect(e.props.lastUpdated).toMatch(/^December \d+, 2026$/); expect(all.some((e) => e.props.name === 'Not recorded on the map')).toBe(true);
  });
  it('keeps every track inside or right beside the map', () => {
    const f = JSON.parse(readFileSync(new URL(`../static${CITY.rails}`, import.meta.url), 'utf8')), b = CITY.bounds; expect(f.lines.length).toBeGreaterThan(1000);
    for (const [k, n, o, , l] of f.lines) { expect(k >= 0 && k < 4 && n < f.names.length && o < f.ops.length).toBe(true); const y = l[0] / 1e5, x = l[1] / 1e5; expect(y > b.south - 0.3 && y < b.north + 0.3 && x > b.west - 0.3 && x < b.east + 0.3).toBe(true); }
  });
});
