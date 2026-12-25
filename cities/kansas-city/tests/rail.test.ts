import { describe, expect, it } from 'vitest';
import { COLUMNS, crossings, halfway, titled, trainsADay, yards } from '../adapters/roads/rail.ts';

// Trimmed rows as data.transportation.gov returned them on 2026-12-21 (dataset m2f8-22s6).
const row = (o: Record<string, string>) => ({ crossingtype: 'Public', crossingclosed: 'No', crossingposition: 'At Grade', ...o });
const S78 = row({ crossingid: '006126C', revisiondate: '2026-12-04T00:00:00.000', railroadname: 'BNSF Railway Company', street: '78th St S', latitude: '39.0559100', longitude: '-94.761250', totaldaylightthrutrains: '35', totalnighttimethrutrains: '35', totalswitchingtrains: '0', totaltransittrains: '0', trainsperyear: '2026', numberpassengertrainperday: '2', maximumtimetablespeed: '60' });
const CAMPBELL = row({ crossingid: '293621D', revisiondate: '2000-01-01T00:00:00.000', railroadname: 'Chicago Missouri & Western Railway', street: 'CAMPBELL', latitude: '39.1235010', longitude: '-94.5145030', totaldaylightthrutrains: '2', totalnighttimethrutrains: '3', totalswitchingtrains: '14', numberpassengertrainperday: '0', maximumtimetablespeed: '25' });
const BRIDGE_EMPTY = row({ crossingid: '663514L', revisiondate: '2026-11-23T00:00:00.000', railroadname: 'BNSF Railway Company', street: '23RD ST', crossingposition: 'RR Under', latitude: '39.0826411', longitude: '-94.4945582', totaldaylightthrutrains: '0', totalnighttimethrutrains: '0', totalswitchingtrains: '0' });
const WEEKLY = row({ crossingid: '672596U', revisiondate: '2017-03-02T00:00:00.000', railroadname: 'Belton, Grandview and Kansas City Railway', street: 'Markey Road', latitude: '38.8293760', longitude: '-94.5365140', totaldaylightthrutrains: '0', totalnighttimethrutrains: '0', totalswitchingtrains: '0', totaltransittrains: '0', trainsperweek: '1', trainsperyear: '2016' });

describe('kc-rail crossings', () => {
  it('adds thru, switching and transit movements but not passengers, who are already in the thru count', () => {
    expect(trainsADay(S78)).toBe(70);
    expect(trainsADay(CAMPBELL)).toBe(19);
    expect(trainsADay({ ...CAMPBELL, totaltransittrains: '4' })).toBe(23);
    expect(trainsADay({ crossingid: 'x' })).toBeUndefined();
  });
  it('says whose count it is and from when, as a filed figure and never a live one', () => {
    const [e] = crossings([S78]).entities;
    expect(e).toMatchObject({ id: 'kc-rail:x:006126C', basis: 'estimated', label: 'Railroad crossing, 78th St S', t: Date.UTC(2026, 11, 4) });
    expect(e.props).toMatchObject({ railroad: 'BNSF Railway Company', trainsADay: '70', ofWhichPassenger: '2', countAsOf: '2026', topSpeed: '60 mph' });
    expect(String(e.props!.note)).toContain('not a live count');
    expect(String(e.props!.url)).toContain('txtcrossingnum=006126C');
  });
  it('does not pass the record date off as the count year', () => {
    const [e] = crossings([CAMPBELL]).entities;
    expect(e.props!.countAsOf).toBe('Count year not given');
    expect(e.props!.lastUpdated).toMatch(/ 2000$/);
    expect(e.label).toBe('Railroad crossing, Campbell');
  });
  it('words rare and empty counts plainly', () => {
    expect(crossings([WEEKLY]).entities[0].props!.trainsADay).toBe('Less than 1 (about 1 a week)');
    expect(crossings([{ ...WEEKLY, trainsperweek: '0' }]).entities[0].props!.trainsADay).toBe('None reported');
  });
  it('drops private, closed and out-of-map crossings, and bridges without a count', () => {
    expect(crossings([{ ...S78, crossingtype: 'Private' }, { ...S78, crossingclosed: 'Yes' }, { ...S78, latitude: '37.69' }, BRIDGE_EMPTY]).entities).toEqual([]);
    expect(crossings([{ ...BRIDGE_EMPTY, totaldaylightthrutrains: '6' }]).entities[0].label).toBe('Bridge over the tracks, 23rd St');
  });
  it('keeps the busiest when there are too many, and counts what it dropped', () => {
    const c = crossings([WEEKLY, S78, CAMPBELL], 2);
    expect(c.entities.map((e) => e.id)).toEqual(['kc-rail:x:006126C', 'kc-rail:x:293621D']);
    expect(c.dropped).toBe(1);
  });
  it('never asks the source for contact numbers or free-text notes', () => {
    expect(COLUMNS.filter((c) => /telephone|narrative|contact/i.test(c))).toEqual([]);
  });
});

// Shaped like the NTAD Rail Yards answer; coordinates taken from it and shortened.
const yard = (OBJECTID: number, YARDNAME: string, RROWNER1: string, paths: number[][][], RROWNER1_NAME: string | null = null) => ({ attributes: { OBJECTID, YARDNAME, RROWNER1, RROWNER1_NAME }, geometry: { paths } });

describe('kc-rail yards', () => {
  it('puts a marker half way along the track, not at its mean vertex', () => {
    const { at } = halfway([[-94.7, 39.08], [-94.699, 39.08], [-94.66, 39.08]])!;
    expect(at[1]).toBeCloseTo(-94.68, 4);
    expect(at[0]).toBeCloseTo(39.08, 6);
  });
  it('merges pieces of one yard on its longest track, but not other owners or far namesakes', () => {
    const out = yards([
      yard(114, 'ARGENTINE YARD', 'BNSF', [[[-94.7037, 39.0874], [-94.6879, 39.088]]]),
      yard(113, 'ARGENTINE', 'BNSF', [[[-94.702, 39.0866], [-94.6623, 39.0771]]]),
      yard(1, 'ARGENTINE', 'UP', [[[-94.69, 39.085], [-94.68, 39.085]]]),
      yard(2436, 'WEST', 'UP', [[[-94.6322, 39.1455], [-94.6195, 39.1396]]]),
      yard(2446, 'WEST YARD', 'UP', [[[-94.6704, 39.098], [-94.6931, 39.1041]]]),
    ], Date.UTC(2026, 9, 19), 0);
    expect(out.map((e) => e.id).sort()).toEqual(['kc-rail:yard:1', 'kc-rail:yard:113', 'kc-rail:yard:2436', 'kc-rail:yard:2446']);
    const main = out.find((e) => e.id === 'kc-rail:yard:113')!;
    expect(main).toMatchObject({ label: 'Argentine yard', basis: 'observed', t: Date.UTC(2026, 9, 19) });
    expect(main.props).toMatchObject({ railroad: 'BNSF Railway', lastUpdated: 'October 18, 2026' }); // midnight UTC on the 19th is still the 18th here
  });
  it('names yards and owners readably and drops what is off the map', () => {
    const [e] = yards([yard(1252, 'MILL ST YARD (BNSF)', 'KCTL', [[[-94.6308, 39.0785], [-94.6294, 39.0785]]], 'KANSAS CITY TRANSPORTATION CO LLC')], undefined, 5);
    expect(e.label).toBe('Mill St yard (BNSF)');
    expect(e.props!.railroad).toBe('Kansas City Transportation Co LLC');
    expect(e.props!.lastUpdated).toBeUndefined();
    expect(yards([yard(9, 'FAR', 'UP', [[[-97.3, 37.7], [-97.29, 37.7]]])], undefined, 0)).toEqual([]);
    expect(titled('LOGISTICS PARK KS CITY')).toBe('Logistics Park KS City');
  });
});

describe('positions filed in the wrong place', () => {
  // Real records, 2026-12-21
  const at = (longitude: string, latitude: string, street: string, railroadname = 'Kansas City Terminal Railway Company') => crossings([{ crossingid: '663541H', railroadname, street, latitude, longitude,
    crossingtype: 'Public', crossingclosed: 'No', crossingposition: 'At Grade', totaldaylightthrutrains: '4' }]).entities.length;
  it('leaves out Kansas City Terminal crossings filed far east of its tracks', () => { expect(at('-94.361984', '39.042961', 'GENESSEE ST')).toBe(0); expect(at('-94.2742790', '39.0120960', '12TH ELMWOOD')).toBe(0); });
  it('keeps its real ones, and other railroads out east', () => { expect(at('-94.4189990', '39.0774000', '23RD ST. VIAD')).toBe(1); expect(at('-94.361984', '39.042961', 'NOLAND RD', 'Union Pacific Railroad Company')).toBe(1); });
});
