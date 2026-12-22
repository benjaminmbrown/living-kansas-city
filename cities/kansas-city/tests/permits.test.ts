import { describe, expect, it } from 'vitest';
import { business, digs, openings, place, projects, safeName } from '../adapters/civic/permits.ts';
import { streetAddress, streetName } from '../adapters/civic/_geocode.ts';

// Rows trimmed from data.kcmo.org w8jz-wjgn, read 2026-12-21
const NOW = Date.parse('2026-12-21T18:00:00Z');
const row = (issue_date: string, work_class: string, project: string | undefined, line1: string, extra: Record<string, string> = {}) =>
  ({ permit_number: `PW-EXC-${issue_date.slice(0, 10)}-${work_class.length}`, issue_date, work_class, project, permit_status: 'Issued', main_address_line1: line1, main_address_line2: 'Kansas City, MO 64130', ...extra });

const NEW = [
  row('2026-12-09T10:00:00.000', 'New', 'Bayer Elevator Addition', '8400 Hawthorne Rd SITE- IV'),
  row('2026-11-11T10:00:00.000', 'New', 'Promise Place', '4423 Olive St A-2'),
  row('2026-11-11T09:00:00.000', 'New', 'Promise Place', '4443 Olive St'),
  row('2026-11-30T10:00:00.000', 'Addition', '4630 Holly Apartments Deck Rebuild', '4630 Holly St'),
  row('2026-09-28T10:00:00.000', 'New', 'Berkley Riverfront Louvered Canopy', '1400 E Riverfront Dr Louvered Canopy'),
  row('2026-12-10T10:00:00.000', 'New', 'Voided Tower', '1 Main St', { permit_status: 'Voided-City' }),
  row('2026-10-01T10:00:00.000', 'New', 'Amer Abbas / KC Metro Auto Sales', '1035 N Kansas Ave'),
  row('3036-03-04T14:55:33.000', 'New', 'Impossible date', '2 Main St'),
];

describe('kcmo-projects', () => {
  const out = projects(NEW, NOW);
  it('keeps real buildings, one per project, and drops decks, canopies, void permits and future dates', () => {
    expect(out.map((e) => e.title)).toEqual(['New building: Bayer Elevator Addition', 'New building: Promise Place', 'New building: KC Metro Auto Sales']);
    expect(out[1].props.permits).toBe(2);
  });
  it('asks the geocoder for the street address without site and unit notes', () => {
    expect(out[0].address).toBe('8400 Hawthorne Rd, Kansas City, MO 64130');
    expect(out[1].place).toBe('4423 Olive St, Kansas City');
  });
  it('expires from the newest real row and shows nothing when that row is over 60 days old', () => {
    expect(out[0].expires).toBe(out[0].t + 60 * 86400e3);
    expect(projects(NEW, Date.parse('2027-03-01T00:00:00Z'))).toEqual([]);
  });
});

describe('kcmo-openings', () => {
  const co = (d: string, project: string, line: string) => row(d, 'Certificate of Occupancy (Commercial)', project, line);
  const out = openings([
    co('2026-11-17T09:49:35.000', 'Fleet Feet at Brookside Shops Tenant Finish', '314 W 63rd St B'),
    co('2026-11-09T07:16:09.000', 'Amer Abbas / KC Metro Auto Sales', '1035 N Kansas Ave'),
    co('2026-11-19T14:11:40.000', 'Katz on Main Apartment Building', '3948 Main St'),
    co('2026-11-30T13:08:55.000', 'Mayfair 500 Renovation', '12940 Wornall Rd BLDG 500'),
    co('2026-11-09T14:10:49.000', 'CARRIAGE CLUB ICE RINK REPLACEMENT', '5301 State Line Rd'),
    co('2026-11-23T15:23:50.000', 'Rediscover Addition and Renovation on Blue Ridge', '9550 Blue Ridge Blvd'),
    co('2026-11-10T10:00:00.000', 'Landlord Work at 4630 Troost', '4630 Troost Ave'),
    co('2026-11-06T12:00:54.000', 'Hudson Pointe Decks', '8810 Old Santa Fe Rd'),
  ], NOW);
  it('names the business, not the person or the construction job, and leaves out housing, decks and rework of spaces already in use', () => {
    expect(out.map((e) => e.title)).toEqual(['Cleared to occupy: Fleet Feet at Brookside Shops', 'Cleared to occupy: KC Metro Auto Sales']);
    expect(JSON.stringify(out)).not.toContain('Abbas');
    expect(out[0].kind).toBe('business');
  });
  it('keeps a name that only has a tenant finish note', () => { expect(business('Goodwill Tenant Finish On E Bannister')).toBe('Goodwill'); });
});

describe('kcmo-street-digs', () => {
  const dig = (work: string, line: string, expiry: string, issued = '2026-09-22T11:36:06.000') => row(issued, work, 'KILL9939', line, { expiration_date: expiry });
  const rows = [
    dig('Water Main/Pipeline', '10616 N Jefferson St', '2026-12-22T00:00:00.000'),
    dig('Sanitary Sewer', '4412 Garfield Ave', '2027-01-15T10:00:00.000', '2026-12-10T10:00:00.000'),
    dig('Communication', '1467 Main St', '2026-12-01T00:00:00.000'),
    dig('Soil Boring', '600 NW 75th St', '2027-01-01T00:00:00.000'),
  ];
  const out = digs(rows, NOW);
  it('keeps permits still in force for utility work', () => { expect(out.map((e) => e.title)).toEqual(['Street opening permit, sewer: Garfield Ave', 'Street opening permit, water line: N Jefferson St']); });
  it('publishes no house number or project code, and rounds the point to about 100 m', () => {
    const e = place(out[1], [39.271234, -94.578765]);
    expect([e.lat, e.lon]).toEqual([39.271, -94.579]);
    expect(e.props.approx).toBe(true);
    const shown = JSON.stringify(e); expect(shown).not.toMatch(/10616|KILL|64130|address/);
    expect(e.end).toBe(Date.parse('2026-12-23T06:00:00Z')); // a bare date lasts that whole day, Chicago time
  });
});

describe('street addresses', () => {
  it('cuts building notes and keeps names with a suffix inside them', () => {
    expect(streetAddress('2450 Dr. Martin Luther King Jr. Blvd')).toBe('2450 Dr. Martin Luther King Jr. Blvd');
    expect(streetAddress('9150 N Revere St Garage 5')).toBe('9150 N Revere St');
    expect(streetAddress('3817 Paseo')).toBe('3817 Paseo');
    expect(streetName('901 E 24th Ter')).toBe('E 24th Ter');
  });
});

describe('names that may be a person', () => {
  it('shows the address instead, and keeps the name out of the id as well', () => {
    const made = [...projects([row('2026-12-01T10:00:00.000', 'New', 'Jordan Q. Sample', '100 Main St')], NOW), ...openings([row('2026-12-01T10:00:00.000', 'Certificate of Occupancy (Commercial)', 'Sample, Jordan', '100 Main St')], NOW)];
    expect(made.map((e) => e.title)).toEqual(['New building: 100 Main St', 'Cleared to occupy: 100 Main St']);
    expect(JSON.stringify(made)).not.toMatch(/jordan|sample/i);
  });
  it('keeps names that read as a business or a building', () => { for (const n of ['KC Metro Auto Sales', 'Promise Place', 'Goodwill', 'Building 7 Lot 2']) expect(safeName(n)).toBe(n); });
});
