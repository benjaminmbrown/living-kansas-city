import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { load, toEntity } from '../adapters/culture/zoo.ts';

const d = load(), out = d.places.map((r) => toEntity(r, d)!), baked = JSON.parse(readFileSync(new URL('../static/zoo/index.json', import.meta.url), 'utf8'));
describe('the zoo', () => {
  it('makes a card of every place, each once, with the day of its own mapping', () => { expect(out.every(Boolean)).toBe(true); expect(out.length).toBeGreaterThan(90); expect(new Set(out.map((e) => e.id)).size).toBe(out.length); for (const e of out) { expect(e.props.at).toBe('Kansas City Zoo & Aquarium, Kansas City, Missouri'); expect(e.props.lastUpdated).toBeTruthy(); expect(e.props.from).toBe('OpenStreetMap'); } });
  it('says when a place was mapped long ago, and only then', () => { const by = (n: string) => out.find((e) => e.label === n)!; expect(by('Koi').props.note).toMatch(/years ago/); expect(by('Elephants').props.note).toBeUndefined(); for (const n of ['Miniature railway', 'Sky Safari', 'Kenyan Cruise']) expect(by(n).props.note).toMatch(/simulated/); });
  it('holds nothing but what a card needs', () => { for (const r of d.places) for (const k of Object.keys(r)) expect(['id', 'name', 'type', 'species', 'lat', 'lon', 'edited', 'path', 'paths']).toContain(k); expect(JSON.stringify(d)).not.toMatch(/@|phone|charge|opening/i); });
  it('has a railway that closes, a chairlift, a boat, fences and animals', () => { const q = baked.rail as number[][]; q.forEach((p, i) => { const n = q[(i + 1) % q.length]; expect(Math.hypot(n[0] - p[0], n[1] - p[1])).toBeLessThan(120); }); expect(baked.lift.length).toBeGreaterThan(10); expect(baked.boat.length).toBeGreaterThan(10); expect(baked.bars.length).toBeGreaterThan(300); expect(baked.herds.length).toBeGreaterThan(25); expect(baked.herds.some((h: unknown[]) => h[3] === 5)).toBe(true); });
});
