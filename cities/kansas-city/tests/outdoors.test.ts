import { describe, expect, it } from 'vitest';
import { LAYERS, middle, toEntities } from '../adapters/science/outdoors.ts';

const layer = (k: string) => LAYERS.find((l) => l.key === k)!;
const square = (x: number, y: number, d = 0.01) => ({ rings: [[[x, y], [x + d, y], [x + d, y + d], [x, y + d], [x, y]]] });

describe('kc-outdoors', () => {
  it('puts an area at the middle of its largest ring', () => {
    const [lat, lon] = middle({ rings: [square(-94.5, 39.0, 0.02).rings[0], square(-94.3, 39.2, 0.001).rings[0]] })!;
    expect(lat).toBeCloseTo(39.01, 6); expect(lon).toBeCloseTo(-94.49, 6);
    expect(middle({ x: -94.4, y: 39.1 })).toEqual([39.1, -94.4]);
  });
  it('links each area to its agency page instead of repeating rules', () => {
    const [e] = toEntities('mdc-area', [{ attributes: { Area_ID: 5501, OFF_Name: 'James A. Reed Memorial Wildlife Area', Acreage: 3083.98, County: 'Jackson', Sum_Link: 'https://mdc.mo.gov/conservation-area/a5501' }, geometry: { x: -94.33, y: 38.87 } }], layer('mdc-area').make, 0);
    expect(e.label).toBe('James A. Reed Memorial Wildlife Area');
    expect(e.props).toMatchObject({ type: 'Conservation area', size: '3,084 acres', url: 'https://mdc.mo.gov/conservation-area/a5501', from: 'Missouri Department of Conservation' });
  });
  it('drops dove fields that are not active this season, and anything outside the map', () => {
    const make = layer('kdwp-dove').make;
    expect(toEntities('kdwp-dove', [{ attributes: { OBJECTID: 1, Wildlife_Area: 'Hillsdale', Active: 'No' }, geometry: square(-94.9, 38.7 + 0.05) }], make, 0)).toEqual([]);
    expect(toEntities('kdwp-dove', [{ attributes: { OBJECTID: 2, Wildlife_Area: 'Hillsdale', Active: 'Yes' }, geometry: square(-96.5, 38.9) }], make, 0)).toEqual([]);
    expect(toEntities('kdwp-dove', [{ attributes: { OBJECTID: 3, Wildlife_Area: 'Hillsdale', Active: 'Yes' }, geometry: square(-94.9, 38.75) }], make, 0)).toHaveLength(1);
  });
  it('takes the link out of the HTML the Kansas layer stores', () => {
    const [e] = toEntities('kdwp-area', [{ attributes: { OBJECTID_1: 87, NAME: 'Hillsdale Wildlife Area', Hunt_Acc: 'Yes', Hyperlink: 'Click <a href="https://ksoutdoors.com/x" target="_top">HERE</a>' }, geometry: square(-94.9, 38.75) }], layer('kdwp-area').make, 0);
    expect(e.props?.url).toBe('https://ksoutdoors.com/x'); expect(e.props?.hunting).toBe('Open to hunting');
  });
});
