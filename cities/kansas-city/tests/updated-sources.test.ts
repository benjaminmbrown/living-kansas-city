import { describe, expect, it } from 'vitest';
import { updatedAt } from '../adapters/culture/_updated.ts';
import * as worship from '../adapters/culture/worship.ts';
import * as cameras from '../adapters/roads/cameras.ts';
import * as rail from '../adapters/roads/rail.ts';
import * as fungi from '../adapters/science/fungi.ts';
import * as outdoors from '../adapters/science/outdoors.ts';

const now = Date.parse('2026-12-24T18:00:00Z'), at = { lat: 39.05, lon: -94.58 };
describe('Last updated on cards from live sources', () => {
  it('is the Kansas City day: an edit at 3 AM UTC was made the evening before here', () => { expect(updatedAt('2026-12-24T03:00:00Z')).toBe('December 23, 2026'); expect(updatedAt(undefined)).toBeUndefined(); expect(updatedAt(0)).toBeUndefined(); });
  it("is the record's own last edit, never the day it was fetched", () => {
    const osm = { type: 'node', id: 1, ...at, timestamp: '2018-07-27T17:28:47Z', user: 'someone', uid: 7 };
    const w = worship.toEntity({ ...osm, tags: { religion: 'christian' } }, now)!, c = cameras.toEntity({ ...osm, tags: { 'surveillance:type': 'ALPR' } }, now)!;
    for (const e of [w, c]) { expect(e.props.lastUpdated).toBe('July 27, 2018'); expect(JSON.stringify(e)).not.toMatch(/someone/); }
    for (const q of [worship.QUERY, cameras.QUERY]) expect(q).toMatch(/out (center )?meta qt;$/); // without "meta" Overpass sends no edit time
    const x = rail.crossings([{ crossingid: 'A', crossingtype: 'Public', crossingposition: 'At Grade', crossingclosed: 'No', latitude: '39.05', longitude: '-94.58', revisiondate: '2021-03-04T00:00:00.000' }]).entities[0];
    expect(x.props.lastUpdated).toBe('March 4, 2021');
    const f = fungi.fromInat({ id: 2, taxon: { name: 'Trametes versicolor' }, location: '39.05,-94.58', time_observed_at: '2026-12-20T12:00:00-06:00', updated_at: '2026-12-22T12:00:00-06:00' }, now)!;
    expect(fungi.toEntity(f).props.lastUpdated).toBe('December 22, 2026');
  });
  it('says so when the agency publishes no date', () => {
    const mdc = outdoors.LAYERS.find((l) => l.key === 'mdc-ramp')!, f = [{ attributes: { OBJECTID: 1, Area_Name: 'Test' }, geometry: { x: at.lon, y: at.lat } }];
    expect(outdoors.toEntities(mdc.key, f, mdc.make, now)[0].props.lastUpdated).toBe('Not given by the agency');
    expect(outdoors.toEntities(mdc.key, f, mdc.make, now, Date.parse('2026-09-09T18:00:00Z'))[0].props.lastUpdated).toBe('September 9, 2026');
  });
});
