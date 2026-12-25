import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { LAMPS, LAMP_GLSL, lampKind } from '../web/src/engine/lamps.ts';
import { lampGlow } from '../web/src/engine/glow.ts';

describe('kinds of street light', () => {
  it('keep their numbers, which baked tiles hold: a new kind goes at the end', () => {
    expect(LAMPS.map((l) => l.id).slice(0, 13)).toEqual(['plain', 'post-top', 'street-3000', 'street-4000', 'avenue-3000', 'avenue-4000', 'highway-3000', 'highway-4000', 'high-mast', 'sodium', 'sodium-highway', 'area', 'yard']);
  });
  it('draw a tile from before there were kinds, or from a newer list, as the plain light it always had', () => {
    expect([lampKind(0), lampKind(LAMPS.length), lampKind(-1)]).toEqual([0, 0, 0]); expect(LAMPS[0]).toMatchObject({ color: [1, 0.7, 0.4], height: 7.5, reach: 9, strength: 1 });
  });
  it('light as wide a pool as their kind says, so that a mast over a junction is not a street light', () => {
    const mast = LAMPS.findIndex((l) => l.id === 'high-mast'), g = lampGlow(new Int16Array([0, 0, 0, 0, 160, 0, 0, mast]), 1, 1);
    expect([g.rows[3], g.rows[7]]).toEqual([9, LAMPS[mast].reach]); expect([...g.kinds]).toEqual([1, 1 + mast]);
  });
  it('spread a very wide pool over the ground it lies on, up a hill and down', () => {
    const mast = LAMPS.findIndex((l) => l.id === 'high-mast'), g = lampGlow(new Int16Array([0, 5, 0, mast]), 1, 1, (x) => x * 0.2), ys = [...g.rows].filter((_, i) => i % 4 === 1);
    expect(g.kinds.length).toBeGreaterThan(4); expect(Math.max(...ys)).toBeGreaterThan(3); expect(Math.min(...ys)).toBeLessThan(-3); for (let i = 0; i < g.kinds.length; i++) expect(Math.hypot(g.rows[i * 4], g.rows[i * 4 + 2]) + g.rows[i * 4 + 3]).toBeLessThanOrEqual(LAMPS[mast].reach + 0.01);
  });
  it('are lit by highways harder and from higher up than by homes, and every one says where it comes from', () => {
    const k = (id: string) => LAMPS.find((l) => l.id === id)!; for (const s of ['3000', '4000']) { expect(k(`highway-${s}`).strength).toBeGreaterThan(k(`street-${s}`).strength); expect(k(`highway-${s}`).height).toBeGreaterThan(k(`street-${s}`).height); }
    for (const l of LAMPS) { expect(l.source.length).toBeGreaterThan(10); expect(l.color.every((c) => c >= 0 && c <= 1)).toBe(true); } expect(LAMP_GLSL).toContain(`LAMP[${LAMPS.length}]`);
  });
  it('are only named in a city\'s rules if the list has them', () => {
    const rules = JSON.parse(readFileSync('cities/kansas-city/bake.json', 'utf8')).lamps, ids = new Set(LAMPS.map((l) => l.id)), seen: string[] = [];
    JSON.stringify(rules, (key, v) => { if (key === 'type' || key === 'oldType') seen.push(v); return v; }); expect(seen.length).toBeGreaterThan(4); expect(seen.filter((t) => !ids.has(t))).toEqual([]);
  });
});
