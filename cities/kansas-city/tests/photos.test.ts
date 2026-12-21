import { describe, expect, it } from 'vitest';
import { credit, grid, spread, toEntity } from '../adapters/culture/photos.ts';

const info = (lic: string, artist = '<a href="x">Jane Doe</a>') => ({ thumburl: 'https://upload.wikimedia.org/a.jpg', descriptionurl: 'https://commons.wikimedia.org/wiki/File:A.jpg', extmetadata: { LicenseShortName: { value: lic }, Artist: { value: artist }, ObjectName: { value: 'Union Station' } } });
const hit = (pageid: number, lat = 39.085, lon = -94.584, title = 'File:Union Station.jpg') => ({ pageid, title, lat, lon });

describe('kc-photos', () => {
  it('keeps only licences that allow any use, with the credit Commons gives', () => {
    const e = toEntity(hit(1), info('CC BY-SA 4.0'), 0)!;
    expect(e.props).toMatchObject({ attribution: 'Jane Doe, CC BY-SA 4.0, via Wikimedia Commons', image: 'https://upload.wikimedia.org/a.jpg' });
    expect(toEntity(hit(2), info('GFDL'), 0)).toBeNull();
    expect(toEntity(hit(3), info('CC BY-NC 2.0'), 0)).toBeNull();
  });
  it('shows one photo per patch and skips maps and logos', () => {
    const out = spread([hit(1), hit(2, 39.08501, -94.58401), hit(3, 39.09, -94.59, 'File:KC map.png'), hit(4, 39.2, -94.6)]);
    expect(out.map((h) => h.pageid)).toEqual([4, 2]);
  });
  it('replaces placeholder artist fields with a generic credit', () => { expect(credit('see below')).toBe('Wikimedia Commons contributor'); });
  it('covers the whole map with search circles', () => { expect(grid().length).toBeGreaterThan(20); });
});
