import { describe, expect, it } from 'vitest';
import { fromInat, fromMo, merge, toEntity } from '../adapters/science/fungi.ts';

const now = Date.UTC(2026, 11, 21, 18);
const inat = (id: number, name: string, loc = '38.9773,-94.7258', when = '2026-12-20T09:00:00-06:00') => ({ id, quality_grade: 'research', time_observed_at: when, location: loc, taxon: { name, preferred_common_name: undefined }, photos: [] });
const mo = (id: number, name: string, extra: Record<string, unknown> = {}) => ({ id, date: '2026-12-20', consensus: { name }, confidence: 1, latitude: 38.9774, longitude: -94.7259, ...extra });

describe('kc-fungi', () => {
  it('names the engine copy of each iNaturalist find, so it is never drawn twice', () => {
    expect(toEntity(fromInat(inat(7, 'Scleroderma cepa'), now)!).props?.same).toBe('inaturalist:7');
  });
  it('treats a Mushroom Observer find of the same genus, day and spot as the iNaturalist one', () => {
    const out = merge([fromInat(inat(7, 'Calvatia craniiformis'), now)!, fromMo(mo(1, 'Calvatia gigantea'), now)!, fromMo(mo(2, 'Morchella esculenta'), now)!]);
    expect(out.find((f) => f.id === 'mo:1')?.same).toBe('kc-fungi:inat:7');
    expect(out.find((f) => f.id === 'mo:2')?.same).toBeUndefined();
  });
  it('does not merge finds of the same genus 1 km apart', () => {
    const out = merge([fromInat(inat(7, 'Calvatia craniiformis', '38.9863,-94.7258'), now)!, fromMo(mo(1, 'Calvatia gigantea'), now)!]);
    expect(out.find((f) => f.id === 'mo:1')?.same).toBeUndefined();
  });
  it('drops Mushroom Observer records filed only under a whole county, and unidentified ones', () => {
    const county = { latitude: null, longitude: null, location: { latitude_north: '39.3567', latitude_south: '38.8272', longitude_east: '-94.3855', longitude_west: '-94.7659' } };
    expect(fromMo(mo(3, 'Chlorophyllum', county), now)).toBeNull();
    expect(fromMo(mo(4, 'Fungi'), now)).toBeNull();
    const park = { latitude: null, longitude: null, location: { latitude_north: '38.990', latitude_south: '38.980', longitude_east: '-94.760', longitude_west: '-94.770' } };
    expect(fromMo(mo(5, 'Chlorophyllum', park), now)?.approx).toBe(true);
  });
  it('puts every find in the Fungus group the Mushrooms layer gathers', () => {
    expect(toEntity(fromMo(mo(2, 'Morchella esculenta'), now)!).props?.group).toBe('Fungus');
  });
});
