import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { load, toEntity } from '../adapters/culture/school-fields.ts';
import { entities } from '../adapters/culture/play.ts';
import { insideWay } from '../../../web/src/live/ways.ts';

const d = load(), WEST = 'Blue Valley West High School', at = (s: string, t: string) => d.places.filter((r) => r.at === s && r.type === t);
const px = (p: number[]) => [p[1] * 86505, -p[0] * 111017] as [number, number];

describe('kc-schoolfields', () => {
  it('has every field that the 2023 aerial photo shows at Blue Valley West, so that nobody looks for one that is missing', () => {
    expect([at(WEST, 'Baseball field'), at(WEST, 'Soccer field'), at(WEST, 'Football field'), at(WEST, 'Practice field'), at(WEST, 'Tennis court'), at(WEST, 'Running track')].map((r) => r.length)).toEqual([6, 3, 1, 2, 6, 1]);
  });
  it('gives the southern track, football field and ball field to the middle school there, not to the high school', () => {
    const south = d.places.filter((r) => r.shared && r.lon > -94.6905 && r.lat < 38.8315); expect(south.length).toBeGreaterThan(4); for (const r of south) expect(r.at, r.name).toBe('Pleasant Ridge Middle School');
  });
  it('says on every card of a shared site that the school was read from the layout, and never on another card', () => { for (const r of d.places) expect(/read from the layout/.test(String(toEntity(r, d.asOf)!.props.sharedGrounds ?? '')), r.name).toBe(!!r.shared); });
  it('never sends a reader to a school field as if it were open to everyone or a shop', () => {
    for (const r of d.places) expect(toEntity(r, d.asOf)!.props.access).toBe('At a school: may be closed to the public');
    for (const e of entities()) if (/school/i.test(e.label)) expect(e.props.access, e.label).not.toBe('For customers');
  });
  it('covers every level of school, and leaves out homes for young people', () => {
    const n = (l: string) => new Set(d.places.filter((r) => r.level === l).map((r) => r.at)).size; expect(n('high')).toBeGreaterThan(50); expect(n('middle')).toBeGreaterThan(40); expect(n('elementary')).toBeGreaterThan(100); expect(n('other')).toBeGreaterThan(20);
    expect(d.places.filter((r) => /Residential Center|Detention|Juvenile/.test(r.at))).toEqual([]);
  });
  it('makes up no field numbers', () => { for (const r of d.places) expect(r.name.split(',')[0], r.name).not.toMatch(/\d/); });
  it('stands each marker inside its own outline, on the map', () => { for (const r of d.places) { expect(toEntity(r, d.asOf), r.id).not.toBeNull(); expect(insideWay(r.path.map(px), ...px([r.lat, r.lon])), `${r.id} ${r.name}`).toBeGreaterThan(0); } });
  it('has each field once, and agrees with the counts per school of the sport layers', () => {
    expect(new Set(d.places.map((r) => r.id)).size).toBe(d.places.length);
    const rows = (JSON.parse(readFileSync(new URL('../play/play.json', import.meta.url), 'utf8')) as { places: { name: string; type: string; count?: number }[] }).places;
    const sites = [...new Set(d.places.filter((r) => !r.shared).map((r) => r.at))]; let same = 0;
    for (const s of sites) { const row = rows.find((r) => r.name === `${s} tennis courts`); if (!row) continue; same++; expect(at(s, 'Tennis court').length, s).toBe(row.count); }
    expect(same).toBeGreaterThan(20);
  });
});
