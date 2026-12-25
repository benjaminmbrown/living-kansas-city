import { describe, expect, it } from 'vitest';
import { COLOR, load, toEntity, UNRATED, type Trail } from '../adapters/culture/trails.ts';

const d = load(), trails = d.trails.filter((t) => t.paths), at = (system: string, name: string) => trails.find((t) => t.system === system && t.name === name)!;
const m = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 86600), MC = 'Martin City Downhill', BRP = 'Blue River Parkway';
const rows = (t: Trail) => toEntity(t, d.asOf)!.props as any;

describe('kc-trails', () => {
  it('gives each trail the rating on the published map, since a wrong one sends a beginner down an expert line', () => {
    const want: [string, string, string][] = [[MC, "UPnAT'EM", 'Easy'], [MC, 'Truffle Shuffle', 'Challenging'], [MC, 'Jack Burton', 'Difficult'], [MC, 'Senderella', 'Very difficult'], [BRP, 'Wagon', 'Very difficult'], [BRP, 'Highline Express', 'Expert only'], [BRP, 'Analog', 'Difficult'],
      ['Swope Park', 'Rancho D-Lux', 'Easy'], ['Lexington Lake Park', 'Rose Loop', 'Easy'], ['Stocksdale Park and Walnut Woods', 'Dangerous', 'Very difficult']];
    for (const [s, n, r] of want) { expect(at(s, n)?.rating, n).toBe(r); expect(rows(at(s, n)).color).toBe(COLOR[r]); }
  });
  it('takes the harder colour where a map rates parts of a trail differently, and says so', () => {
    const q = rows(at('Big Bull Creek Park', 'Quarry Loop')); expect(q.difficulty).toBe('Easy to very difficult, by section'); expect(q.color).toBe(COLOR['Very difficult']);
  });
  it('says a trail is not rated rather than guessing', () => {
    for (const t of trails.filter((x) => !x.rating && !x.shared)) { expect(rows(t).difficulty, t.name).toMatch(/^Not rated/); expect(rows(t).color).toBe(UNRATED); }
    expect(trails.filter((t) => !t.rating).length).toBeGreaterThan(20);
  });
  it('keeps hikers off the downhill trails and says which run one way', () => {
    for (const n of ['Truffle Shuffle', 'Jack Burton']) expect(rows(at(MC, n))).toMatchObject({ openTo: 'Bicycles only', direction: 'One way, downhill' });
    for (const n of ['Flowride', 'Back Alley', 'Customline', 'Highline Express']) expect(rows(at(BRP, n)).direction, n).toBe('One way, downhill');
    expect(rows(at('Swope Park', 'Jetpack')).direction, 'named "Downhill Only" in OpenStreetMap').toBe('One way, downhill'); expect(d.trails.filter((t) => /only/i.test(t.name))).toEqual([]);
    expect(rows(at(MC, "UPnAT'EM")).openTo).toBe('Bicycles and hikers'); expect(rows(at(MC, "UPnAT'EM")).direction).toBeUndefined();
  });
  it('covers the fifteen trail systems on the map, each with its own status page and way in', () => {
    const heads = d.trails.filter((t) => t.head); expect(heads).toHaveLength(15); expect(new Set(heads.map((h) => h.url)).size).toBe(15);
    for (const h of heads) { expect(rows(h).gettingThere, h.name).toBeTruthy(); expect(h.trails, h.name).toBeGreaterThan(2); for (const t of trails.filter((x) => x.system === h.system && !x.shared)) expect(t.url).toBe(h.url); }
  });
  it('keeps the miles near what the club gives for each system', () => {
    // from urbantrailco.com; the lines here leave out trails OpenStreetMap lacks and add newer ones
    const club: Record<string, [number, number]> = { 'Blue River Parkway': [20, 30], 'Swope Park': [18, 30], 'Cedar Niles Park': [7, 11], 'Big Bull Creek Park': [6, 10], 'Hidden Valley Park': [4, 6], 'Hodge Park': [6, 8], 'Mark L. McHenry Park': [4, 6], 'Stocksdale Park and Walnut Woods': [5.5, 7], 'Kill Creek Park': [5, 8], 'Shawnee Mission Park, North Shore': [8, 11.5], 'Wyandotte County Lake': [14, 20] };
    for (const [s, [lo, hi]] of Object.entries(club)) { const mi = d.trails.find((t) => t.head && t.system === s)!.metres! / 1609; expect(mi, s).toBeGreaterThan(lo); expect(mi, s).toBeLessThan(hi); }
  });
  it('joins up: every downhill trail touches another, thinning kept the length, and no name is used twice in a system', () => {
    const lines = trails.filter((t) => t.system === MC && !/^River|^Trail Access/.test(t.name));
    for (const t of lines) for (const end of [t.paths![0][0], t.paths![0].at(-1)!]) expect(Math.min(...trails.filter((o) => o !== t).flatMap((o) => o.paths!.flat().map((p) => m(p, end)))), t.name).toBeLessThan(40);
    for (const t of trails.filter((x) => x.metres! > 300)) { const L = t.paths!.reduce((n, l) => n + l.reduce((s, p, i) => (i ? s + m(l[i - 1], p) : 0), 0), 0); expect(Math.abs(L / t.metres! - 1), t.name).toBeLessThan(0.06); }
    expect(new Set(d.trails.map((t) => t.id)).size).toBe(d.trails.length);
  });
  it('never claims a trail is open, links the status page, and fits the card', () => {
    for (const t of d.trails) { const p = rows(t); expect(p.url).toMatch(t.shared ? /^https:\/\/www\.(makeyourdayhere|jcprd)\.com\// : /^https:\/\/rainoutline\.com\/search\/extension\/9132040204\/\d+$/); expect(JSON.stringify({ ...p, paths: 0, openTo: 0 })).not.toMatch(/\bopen\b(?!StreetMap)/i); expect(Object.keys(p).filter((k) => !['layer', 'url', 'color', 'paths'].includes(k)).length, t.name).toBeLessThanOrEqual(10); }
    expect(rows(d.trails.find((t) => t.parking)!).beforeYouRide).toMatch(/No parking on Holmes/);
  });
  it('warns of managed hunts on the shared trail to Kenneth Road, and joins it to the fields at both ends', () => {
    const t = d.trails.find((x) => x.id === 'blue-river-parkway-holmes-to-kenneth')!, p = rows(t), near = (q: number[]) => Math.min(...t.paths!.flat().map((o) => m(o, q)));
    expect(p.type).toBe('Shared trail'); expect(p.beforeYouGo).toMatch(/hunt/); expect(p.difficulty).toBeUndefined(); // nobody has rated it, and it is not a mountain bike trail
    expect(near([38.8724, -94.58925])).toBeLessThan(150); expect(near([38.85987, -94.60435])).toBeLessThan(150); expect(t.metres! / 1609).toBeCloseTo(2.05, 1);
  });
  it('draws the walking, cycling and bridle trails of Heritage Park, and does not pass them off as mountain bike trails', () => {
    const hp = trails.filter((t) => t.system === 'Heritage Park'), get = (n: RegExp) => hp.find((t) => n.test(t.name))!, near = (t: Trail, q: number[]) => Math.min(...t.paths!.flat().map((o) => m(o, q)));
    expect(hp).toHaveLength(5); for (const t of hp) { expect(rows(t).type, t.name).toMatch(/^(Shared|Bridle) trail$/); expect(rows(t).difficulty, t.name).toBeUndefined(); expect(rows(t).lastUpdated, t.name).toBeTruthy(); }
    expect(rows(get(/^Bridle/))).toMatchObject({ type: 'Bridle trail', openTo: 'Horse riders' }); expect(rows(get(/^Heritage Trail/)).surface).toBe('Paved');
    for (const q of [[38.8385, -94.7526], [38.8354, -94.7461], [38.8219, -94.7511]]) expect(near(get(/^Heritage Trail/), q), 'runs from the lake to shelter 7').toBeLessThan(60);
    expect(near(get(/^Coffee Creek/), get(/^Heritage Trail/).paths!.flat().find((p) => m(p, [38.8274, -94.7462]) < 30)!), 'the two trails meet').toBeLessThan(30);
    expect(near(get(/^Paved path/), [38.816054, -94.743644])).toBeLessThan(100);
  });
  it('leaves out golf courses, paved paths and anything off the map', () => {
    expect(trails.filter((t) => !t.shared && /golf|greenway|road$/i.test(t.name))).toEqual([]);
    expect(toEntity({ id: 'x', name: 'Far', system: '', url: 'https://example.test', paths: [[[45, -93], [45.1, -93]]] }, d.asOf)).toBeNull();
  });
});
