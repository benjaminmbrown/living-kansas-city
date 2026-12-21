import { describe, expect, it } from 'vitest';
import { group, summarize } from '../adapters/civic/kcpd-reports.ts';

const row = (report: string, description: string, area = 'CPD', date = '2026-12-13T10:00:00.000', at = [-94.58, 39.09]) =>
  ({ report, description, area, report_date: date, location: { type: 'Point', coordinates: at } });

describe('kcpd-reports', () => {
  it('never counts violent, sex, domestic, drug or weapon offences', () => {
    for (const d of ['Simple Assault', 'Aggravated Assault', 'Murder', 'Forcible Rape', 'Forcible Fondling', 'Intimidation', 'Drug / Narcotic Violations', 'Weapon Law Violations', 'Family Offenses, Nonviolent'])
      expect(group(d), d).toBeUndefined();
    expect(summarize([row('A', 'Aggravated Assault'), row('B', 'Murder')])).toEqual([]);
  });
  it('counts a report once even though the dataset has one row per person involved', () => {
    const [e] = summarize([row('A', 'Motor Vehicle Theft'), row('A', 'Motor Vehicle Theft'), row('A', 'Motor Vehicle Theft'), row('B', 'Shoplifting')]);
    expect(e.props?.count).toBe(2); expect(e.detail).toContain('vehicle theft 1');
  });
  it('is one rounded point per division, never a report location', () => {
    const out = summarize([row('A', 'Shoplifting', 'CPD', undefined, [-94.5834, 39.0912]), row('B', 'Robbery', 'NPD', undefined, [-94.5612, 39.2001]), row('C', 'Robbery', 'NPD', undefined, [-94.5788, 39.2213])]);
    expect(out).toHaveLength(2);
    const north = out.find((e) => e.props?.district === 'NPD')!;
    expect(north.lat).toBe(39.21); expect(north.title).toMatch(/^North Patrol: 2 /);
  });
  it('covers only the 7 days up to the newest report', () => {
    const out = summarize([row('A', 'Shoplifting', 'CPD', '2026-12-13T10:00:00'), row('B', 'Shoplifting', 'CPD', '2026-12-05T10:00:00')]);
    expect(out[0].props?.count).toBe(1);
  });
});
