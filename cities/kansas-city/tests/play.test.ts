import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { FILE, toEntity, type Site } from '../adapters/culture/play.ts';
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
  it('never shows a court at somebody\'s home', () => {
    const [rows, dropped] = group([shape('basketball', { access: 'private' }), shape('basketball', {}, null), shape('tennis', {}, { id: 'w2', name: 'Oak Hills', kind: 'housing' }), shape('pickleball', { access: 'residents' })]);
    expect(rows).toEqual([]); expect(dropped).toEqual({ private: 2, 'no known place': 1, housing: 1 });
  });
  it('keeps a full-size field nobody named, but not a small one', () => {
    expect(group([shape('soccer', {}, null, -94.5, 5000)])[0].map((r) => r.name)).toEqual(['Soccer field']);
    expect(group([shape('soccer', {}, null, -94.5, 200)])[0]).toEqual([]);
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
  it('keeps a row of courts in no known place, which no yard holds, but not one or two', () => {
    const row = (k: number) => Array.from({ length: k }, () => shape('tennis', {}, null));
    expect(group(row(4))[0]).toMatchObject([{ name: 'Tennis courts', count: 4 }]); expect(group(row(2))[0]).toEqual([]);
  });
  it('counts a mini golf mapped hole by hole once', () => {
    const hole = (i: number) => shape('miniature_golf', { leisure: 'miniature_golf', name: `#${i} Wee Golf` }, null);
    expect(group([hole(1), hole(2), hole(3)])[0].map((r) => r.name)).toEqual(['Wee Golf mini golf']);
  });
  it('warns that a school court may be closed to the public', () => expect(group([shape('tennis', {}, { id: 'w3', name: 'Harmony Middle School', kind: 'school' })])[0][0].access).toMatch(/may be closed/));
});

describe('kc-play', () => {
  const data = JSON.parse(readFileSync(FILE, 'utf8')) as { asOf: string; places: Site[] }, all = data.places.map((s) => toEntity(s, data.asOf)!);
  it('puts every site in a layer of its own sport, none in a leftover layer', () => {
    const want: Record<string, string> = { basketball: 'basketball-courts', tennis: 'tennis-courts', pickleball: 'pickleball-courts', volleyball: 'volleyball-courts', golf: 'golf', discgolf: 'disc-golf', ballfields: 'ball-fields', fields: 'fields', skate: 'skate-parks', more: 'more-play' };
    expect(all.filter((e) => layerOfEntity(e)?.id !== want[String(e.props.layer)])).toEqual([]);
    expect(new Set(all.map((e) => e.props.layer)).size).toBe(10); expect(new Set(all.map((e) => e.id)).size).toBe(all.length);
  });
  it('holds no private court and carries a date', () => { expect(data.places.filter((p) => p.access === 'Private')).toEqual([]); expect(data.asOf).toMatch(/^20\d\d-\d\d-\d\d$/); });
  it('stays small enough for the map', () => expect(all.length).toBeLessThan(2500));
});
