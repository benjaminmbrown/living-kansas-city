import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { Areas, unrun, type AreaMeta } from '../web/src/live/areas.ts';

const runs = (...r: [number, number][]) => new Uint8Array(r.flatMap(([v, n]) => [v, n & 255, n >> 8]));
describe('maps of kinds over the ground', () => {
  it('unpacks runs that wrap from one row to the next', () => { expect([...unrun(runs([1, 5], [0, 2], [2, 1]), 4, 2)]).toEqual([1, 1, 1, 1, 1, 0, 0, 2]); });
  it('keeps every other cell of every other row for a phone, the same cells a full copy holds', () => {
    const w = 7, h = 5, r = runs([1, 9], [2, 3], [0, 6], [3, 17]), full = unrun(r, w, h), half = unrun(r, w, h, 2), want: number[] = [];
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) want.push(full[y * w + x]);
    expect([...half]).toEqual(want);
  });
  it('never writes past the grid when a run is too long', () => { expect(unrun(runs([1, 60000]), 3, 3)).toHaveLength(9); });
  it('answers with the kind under a spot, and nothing outside the grid or where there is none', async () => {
    const meta: AreaMeta = { asOf: '2026-01-01', x0: 100, z0: -50, cell: 10, w: 3, h: 2, classes: [['Farm', '#00ff00'], ['Shops', '#ff0000']] };
    for (const skip of [1, 2]) {
      const a = new Areas('z', '/z', async () => ({ meta, runs: runs([1, 2], [2, 1], [0, 3]) }), skip); expect(a.at(105, -45)).toBeNull(); await a.load();
      expect(a.at(105, -45)?.[0]).toBe('Farm'); expect(a.at(121, -49)?.[0]).toBe('Shops'); expect(a.at(99, -45)).toBeNull(); expect(a.at(105, -51)).toBeNull(); expect(a.at(145, -45)).toBeNull(); expect(a.at(105, 500)).toBeNull();
    }
  });
});

describe.runIf(process.env.CITY === 'kansas-city')('the Johnson County maps', async () => {
  const dir = new URL('../cities/kansas-city/static/aims/', import.meta.url), read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
  const { entities, KINDS } = await import('../cities/kansas-city/adapters/culture/survey.ts'), { CITY } = await import('../shared/city.ts');
  it('have files for every layer the city names, each crediting the county', () => {
    expect(CITY.outlines!.filter((o) => !o.quiet)).toHaveLength(5); expect(CITY.areas!.filter((a) => a.file.startsWith('/aims/'))).toHaveLength(2);
    for (const o of CITY.outlines!) { const d = read(`..${o.file}`); expect(d.districts.length).toBeGreaterThan(7); for (const q of d.districts) expect(q.name, o.id).not.toMatch(/not named/); }
    for (const l of [...CITY.outlines!.filter((o) => !o.quiet && !['school-districts', 'hoas'].includes(o.id)), ...CITY.areas!.filter((a) => a.file.startsWith('/aims/'))]) expect(l.credit.from).toBe('Johnson County AIMS');
  });
  it('are refused when a layer lacks its credit or its color', async () => {
    const { check } = await import('../shared/city.ts'), o = CITY.outlines![0], a = CITY.areas![0]; expect(() => check({ ...CITY }, CITY.id)).not.toThrow();
    expect(() => check({ ...CITY, outlines: [{ ...o, color: 'red' }] }, CITY.id)).toThrow(/color/); expect(() => check({ ...CITY, areas: [{ ...a, credit: undefined }] }, CITY.id)).toThrow(/credit/);
  });
  it('put each side of the state line in its own school district, crediting its own source', async () => {
    const { read: open, within } = await import('../web/src/live/districts.ts'), { toX, toZ } = await import('../shared/geo.ts'), l = open(read('../schools/districts.json'));
    const at = (lat: number, lon: number) => l.filter((d) => within(d, toX(lon), toZ(lat)));
    // Union Station; Kansas City, Kansas city hall; Lee's Summit city hall; Overland Park's 95th and Nall
    for (const [lat, lon, name, from] of [[39.0846, -94.5853, 'Kansas City, MO', /Census/], [39.1147, -94.6262, 'Kansas City, KS', /Kansas Legislative/], [38.9143, -94.3783, "Lee's Summit", /Census/], [38.957, -94.65, 'Shawnee Mission', /Kansas Legislative/]] as const) { const h = at(lat, lon); expect(h.map((d) => d.name)).toEqual([name]); expect(h[0].credit?.from).toMatch(from); }
    expect(new Set(l.map((d) => d.name)).size).toBe(l.length); expect(new Set(l.map((d) => d.asOf)).size).toBe(2);
  });
  it('fill their grids exactly, with colors for every kind in them', () => {
    for (const k of ['zoning', 'landuse']) {
      const m: AreaMeta = read(`${k}.json`), b = gunzipSync(readFileSync(new URL(`${k}.bin.gz`, dir))); let n = 0, top = 0;
      for (let p = 0; p < b.length; p += 3) { n += b[p + 1] | (b[p + 2] << 8); top = Math.max(top, b[p]); }
      expect(n).toBe(m.w * m.h); expect(top).toBe(m.classes.length); expect(top).toBeLessThan(24); expect(new Set(m.classes.map((c) => c[1])).size).toBe(top); expect(m.classes.map((c) => c[0]).join()).not.toMatch(/Agricutural|Resid\.|Govt/);
    }
  });
  it('give every survey marker its own id, a known kind and a date', () => {
    const d = read('survey.json'), e = entities(d); expect(new Set(e.map((x) => x.id)).size).toBe(e.length); expect(e.length).toBeGreaterThan(2000);
    for (const [k] of d.points) expect(KINDS[k]).toBeDefined(); expect(e.every((x) => x.props?.lastUpdated && x.props.from === 'Johnson County AIMS')).toBe(true);
  });
});
