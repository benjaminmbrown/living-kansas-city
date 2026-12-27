import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { CITY } from '../shared/city.ts';
import { sides } from '../web/src/live/lotlines.ts';

const box = (x0: number, z0: number, x1: number, z1: number) => [x0, z0, x1, z0, x1, z1, x0, z1].map((v) => v * 10);
describe('property lines', () => {
  it('draw a side that two lots share once, though the files differ by a rounding', () => {
    const a = box(0, 0, 20, 30), b = box(20, 0, 40, 30); b[0] += 1; expect(sides([a, b], 0, 0)).toHaveLength(7);
  });
  it('leave a side to the square its middle is in, so that neighbors do not both draw it', () => {
    const lot = (x: number) => box(x, 0, x + 20, 30), west = sides([lot(490)], 0, 0), east = sides([lot(-510)], 1, 0); // the same lot, seen from both sides of x = 1000
    expect(west.length + east.length).toBe(4); expect([...west, ...east].flatMap((s) => [s[0], s[2]]).every((x) => x >= 989 && x <= 1011)).toBe(true);
  });
  it('lie where the square is: north is up, and z runs south', () => expect(sides([box(0, 0, 20, 30)], -11, 16)[0]).toEqual([-10500, -16500, -10480, -16500]));
  it('publish shapes and nothing about the land or who has it', () => {
    if (!CITY.lots) return; const dir = `cities/${CITY.id}/static${CITY.lots}`, index = JSON.parse(readFileSync(`${dir}/index.json`, 'utf8')); expect(Object.keys(index).sort()).toEqual(['by', 'tiles', 'updated']);
    for (const t of index.tiles) { const d = JSON.parse(readFileSync(`${dir}/${t}.json`, 'utf8')); expect(Object.keys(d).sort()).toEqual(['l', 's']); expect([...d.l, ...d.s].flat().every((v) => typeof v === 'number')).toBe(true); }
  });
});
