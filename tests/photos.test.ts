import { describe, expect, it } from 'vitest';
import { fromInat, openCommons, fromWikipedia } from '../server/src/adapters/science/_photos.ts';

/**
 * Wildlife photos must carry a licence that allows any use with credit, because a city site may run ads or affiliate links.
 * Regression target: a CC BY-NC sighting photo (most of iNaturalist) shown on the map.
 */
const p = (license_code: string | null, url = 'https://inaturalist-open-data.s3.amazonaws.com/photos/1/square.jpg') => ({ url, license_code, attribution: '(c) A. Person, some rights reserved (CC BY)' });

describe('wildlife photos', () => {
  it('never uses non-commercial, no-derivatives or all-rights-reserved photos', () => {
    for (const code of ['cc-by-nc', 'cc-by-nc-sa', 'cc-by-nc-nd', 'cc-by-nd', null]) expect(fromInat({ photos: [p(code)], taxon: { default_photo: p(code) } }), String(code)).toBeUndefined();
  });
  it("uses the sighting's own open photo first, at medium size, with its credit", () => {
    const ph = fromInat({ photos: [p('cc-by-nc'), p('cc-by')], taxon: { default_photo: p('cc0') } })!;
    expect(ph.image).toMatch(/\/medium\.jpg$/); expect(ph.attribution).toContain('A. Person');
    expect(ph.attribution).not.toMatch(/Typical photo/);
  });
  it("falls back to the species' reference photo and says it is not this sighting", () => {
    const ph = fromInat({ photos: [p('cc-by-nc')], taxon: { default_photo: p('cc-by-sa') } })!;
    expect(ph.attribution).toMatch(/^Typical photo of the species, not this sighting/);
  });
  it('reads Commons licence names correctly', () => {
    for (const ok of ['CC BY-SA 4.0', 'CC BY 2.0', 'CC0', 'Public domain']) expect(openCommons(ok), ok).toBe(true);
    for (const no of ['CC BY-NC 2.0', 'CC BY-NC-SA 3.0', 'CC BY-ND 4.0', 'All rights reserved', 'GFDL']) expect(openCommons(no), no).toBe(false);
  });
  it('caches a species with no usable Wikipedia image, so it is not asked again', async () => {
    const store = new Map<string, unknown>(); let calls = 0;
    const ctx: any = { cacheGet: (k: string) => store.get(k), cacheSet: (k: string, v: unknown) => store.set(k, v), json: async () => { calls++; return { type: 'standard' }; } };
    expect(await fromWikipedia(ctx, 'Nothing here')).toBeUndefined();
    expect(await fromWikipedia(ctx, 'Nothing here')).toBeUndefined();
    expect(calls).toBe(1);
  });
});

import { check, CITY } from '../shared/city.ts';
describe('city credit links', () => {
  it('accepts extra https links after the name and refuses a bad one', () => {
    expect(() => check({ ...CITY, by: { name: 'A', url: 'https://a.example', also: [{ name: 'Co', url: 'https://co.example' }] } }, CITY.id)).not.toThrow();
    expect(() => check({ ...CITY, by: { name: 'A', also: [{ name: 'Co', url: 'http://co.example' }] } }, CITY.id)).toThrow(/by/);
    expect(() => check({ ...CITY, by: { name: 'A', also: [{ name: '', url: 'https://co.example' }] } }, CITY.id)).toThrow(/by/);
  });
});

describe('wildlife window', () => {
  it('accepts a city window of days and a cap, and refuses silly ones', () => {
    expect(() => check({ ...CITY, wildlife: { days: 30, max: 2000 } }, CITY.id)).not.toThrow();
    expect(() => check({ ...CITY, wildlife: { days: 365 } }, CITY.id)).toThrow(/wildlife/);
    expect(() => check({ ...CITY, wildlife: { max: 1e6 } }, CITY.id)).toThrow(/wildlife/);
  });
});

describe('featured business bar', () => {
  const f = { name: 'Torch.AI', url: 'https://torch.ai/', logo: '/featured/torch-ai.svg', cta: { label: 'See Careers', url: 'https://torch.ai/careers' } };
  it('accepts a local logo and https links', () => { expect(() => check({ ...CITY, featured: f }, CITY.id)).not.toThrow(); });
  it('refuses a logo from another site, which the security policy would block anyway, and a plain-http link', () => {
    expect(() => check({ ...CITY, featured: { ...f, logo: 'https://cdn.example/logo.svg' } }, CITY.id)).toThrow(/featured/);
    expect(() => check({ ...CITY, featured: { ...f, cta: { label: 'Go', url: 'http://torch.ai' } } }, CITY.id)).toThrow(/featured/);
  });
});

describe('featured bars, top and bottom', () => {
  const f = { name: 'A', url: 'https://a.example/' };
  it('accepts a list with positions and refuses an unknown position', () => {
    expect(() => check({ ...CITY, featured: [f, { ...f, at: 'bottom' }] }, CITY.id)).not.toThrow();
    expect(() => check({ ...CITY, featured: [f, { ...f, at: 'left' }] }, CITY.id)).toThrow(/featured/);
    expect(() => check({ ...CITY, featured: [f, { name: 'B', url: 'http://b.example' }] }, CITY.id)).toThrow(/featured/);
  });
});
