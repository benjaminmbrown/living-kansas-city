import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadAdapters, loadRegistry } from '../server/src/core/load.ts';
import { check, CITY, isPlain } from '../shared/city.ts';

const raw = JSON.parse(readFileSync(new URL(`../cities/${CITY.id}/city.json`, import.meta.url), 'utf8'));
describe('places left as the plain map draws them', () => {
  it('changes nothing for a city that lists none', () => { const { plain: _, ...rest } = raw, c = check(rest, raw.id); for (const k of ['rides', 'zoo', 'raceway', 'layers'] as const) expect(c[k]).toEqual(raw[k]); expect(isPlain('Any Hall', c)).toBe(false); });
  it('switches off settings, layers and places by name, and keeps the others', () => {
    const c = check({ ...raw, rides: '/rides.json', zoo: '/zoo.json', plain: ['rides', 'Big Hall'] }, raw.id); expect(c.rides).toBeUndefined(); expect(c.zoo).toBe('/zoo.json'); expect(isPlain('Big Hall, north', c)).toBe(true); expect(isPlain('The Big Hall', c)).toBe(false); expect(isPlain(undefined, c)).toBe(false);
  });
  it('refuses a list of anything but names', () => { expect(() => check({ ...raw, plain: 'rides' }, raw.id)).toThrow(/plain/); });
  it('reads no source and shows no layer that is on the list', async () => { const ids = new Set(CITY.plain ?? []); expect((await loadAdapters()).filter((a) => ids.has(a.id))).toEqual([]); expect(loadRegistry().filter((r) => ids.has(r.id))).toEqual([]); expect((CITY.layers ?? []).filter((l) => ids.has(l.id))).toEqual([]); }, /* reads every source's module, which takes long while other tests run beside it */ 60000);
  it('names what this city really has, so that a misspelt name does not leave a place on', () => {
    const names = ['stands', 'monuments', 'listings'].flatMap((k) => { const f = raw[k] && new URL(`../cities/${CITY.id}/static${raw[k]}`, import.meta.url); return f && existsSync(f) ? (JSON.parse(readFileSync(f, 'utf8')).places as { name: string }[]).map((p) => p.name) : []; });
    for (const p of (CITY.plain ?? []).filter((q) => /^[A-Z]/.test(q))) expect(names.some((n) => n.startsWith(p)), p).toBe(true);
  });
});
