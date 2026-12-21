import { describe, expect, it } from 'vitest';
import { bearing, QUERY, toEntity } from '../adapters/roads/cameras.ts';

const node = (id: number, tags: Record<string, string>, lat = 39.05, lon = -94.6) => ({ id, lat, lon, tags });

describe('kc-cameras', () => {
  it('labels plate readers by maker and keeps operator and facing', () => {
    const e = toEntity(node(1, { 'surveillance:type': 'ALPR', manufacturer: 'Flock Safety', operator: 'Olathe Police Department', direction: 'NE' }), 0)!;
    expect(e.label).toBe('License plate reader (Flock Safety)');
    expect(e.props).toMatchObject({ type: 'ALPR', operator: 'Olathe Police Department', facing: '45°', url: 'https://www.openstreetmap.org/node/1' });
    expect(e.heading).toBe(45);
    expect(e.props?.cone).toEqual([40, 40]); // the map draws a view cone only for readers with a direction
  });
  it('reads compass bearings and cardinal letters, and ignores nonsense', () => {
    expect(bearing('270')).toBe(270); expect(bearing('SW')).toBe(225); expect(bearing('90;180')).toBe(90);
    expect(bearing('forward')).toBeUndefined(); expect(bearing('400')).toBeUndefined();
  });
  it('asks only for public and traffic cameras, never ones on private property', () => {
    expect(QUERY).toContain('"surveillance"~"^(public|traffic)$"');
    expect(QUERY).not.toMatch(/outdoor|indoor/);
    expect(QUERY).toMatch(/out body/); // 'out tags' returns no coordinates, and every camera would be dropped
  });
  it('drops anything outside the map', () => {
    expect(toEntity(node(2, { 'surveillance:type': 'ALPR' }, 40.5, -94.6), 0)).toBeNull();
  });
});
describe('kc-cameras cones', () => {
  it('gives no cone to a reader without a direction, or to an ordinary camera', () => {
    expect(toEntity(node(3, { 'surveillance:type': 'ALPR' }), 0)!.props?.cone).toBeUndefined();
    expect(toEntity(node(4, { man_made: 'surveillance', 'surveillance:type': 'camera', surveillance: 'traffic', direction: '90' }), 0)!.props?.cone).toBeUndefined();
  });
});
