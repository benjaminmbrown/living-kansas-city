import { describe, expect, it } from 'vitest';
import { build, clean, cells, plats, type Raw, type Name } from '../bake/names.ts';

/** Names below are real records from the OpenStreetMap extract and Platte County's subdivision layer. */
const osm = (n: string, a: number, more: Partial<Raw> = {}): Raw => ({ src: 'osm', k: 'landuse=residential', n, lat: 39.1, lon: -94.6, a, ...more });
const platte = (n: string, a: number, more: Partial<Raw> = {}): Raw => ({ src: 'platte', k: 'Subdivision', n, lat: 39.2, lon: -94.65, a, lots: 40, ...more });
const names = (r: Name[]) => r.map((x) => x.n).sort();

describe('cleaning a recorded name', () => {
  it.each([
    ['Riss Lake 12th Replat Lots 739 and 740', 'Riss Lake'],
    ['Copper Ridge Third Plat', 'Copper Ridge'],
    ['Chapel Ridge Subdivision Eighth Plat, Replat of Lots 199-201', 'Chapel Ridge'],
    ['Thousand Oaks 12thPlat', 'Thousand Oaks'],
    ['THOUSAND OAKS 13th PLAT,  PHASE A REPLAT OF LOTS 603 & 604', 'Thousand Oaks'],
    ["Lamer's Bluff, A Replat of Lots 1 and 2, Sherwood Forest", "Lamer's Bluff"],
    ['Platte Woods Block B', 'Platte Woods'],
    ['Bella Ridge - First Plat', 'Bella Ridge'],
    ['Little Farms Resurvey of Lots 24 thru 28', 'Little Farms'],
    ['Staley Meadows (Fifth Plat)', 'Staley Meadows'],
    ['Green Gardens II', 'Green Gardens'],
    ['Line Hills No 2', 'Line Hills'],
    ['Hillsborough Apartments Building 24', 'Hillsborough Apartments'],
    ['Villa Milano Clubhouse', 'Villa Milano'],
    ['Third Addition to Blair Heights', 'Blair Heights'],
    ['Lake Park 1st Addition', 'Lake Park'],
    ['Platte Woods Block - A', 'Platte Woods'],
    ['kingston_by_the_park', 'Kingston by the Park'],
    ['Englewood Vista;Englewood Vista Apartment Homes', 'Englewood Vista'],
  ])('%s -> %s', (raw, want) => expect(clean(raw)).toBe(want));

  it.each(['Final Plat, Lot 8-1, Townhomes at the National - 3rd Plat', 'Replat of Lot Split of Tract 23, Northwood Acres', 'LOT 4 REPLAT', '2ND PLAT', 'Building 36', 'Bldg 3', 'J', '28', '#200', 'Clubhouse', 'Apartment Office and Clubhouse', 'House', 'Providence Place Nursing Home', 'Rose Brooks Center', 'Buildirg 16'])('drops %s', (raw) => expect(clean(raw)).toBeNull());

  it.each([['SKYLINE TOWNHOMES', 'Skyline Townhomes'], ['NICKOLS RANCH', 'Nickols Ranch'], ["MCGEE'S ADDITION TO O'CONNOR", "McGee's Addition to O'Connor"]])('recases capitals: %s', (raw, want) => expect(clean(raw)).toBe(want));

  // a word that only looks like plat noise is part of the name
  it.each(['The Argyle on 12th', 'The Plateau', 'Brookside 51', '18th and Vine', 'The Manor Homes of Fox Crest', 'Ellsworth Addition', '12th Street Painted Ladies', "Queen's Commons"])('leaves %s alone', (raw) => expect(clean(raw)).toBe(raw));
});

describe("reading the county's answer", () => {
  // trimmed real response of 2026-12-21; the third plat is north of the map
  const subs = [
    { attributes: { CONVEYID: 2009009347, CONVEYNAME: 'Riss Lake 12th', d_CONVEYTY: 'Subdivision', Shape__Area: 164365.90625 }, centroid: { x: -94.66999149968365, y: 39.205332104644874 } },
    { attributes: { CONVEYID: 1995008027, CONVEYNAME: 'Riss Lake 7th', d_CONVEYTY: 'Subdivision', Shape__Area: 19736.484375 }, centroid: { x: -94.66929597047417, y: 39.20060464540209 } },
    { attributes: { CONVEYID: 1, CONVEYNAME: 'Adams Farms', d_CONVEYTY: 'Subdivision', Shape__Area: 96903.17578125 }, centroid: { x: -94.77843016764601, y: 39.43230527186352 } },
  ];
  it('keeps plats on the map, joins their lots by id, and turns Web Mercator area into ground area', () => {
    const r = plats(subs, new Map([[2009009347, 38]]));
    expect(r.map((x) => [x.n, x.k, x.lots])).toEqual([['Riss Lake 12th', 'Subdivision', 38], ['Riss Lake 7th', 'Subdivision', undefined]]);
    expect(r[0].a / 164365.90625).toBeCloseTo(0.6005, 3);
  });
});

describe('building the list', () => {
  it('merges the phases of one subdivision and the same name from both sources into one label', () => {
    const r = build([platte('Riss Lake 1st', 200e3), platte('Riss Lake 12th', 90e3, { lat: 39.205 }), osm('Riss Lake', 250e3, { lat: 39.201, lon: -94.651 })]);
    expect(r).toHaveLength(1);
    expect(r[0].n).toBe('Riss Lake');
    expect(r[0].a).toBe(290e3); // the larger source's total, not both sources added together
  });
  it('keeps two places that share a name but are far apart', () => expect(build([osm('Lakeview', 90e3), osm('Lakeview', 90e3, { lat: 38.9 })])).toHaveLength(2));
  it('leaves out a name the map already has nearby as a neighborhood, but not a namesake across the metro', () => {
    const place: Raw = { src: 'osm', k: 'place=neighbourhood', n: 'Briarcliff', lat: 39.1, lon: -94.6, a: 0 };
    expect(build([place, osm('Briarcliff', 90e3)])).toHaveLength(0);
    expect(build([{ ...place, k: 'place=village', a: 5e6 }, osm('Briarcliff', 90e3)])).toHaveLength(0);
    expect(build([place, osm('Briarcliff', 90e3, { lat: 38.8 })])).toHaveLength(1);
  });
  it('privacy: a family plat of a few lots, a split, a small tract or a farmstead never becomes a label', () => {
    expect(names(build([
      platte('Larrys Acres', 80e3, { lots: 3 }), platte('Petronella Estates', 80e3, { k: 'Minor Subdivision' }), platte('Reed Estates', 80e3, { lots: undefined }),
      osm('Todd Estates', 6532), osm("Swanson's Farm", 400e3), osm('Dembski Estates', 120e3, { r: 'rural' }), osm('Dixon House', 900, { k: 'building=residential' }),
      osm('J.V. Robinson and Sons', 58e3), osm('T.B. Watkins', 76e3), osm('Susannah Klamms Estate', 500e3), osm('Fergunson Farms', 12.3e3),
      platte('Wildwood West 7th', 80e3),
    ]))).toEqual(['Wildwood West']);
  });
  it('privacy: a tract the county counts only a few lots in stays out even when OpenStreetMap draws it large', () => {
    const near = { lat: 39.2, lon: -94.65 };
    expect(build([platte('Petronella Estates', 21e3, { lots: 5 }), osm('Petronella Estates', 90e3, near)])).toHaveLength(0);
    expect(build([platte('Riss Lake 7th', 21e3, { lots: 5 }), platte('Riss Lake 12th', 90e3, { lots: 38 }), osm('Riss Lake', 90e3, near)])).toHaveLength(1);
  });
  it('leaves out plats of shops, industry and churches', () => {
    expect(build([platte('Airworld Center 21st', 80e3), platte('Riverside Horizons Industrial VII East', 80e3), platte('Barry Park Plaza 3rd', 80e3), platte('Rock of Ages Ev Lutheran Church', 80e3)])).toHaveLength(0);
  });
  it('tells a complex from a subdivision, and gives many numbered buildings one label', () => {
    const b = (i: number) => osm(`Hillsborough Apartments Building ${i}`, 600, { k: 'building=apartments', lat: 39.1 + i * 0.0004 });
    const r = build([b(1), b(2), b(3), osm('Wexford', 90e3), osm('The Wade', 9000, { r: 'apartments', lat: 39.2 })]);
    expect(r.map((x) => [x.n, x.c]).sort()).toEqual([['Hillsborough Apartments', true], ['The Wade', true], ['Wexford', false]]);
  });
  it('files each name in the cell that holds it', () => {
    const c = cells([{ n: 'A', x: 10, z: -10, a: 1e4, c: false }, { n: 'B', x: 8001, z: 10, a: 1e4, c: true }], 8000);
    expect(c).toEqual({ '0_-1': [['A', 10, -10, 100, 0]], '1_0': [['B', 8001, 10, 100, 1]] });
  });
});
