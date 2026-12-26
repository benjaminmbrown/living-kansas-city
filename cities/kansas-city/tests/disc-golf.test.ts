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
    const f = (c: string, n: number) => Math.max(...of(c).find((r) => r.mark === String(n))!.feet!.map((v) => v));
    expect(Math.abs(f('Big Bull Creek', 1) - 668)).toBeLessThan(15); expect(Math.abs(f('Big Bull Creek', 14) - 641)).toBeLessThan(15);
    expect(of('Shawnee Mission Park').find((r) => r.mark === '5')!.feet!.some((v) => Math.abs(v - 217) < 15)).toBe(true);
  });
  it('stands the marker at the end of a line, and no throw is longer than a hole can be', () => {
    for (const r of rows.filter((r) => r.type === 'Disc golf hole' && r.paths)) {
      expect(far(r.paths![0].at(-1)!, [r.lat, r.lon]), r.name).toBeLessThan(2);
      for (const v of r.feet!) { expect(v, r.name).toBeGreaterThan(80); expect(v, r.name).toBeLessThan(1300); }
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
  it('lists each course once in the disc golf layer', () => {
    const c = entities().filter((e) => (e.props as { layer?: string }).layer === 'discgolf');
    for (const n of ['Swope Park', 'Art Nine', 'Lexington Lake Park', 'Big Bull Creek', 'Prairie Center', 'Nottingham Forest Park']) expect(c.filter((e) => e.label.includes(n)).length, n).toBe(1);
  });
});
