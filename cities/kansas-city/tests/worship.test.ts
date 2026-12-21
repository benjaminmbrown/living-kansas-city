import { describe, expect, it } from 'vitest';
import { pretty, QUERY, toEntity } from '../adapters/culture/worship.ts';

const way = (tags: Record<string, string>) => ({ type: 'way', id: 7, center: { lat: 39.05, lon: -94.6 }, tags });
describe('kc-worship', () => {
  it('names the building by faith and keeps denomination, address and website', () => {
    const e = toEntity(way({ name: 'Temple B’nai Jehudah', religion: 'jewish', denomination: 'reform', 'addr:housenumber': '12320', 'addr:street': 'Nall Avenue', website: 'https://bnaijehudah.org' }), 0)!;
    expect(e.props).toMatchObject({ type: 'Synagogue', faith: 'Jewish', denomination: 'Reform', address: '12320 Nall Avenue', url: 'https://bnaijehudah.org' });
    expect(toEntity(way({ religion: 'muslim' }), 0)!.label).toBe('Muslim Mosque');
  });
  it('writes denominations the way people do', () => {
    expect(pretty('roman_catholic')).toBe('Roman Catholic'); expect(pretty('jehovahs_witness')).toBe("Jehovah's Witnesses"); expect(pretty('baptist;southern_baptist')).toBe('Baptist');
  });
  it('asks for every faith, not only churches', () => { expect(QUERY).toContain('"amenity"="place_of_worship"'); expect(QUERY).not.toContain('religion'); });
});
