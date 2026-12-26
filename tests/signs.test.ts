import * as THREE from 'three';
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { LIMIT, SIGNAL, STOP, YIELD, lampOn, readSigns, signRows, growth, resize } from '../web/src/live/signs.ts';

describe('traffic signals', () => {
  it('never give both streets of a crossing green or yellow at once, and give each its turn, at every place', () => {
    for (let own = 0; own < 32; own++) { const seen = [new Set<number>(), new Set<number>()]; for (let t = 0; t < 200; t += 0.25) { const a = lampOn(own << 1, t), b = lampOn((own << 1) | 1, t); expect(a > 0 && b > 0, `${own} at ${t}`).toBe(false); seen[0].add(a); seen[1].add(b); } expect(seen[0].size).toBe(3); expect(seen[1].size).toBe(3); }
  });
  it('do not change all together across the city', () => { const n = Array.from({ length: 32 }, (_, own) => lampOn(own << 1, 1000)).filter((s) => s === 2).length; expect(n).toBeGreaterThan(6); expect(n).toBeLessThan(26); });
  it('go on without a jump when the clock starts over after an hour', () => { for (let v = 0; v < 64; v++) expect(lampOn(v, 3600)).toBe(lampOn(v, 0)); });
});
const path = new URL(`../cities/${CITY.id}/static${CITY.signs ?? '/none'}`, import.meta.url);
if (CITY.signs && existsSync(path)) describe('the city\'s signs', () => {
  const b = readFileSync(path), f = readSigns(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer), all = Array.from({ length: f.n }, (_, i) => f.at(i));
  it('are dated, of every kind, and say which are assumed', () => {
    expect(f.day).toMatch(/^20\d\d-\d\d-\d\d$/); for (const k of [SIGNAL, STOP, YIELD, LIMIT]) expect(all.filter((s) => s.kind === k).length).toBeGreaterThan(50);
    expect(all.filter((s) => s.kind === SIGNAL).every((s) => !s.guess)).toBe(true); expect(signRows(all.find((s) => s.kind === STOP && s.guess)!)[1][1]).toContain('Assumed'); expect(signRows(all.find((s) => s.kind === STOP && !s.guess)!)[1][1]).toBe('OpenStreetMap');
    for (const s of all) if (s.kind === LIMIT) expect(s.value % 5 === 0 && s.value >= 5 && s.value <= 80).toBe(true);
  });
  it('do not stand on top of each other', () => {
    const at = new Map<string, number>(); let twice = 0; for (const s of all) { const k = `${s.kind},${Math.round(s.x)},${Math.round(s.z)},${Math.round(s.head * 3)}`; twice += at.has(k) ? 1 : 0; at.set(k, 1); } expect(twice / all.length).toBeLessThan(0.002);
  });
});

it('a sign is true to scale on the street and never more than twice its size', () => {
  for (const d of [20, 120, 250]) expect(growth(d)).toBe(1);
  expect(growth(400)).toBeGreaterThan(1);
  for (const d of [600, 1300, 3000]) expect(growth(d)).toBe(2);
});

it('after a view with no signals, the next one still draws its poles', () => {
  // three.js keeps the size of the first buffers here and draws no more than that: poles stayed away and their lamps hung in the air (2026-12-26)
  const g = new THREE.InstancedBufferGeometry() as THREE.InstancedBufferGeometry & { _maxInstanceCount?: number };
  g._maxInstanceCount = 0; resize(g, 60);
  expect(g.instanceCount).toBe(60); expect(g._maxInstanceCount).toBeUndefined();
});
