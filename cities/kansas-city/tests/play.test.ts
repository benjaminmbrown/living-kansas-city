import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { entities, load, type Site } from '../adapters/culture/play.ts';
import { layerOfEntity } from '../../../web/src/live/layers.ts';

const BAKE = fileURLToPath(new URL('../bake/play.py', import.meta.url));
/** The bake's own grouping, over made-up shapes, with no map file. */
function group(shapes: any[]): [Site[], Record<string, number>] {
  const run = `import json,sys,importlib.util\nspec=importlib.util.spec_from_file_location('play',sys.argv[1]); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)\nprint(json.dumps(m.group(json.load(sys.stdin))))`;
  return JSON.parse(execFileSync('python3', ['-B', '-c', run, BAKE], { input: JSON.stringify(shapes), encoding: 'utf8' }));
}
let n = 0;
const park = { id: 'w1', name: 'Loose Park', kind: 'park' };
const shape = (sport: string, tags: Record<string, string> = {}, site: any = park, lon = -94.59, area = 600) => ({ id: `w${++n}-${sport}`, sport, lat: 39.03, lon, area, tags: { leisure: 'pitch', ...tags }, site });

describe('the bake of places to play', () => {
  it('makes one row of the courts in a park, named after it, with a count', () => {
    const [rows] = group([shape('tennis', { lit: 'yes' }), shape('tennis', { lit: 'yes' }), shape('tennis'), shape('basketball')]);
    expect(rows.map((r) => [r.name, r.count, r.lit])).toEqual([['Loose Park basketball court', 1, undefined], ['Loose Park tennis courts', 3, 'yes']]);
  });
  it('lists a court nobody vouches for as access unknown, and one tagged private as marked private', () => {
    const [rows, dropped] = group([shape('basketball', {}, null), shape('tennis', {}, { id: 'w2', name: 'Oak Hills', kind: 'housing' }), shape('pickleball', { access: 'residents' }), shape('pickleball')]);
    expect(rows.map((r) => [r.name, r.access])).toEqual([['Basketball court (access unknown)', 'Unknown: may be private'], ['Loose Park pickleball court', undefined], ['Loose Park pickleball court (marked private)', 'Marked private'], ['Tennis court (access unknown)', 'Unknown: may be private']]);
    expect(dropped).toEqual({});
  });
  it('does not call a court unknown when the map says who may use it', () => {
    expect(group([shape('tennis', { access: 'yes' }, null)])[0][0]).toMatchObject({ name: 'Tennis court', access: 'Open to the public' });
  });
  it('keeps a private golf club and says so, and drops one that has closed', () => {
    const golf = (name: string, more = {}) => shape('golf', { leisure: 'golf_course', name, ...more }, null);
    expect(group([golf('Hallbrook Country Club', { access: 'private' })])[0][0]).toMatchObject({ name: 'Hallbrook Country Club golf course', access: 'Private club' });
    expect(group([golf('Leavenworth Golf Club (CLOSED)'), golf('Former Deer Creek Golf Club')])).toEqual([[], { closed: 2 }]);
    expect(group([golf('Topgolf')])[0][0].type).toBe('Driving range');
  });
  it('counts a disc golf course once, not once a hole', () => {
    const course = { id: 'w9', name: 'Big Bull Creek Disc Golf Course', kind: 'club' };
    const [rows] = group([shape('disc_golf', { leisure: 'disc_golf_course', name: course.name }), shape('disc_golf', { name: '3' }, course), shape('disc_golf', { name: '7A' }), shape('disc_golf', { name: 'Practice Basket' })]);
    expect(rows.map((r) => r.name)).toEqual([course.name]);
    expect(group([shape('disc_golf', { name: '1' }), shape('disc_golf', { name: '2' })])[0].map((r) => r.name)).toEqual(['Loose Park disc golf course']);
  });
  it('keeps a court in a park or school nobody named, under a plain name', () => {
    expect(group([shape('basketball', {}, { id: 'w5', name: null, kind: 'park' })])[0].map((r) => r.name)).toEqual(['Basketball court']);
  });
  it('says a country club court may be for members, but not that a public golf course is', () => {
    expect(group([shape('pickleball', {}, { id: 'w6', name: 'Homestead Country Club', kind: 'club' })])[0][0].access).toBe('At a club: may be members only');
    expect(group([shape('golf', { leisure: 'golf_course', name: 'Royal Meadows Golf Club' }, null)])[0][0].access).toBeUndefined();
  });
  it('counts a mini golf mapped hole by hole once', () => {
    const hole = (i: number) => shape('miniature_golf', { leisure: 'miniature_golf', name: `#${i} Wee Golf` }, null);
    expect(group([hole(1), hole(2), hole(3)])[0].map((r) => r.name)).toEqual(['Wee Golf mini golf']);
  });
  it('warns that a school court may be closed to the public', () => expect(group([shape('tennis', {}, { id: 'w3', name: 'Harmony Middle School', kind: 'school' })])[0][0].access).toMatch(/may be closed/));
});

describe('the bake of checked venues', () => {
  const bake = (picks: any[], places: any[]) => JSON.parse(execFileSync('python3', ['-B', '-c', `import json,sys\nsys.path.insert(0,sys.argv[1]); import venues\nprint(json.dumps(venues.bake(*json.load(sys.stdin))))`, fileURLToPath(new URL('../bake', import.meta.url))], { input: JSON.stringify([picks, places]), encoding: 'utf8' }));
  const pick = (more = {}) => ({ id: 'a', sport: 'disc_golf', name: 'Rosedale Park Disc Golf Course', lat: 39.05, lon: -94.62, sources: ['Meta'], ...more });
  it('adds a venue the map lacks, and skips one it has under a nearby name', () => {
    expect(bake([pick({ holes: 18 })], [])[0]).toMatchObject([{ id: 'ov-a', topic: 'discgolf', type: 'Disc golf course', holes: '18' }]);
    expect(bake([pick()], [{ type: 'Disc golf course', name: 'Rosedale Down Under', lat: 39.053, lon: -94.62 }])).toEqual([[], ['Rosedale Park Disc Golf Course']]);
  });
  it('does not take a park\'s basketball court for its disc golf course', () => expect(bake([pick()], [{ type: 'Basketball court', name: 'Rosedale Park basketball court', lat: 39.05, lon: -94.62 }])[0]).toHaveLength(1));
});

describe('kc-play', () => {
  const [data, venues] = load(), all = entities();
  it('puts every site in a layer of its own sport, none in a leftover layer', () => {
    const want: Record<string, string> = { basketball: 'basketball-courts', tennis: 'tennis-courts', pickleball: 'pickleball-courts', volleyball: 'volleyball-courts', golf: 'golf', discgolf: 'disc-golf', ballfields: 'ball-fields', fields: 'fields', skate: 'skate-parks', more: 'more-play' };
    expect(all.filter((e) => layerOfEntity(e)?.id !== want[String(e.props.layer)])).toEqual([]);
    expect(new Set(all.map((e) => e.props.layer)).size).toBe(10); expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
  });
  it('serves every row of both files', () => expect(all.length).toBe(data.places.length + venues.places.length));
  it('says so in the name of every court that is private or unknown, and carries a date', () => {
    for (const p of data.places) { if (p.access === 'Marked private') expect(p.name).toMatch(/\(marked private\)$/); if (p.access?.startsWith('Unknown')) expect(p.name).toMatch(/\(access unknown\)$/); }
    expect(data.asOf).toMatch(/^20\d\d-\d\d-\d\d$/);
  });
  it('names the source each place came from', () => {
    expect(all.find((e) => e.id.startsWith('kc-play:ov-'))!.props.from).toMatch(/^Overture Maps, [\d-]+$/); expect(all.find((e) => e.id.startsWith('kc-play:w'))!.props.from).toMatch(/^OpenStreetMap, [\d-]+$/);
  });
  it('stays small enough for the map', () => expect(all.length).toBeLessThan(2500));
});
