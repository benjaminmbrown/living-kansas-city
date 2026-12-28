import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { load, toEntity } from '../adapters/culture/farmstead.ts';
import { herdRows, type HerdFile } from '../../../web/src/live/herds.ts';

const read = (f: string) => JSON.parse(readFileSync(new URL(f, import.meta.url), 'utf8')), d = load(), out = d.places.map((r) => toEntity(r, d)!), baked = read('../static/farmstead/index.json') as HerdFile & { cages: number[][]; track: number[][]; wagon: number[][]; season: number[] };
describe('the farmstead in Overland Park, Kansas', () => {
  it('has a card for each thing to do, with its city and the day it was last looked at', () => { expect(out.every(Boolean)).toBe(true); expect(new Set(out.map((e) => e.id)).size).toBe(out.length); for (const e of out) { expect(e.props.at).toMatch(/Overland Park, Kansas$/); expect(e.props.lastUpdated).toBeTruthy(); } });
  it('says that what moves is simulated, and that a place which is not mapped is approximate', () => { const by = (n: string) => out.find((e) => e.label === n)!.props; for (const n of ['Pedal tractor track', 'Wagon rides']) expect(by(n).note).toMatch(/simulated/); expect(by('Wagon rides').note).toMatch(/assumed/); expect(by('Cow milking').from).toMatch(/approximate/); });
  it('claims the pen of the goats only, which is the one the map names: every other pen is called a guess', () => { baked.herds.forEach((h, i) => { const said = Object.fromEntries(herdRows(baked, i)); expect(said.Animals).toMatch(/^Simulated/); if (h[9] === 'Goats') { expect(h[4]).toBe(1); expect(said.Animals).toMatch(/The map says/); } else { expect(h[4]).toBe(0); expect(said.Animals).toMatch(/guess/); expect(said.Animals).not.toMatch(/The map says/); } }); expect(baked.herds.length).toBeGreaterThan(6); });
  it('keeps the animals of one pen out of the next: no two circles touch', () => { const c = baked.herds.flatMap((h) => Array.from({ length: h[8].length / 3 }, (_, k) => [h[0] + h[8][k * 3] / 10, h[1] + h[8][k * 3 + 1] / 10, h[8][k * 3 + 2] / 10])); c.forEach((a, i) => c.slice(i + 1).forEach((b) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(a[2] + b[2]))); });
  it('no longer calls the tractor track a running track', () => { expect(JSON.stringify(read('../play/fields.json'))).not.toMatch(/w922219320/); expect(JSON.stringify(read('../static/parks/grounds.json'))).not.toMatch(/Farmstead"[^}]*running track/); });
});
