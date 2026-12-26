import { describe, expect, it } from 'vitest';
import { updated } from '../adapters/culture/_updated.ts';
import * as complexes from '../adapters/culture/complexes.ts';
import { entities } from '../adapters/culture/play.ts';
import * as schools from '../adapters/culture/school-fields.ts';
import * as trails from '../adapters/culture/trails.ts';

describe('Last updated', () => {
  it('is the day in the file, not a day earlier for anyone west of London', () => { expect(updated('2026-12-24')).toBe('December 24, 2026'); expect(updated('2026-01-01.0')).toBe('January 1, 2026'); expect(updated('soon')).toBeUndefined(); });
  it('is on every trail, field and court card, so that a reader can judge how old the details are', () => {
    const c = complexes.load(), t = trails.load(), f = schools.load(), all = [...f.places.map((r) => schools.toEntity(r, f.asOf)!), ...entities(), ...c.flatMap((d) => d.places.map((r) => complexes.toEntity(r, d.asOf)!)), ...t.trails.map((r) => trails.toEntity(r, t.asOf)!)];
    expect(all.length).toBeGreaterThan(1000); for (const e of all) { expect(e.props.lastUpdated, e.id).toMatch(/^[A-Z][a-z]+ \d{1,2}, 20\d\d$/); expect(Object.keys(e.props).filter((k) => !['path', 'mark', 'color', 'layer', 'url'].includes(k)).length, e.id).toBeLessThanOrEqual(10); }
  });
});
