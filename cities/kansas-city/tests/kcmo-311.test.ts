import { describe, expect, it } from 'vitest';
import { event, street } from '../adapters/civic/kcmo-311.ts';

const base = { reported_issue: '1', current_status: 'new', open_date_time: '2026-12-14T09:00:00.000', latitude: '39.0694', longitude: '-94.5746', incident_address: '813 E 31st Ter Kansas City 64109' };
const at = (issue_type: string, issue_sub_type: string) => event({ ...base, issue_type, issue_sub_type }, Date.UTC(2026, 11, 14, 15));

describe('kcmo-311', () => {
  it('never publishes a house number or ZIP', () => {
    expect(street('813 E 31st Ter Kansas City 64109')).toBe('E 31st Ter');
    expect(at('Water Service', 'Break on Water Main')?.title).toBe('Break on water main: E 31st Ter');
  });
  it('drops reports about people, animals, a home\'s own service and complaints against a property', () => {
    for (const [t, s] of [['Animal Services', 'Stray At Large'], ['Tents or Sleeping Structures', 'Private Property'], ['Water Service', 'No Water'],
      ['Property Violations', 'Open to Entry'], ['Healthy Homes', 'Rental Property  Healthy Homes Rental Inspection'], ['Vehicles and Parking', 'Abandoned on Street'],
      ['Trash  Recycling  Bulky Services', 'Missed Trash'], ['Health Code Violations', 'Noise']]) expect(at(t, s), `${t} | ${s}`).toBeNull();
  });
  it('keeps the spot for public infrastructure but rounds everything else, without a street', () => {
    const main = at('Water Service', 'Break on Water Main')!;
    expect(main.lat).toBe(39.0694); expect(main.props?.topic).toBe('water'); expect(main.severity).toBe(1);
    const other = at('Right-of-Way / Inspections', 'Street Utility/Contractor Work Site')!;
    expect(other.props?.approx).toBe(true); expect(other.place).toBe('Kansas City'); expect(other.lat).toBe(39.069);
  });
  it('does not read "street" as a tree', () => {
    expect(at('Traffic Signs and Street Markings', 'New Sign Request')?.props?.topic).toBe('sign');
    expect(at('Trees City Row', 'Tree Down')?.props?.topic).toBe('tree');
  });
  it('calls only a pothole a pothole, not all street upkeep', () => {
    expect(at('A Pothole', 'Pothole in the Street')?.props?.topic).toBe('pothole');
    expect(at('Street Maintenance', 'Maintenance')?.props?.topic).toBe('road surface');
  });
  it('keeps events until the next weekly batch, not one day', () => {
    const e = at('A Pothole', 'Pothole in the Street')!;
    expect(e.expires! - Date.UTC(2026, 11, 14, 15)).toBe(9 * 86400e3);
  });
});
