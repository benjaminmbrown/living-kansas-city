import { describe, expect, it } from 'vitest';
import { load, toEntity, type Row } from '../adapters/culture/complexes.ts';
import { entities } from '../adapters/culture/play.ts';

const rows = load().flatMap((d) => d.places), of = (course: string) => rows.filter((r) => r.type.startsWith('Disc golf') && (r.area ?? '').startsWith(course));
const far = (a: number[], b: number[]) => Math.hypot((a[0] - b[0]) * 111200, (a[1] - b[1]) * 86540);

describe('disc golf courses hole by hole', () => {
  it('has every hole of the 18-hole courses once, so a player can follow the numbers round', () => {
    for (const c of ['Shawnee Mission Park', 'Big Bull Creek', 'LaBenite', 'Swope Park', 'Legacy Park', 'Prairie Center', 'Bad Rock Creek'])
      expect(of(c).map((r) => +r.mark).filter(Boolean).sort((a, b) => a - b), c).toEqual(Array.from({ length: 18 }, (_, i) => i + 1));
    expect(of('Art Nine').length).toBe(9); expect(of('Hidden Valley').length).toBe(9);
  });
  it('keeps the lengths of the park district maps: a basket given to the wrong tee would be far off', () => {
    const l = (r: Row) => r.paths!.map((p) => p.slice(1).reduce((n, q, i) => n + far(p[i], q), 0) * 3.2808), printed = rows.filter((r) => r.printed); expect(printed.length).toBe(54);
    for (const r of printed) { const first = l(r)[0]; expect(Math.min(...r.printed!.map((f) => Math.abs(f - first))), `${r.name} ${r.printed} ${first}`).toBeLessThan(26); }
    expect((toEntity(of('Big Bull Creek')[0], '2026-12-19')!.props as Record<string, string>).length).toBe('668 feet, as printed on the map');
  });
  it('stands the marker at the end of a line, and no throw is longer than a hole can be', () => {
    for (const r of rows.filter((r) => r.type === 'Disc golf hole' && r.paths)) {
      expect(far(r.paths![0].at(-1)!, [r.lat, r.lon]), r.name).toBeLessThan(2);
      for (const v of r.feet ?? r.printed!) { expect(v, r.name).toBeGreaterThan(80); expect(v, r.name).toBeLessThan(1300); }
    }
  });
  it('says what is missing where a course has no lines, and gives no number the map does not have', () => {
    for (const r of rows.filter((r) => r.type === 'Disc golf hole' && !r.paths)) expect(r.has, r.name).toMatch(/not mapped yet|without the line of play/);
    const u = of('Art Nine')[0] as Row; expect(u.unnumbered).toBe(true); expect(u.name).not.toMatch(/\d/);
  });
  it('credits the park district with the day of its map, and OpenStreetMap for the rest', () => {
    const p = (c: string) => toEntity(of(c)[0], '2026-12-19')!.props as Record<string, string>;
    expect(p('Big Bull Creek').from).toMatch(/Johnson County Park & Recreation District/); expect(p('Big Bull Creek').lastUpdated).toBe('October 16, 2023');
    expect(p('Swope').from).toBe('OpenStreetMap'); expect(p('Swope').lastUpdated).toBe('December 19, 2026');
  });
  it('claims no more than the map does: a point that is only marked as disc golf is not called a basket', () => {
    const b = of('Blue Valley West'); expect(b.length).toBe(11); for (const r of b) { expect(r.type).toBe('Disc golf spot'); expect(r.has).toMatch(/not whether it is a tee or a basket.*may be closed/); }
    expect(rows.some((r) => /practice/i.test(r.name))).toBe(false);
    const e = entities().find((e) => e.label.startsWith('Lexington Lake Park disc'))!.props as Record<string, string>; expect(e.lastUpdated).toBe('December 20, 2023'); expect(e.from).toMatch(/Park & Recreation District/);
  });
  it('lists each course once in the disc golf layer', () => {
    const c = entities().filter((e) => (e.props as { layer?: string }).layer === 'discgolf');
    for (const n of ['Swope Park', 'Art Nine', 'Lexington Lake Park', 'Big Bull Creek', 'Prairie Center', 'Harmony Elementary School']) expect(c.filter((e) => e.label.includes(n)).length, n).toBe(1);
  });
});
