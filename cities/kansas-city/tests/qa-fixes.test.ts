import { describe, expect, it } from 'vitest';
import { event } from '../adapters/civic/kcmo-311.ts';
import { roads } from '../adapters/roads/workzones.ts';
import { takenOn } from '../adapters/culture/photos.ts';
import { fDay } from '../../../web/src/ui/dom.ts';

// Each of these was wrong on the live site on 2026-12-21.
describe('311 reports at an apartment', () => {
  const at = (incident_address: string) => event({ reported_issue: '1', current_status: 'new', open_date_time: '2026-12-14T09:00:00.000', latitude: '39.06943', longitude: '-94.57461', incident_address, issue_type: 'Illegal Dumping', issue_sub_type: 'Dumping in alley' }, Date.UTC(2026, 11, 14, 15))!;
  it('name no street and no unit, and the spot is rounded', () => {
    for (const a of ['2400 Highland Ave Apt B Kansas City 64108', '2400 Highland Ave Unit 3 Kansas City 64108', '2400 Highland Ave #4 Kansas City 64108']) {
      const e = at(a); expect(JSON.stringify(e)).not.toMatch(/Highland|Apt|Unit|#/); expect([e.lat, e.lon]).toEqual([39.069, -94.575]); expect(e.props?.approx).toBe(true);
    }
    expect(at('2400 Highland Ave Kansas City 64108').title).toContain('Highland Ave');
  });
});
describe('road names', () => {
  it('read as a person would say them', () => {
    expect(roads(['BENTON BLVD', 'CST BENTON BLVD'])).toBe('Benton Blvd');
    expect(roads(['NW BARRY RD', 'CST NW BARRY RD'])).toBe('NW Barry Rd');
    expect(roads(['IS70E TO MYRTLE AVE', 'RP IS70E TO MYRTLE AVE'])).toBe('I-70 E to Myrtle Ave ramp');
    expect(roads(['24', '40', '70', 'US 40', 'IS 70', 'US 24'])).toBe('US 40/I-70/US 24');
    expect(roads(['OVERPASS', 'PVT OVERPASS'])).toBe('Road');
    expect(roads(['RT K'])).toBe('Route K'); expect(roads(['K-10'])).toBe('K-10'); expect(roads([])).toBe('Road');
  });
});
describe('photo dates', () => {
  it('are whole, whatever Commons gives', () => {
    expect(takenOn('2019-05-04 12:01:33')).toBe('2019-05-04'); expect(takenOn('Taken on 24 May 2019')).toBe('24 May 2019');
    expect(takenOn('c. 1961–1965')).toBe('c. 1961–1965'); expect(takenOn('1932')).toBe('1932'); expect(takenOn('unknown date')).toBeUndefined(); expect(takenOn(undefined)).toBeUndefined();
    expect(takenOn('Taken on a very long afternoon in the summer of 1987 by the river')).toBe('1987');
  });
});
describe('dates in another year', () => {
  it('say which year', () => { expect(fDay(Date.parse('2025-06-06T17:00:00Z'))).toContain('2025'); expect(fDay(Date.now())).not.toMatch(/20\d\d/); });
});
