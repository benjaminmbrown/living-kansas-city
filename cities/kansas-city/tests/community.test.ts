import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * The baked cards. They are shown as fact on a public map, so: each must belong to the name it opens from, every picture must
 * say whose it is and under what licence, and nothing about people or property may be in them.
 */
const DIR = new URL('../static/names/', import.meta.url), read = (f: string) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8'));
const cells = read('meta.json').cells as string[], index = read('index.json') as [string, number, number, number, string, string, string][];
const cards: [string, any][] = [...cells.flatMap((c) => (existsSync(new URL(`d/${c}.json`, DIR)) ? Object.entries(read(`d/${c}.json`)) : [])), ...(read('d/places.json') as any[]).map((p) => [p.n, p] as [string, any])];

describe('neighborhood cards', () => {
  it('are filed under the ids the names carry, in the same cell', () => {
    const ids = new Set<string>(), rows = new Map<string, any[]>();
    for (const c of cells) for (const r of read(`${c}.json`)) { expect(r[5], `${r[0]} has no id`).toBeTruthy(); expect(ids.has(r[5]), r[5]).toBe(false); ids.add(r[5]); rows.set(`${c} ${r[5]}`, r); }
    for (const f of readdirSync(new URL('d/', DIR))) if (f !== 'places.json') for (const id of Object.keys(read(`d/${f}`))) expect(rows.has(`${f.slice(0, -5)} ${id}`), `${f} ${id}`).toBe(true);
    expect(index.length).toBe(rows.size);
    // the search box calls each what its card calls it
    const kind = new Map(cards.map(([id, d]) => [id, d.k as string]));
    for (const [n, , , k, id] of index) if (kind.has(id)) expect(k === 2, n).toBe(kind.get(id) === 'Neighborhood');
    for (const [n, x, z, , id, , c] of index) expect(rows.get(`${c} ${id}`)?.slice(0, 3), n).toEqual([n, x, z]);
  });
  it('credit every picture, with a licence that allows commercial use', () => {
    for (const [id, d] of cards) for (const p of d.p ?? []) {
      expect(p.u, id).toMatch(/^https:\/\/(upload|thumb)\.wikimedia\.org\//); expect(p.f, id).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
      expect(p.a?.trim(), id).toBeTruthy(); expect(p.c, id).toMatch(/^(Public domain|CC0|CC BY(-SA)? \d\.\d)/i); expect(p.c, id).not.toMatch(/\b(NC|ND)\b/);
    }
  });
  it('hold only the fields a card shows: no owners, residents, values or contacts', () => {
    for (const [id, d] of cards) {
      for (const k of Object.keys(d)) expect(['n', 'x', 'z', 'k', 't', 'r', 'h', 'l', 'b', 'u', 'p', 'a', 'm'], `${id} ${k}`).toContain(k);
      if (d.h !== undefined) expect(d.h, id).toBeGreaterThanOrEqual(8);
      if (d.u !== undefined) expect(d.u, id).toMatch(/^https?:\/\/[^@\s]+$/);
      for (const k of Object.keys(d.a ?? {})) expect(['name', 'url', 'rental', 'builder', 'by', 'checked', 'pages'], `${id} ${k}`).toContain(k);
      if (d.m) expect(Object.keys(d.m).sort(), id).toEqual(['from', 'updated']);
      for (const r of d.r ?? []) expect(r.length, id).toBeGreaterThanOrEqual(4);
    }
  });
});
