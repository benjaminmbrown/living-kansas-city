import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Place } from '../../../web/src/ui/labels.ts';
import { toX, toZ } from '../../../shared/geo.ts';
import { Districts, read as outlines } from '../../../web/src/live/districts.ts';
import { Golf, holeRows, links, tiles, unpack, type CourseFile } from '../../../web/src/live/golf.ts';

const dir = new URL('../static/golf/', import.meta.url), read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const index = read('index.json'), file = (id: string): CourseFile => read(`${id}.json`), byName = (n: string) => index.courses.find((c: any) => c.name.startsWith(n));
const play = JSON.parse(readFileSync(new URL('../play/play.json', import.meta.url), 'utf8')).places, flat = { height: () => 0 };
const open = async (name: string, on = () => true) => { const names: Place[] = [], g = new Golf('', flat, (l) => names.push(...l), on, async (u) => read(u.slice(1))); await g.load(); const c = g.courses.find((q) => q.name.startsWith(name))!; await g.open(c); const x = (c.box[0] + c.box[2]) / 2, z = (c.box[1] + c.box[3]) / 2; g.update(1, 1, x, z, 1000); return { g, c, names, x, z }; };

describe('golf courses', () => {
  it('belong to courses the map already lists, one file each, and say so when one is closed', () => {
    const known = new Set(play.map((p: any) => p.id)); for (const c of index.courses) { if (c.status) { expect(c.name).toMatch(/^Former /); expect(known.has(c.id), 'a closed course is no place to play').toBe(false); continue; } expect(known.has(c.id), c.name).toBe(true); expect(c.name).not.toMatch(/closed|former/i); }
    expect(readdirSync(dir).filter((f) => f.endsWith('-golf.json')).map((f) => f.slice(0, -5)).sort()).toEqual(index.courses.map((c: any) => c.id).sort()); expect(index.courses.reduce((s: number, c: any) => s + c.holes, 0)).toBeGreaterThan(780);
  });
  it('number each hole once per course, so that a hole of a neighbour is never counted in', () => {
    for (const c of index.courses) { const seen = file(c.id).holes.filter((h) => h[0]).map((h) => `${h[1] ?? ''} ${h[0]}`); expect(new Set(seen).size, c.name).toBe(seen.length); }
  });
  it('keep a course together: no hole lies far from the rest', () => {
    for (const c of index.courses) for (const h of file(c.id).holes) { const near = play.find((p: any) => p.id === c.id), [x, z] = unpack(h[5])[0]; expect(Math.hypot(x - toX(near.lon), z - toZ(near.lat)), `${c.name} ${h[0]}`).toBeLessThan(2200); }
  });
  it('show a closed course as it was, and say on every card that it is closed', () => {
    const c = byName('Former Deer Creek'), d = file(c.id), l = links(c, d, '2026-12-27'), o = read('edges.json').districts.find((q: any) => q.id === c.id); expect(d.greens.length).toBe(19); expect(d.holes).toEqual([]); expect(l.length).toBe(1);
    for (const rows of [l[0].rows, o.rows]) expect(rows).toContainEqual(['Status', 'Closed on April 1, 2022']); expect(o.rows.find((r: any) => r[0] === 'From')[1]).toContain('USGS');
  });
  it('do not count the houses in the middle of a course as its land', () => {
    const land = (n: string) => { const o = read('edges.json').districts.find((q: any) => q.name.startsWith(n)); return [Number(o.rows.find((r: any) => r[0] === 'Land')[1].match(/\d+/)[0]), o.rings.length]; };
    expect(land('Nicklaus Golf Club at LionsGate')).toEqual([185, 5]); expect(land('Former Deer Creek')).toEqual([145, 3]);
  });
  it('tell apart the two courses at The National, whose holes run between each other', () => { for (const n of ['The National Golf Club', 'The Bluffs']) expect(file(byName(n).id).holes.map((h) => h[0]).sort((a, b) => a! - b!)).toEqual(Array.from({ length: 18 }, (_, i) => i + 1)); });
  it('add up to the par of the course where every hole has one', () => { const h = file(byName('Swope Memorial').id).holes; expect(h).toHaveLength(18); expect(h.reduce((s, q) => s + q[2]!, 0)).toBeGreaterThanOrEqual(70); expect(h.reduce((s, q) => s + q[2]!, 0)).toBeLessThanOrEqual(73); });
  it('number holes matched from a scorecard as a round is walked: right par, and each tee near the green before it', () => {
    const par: Record<string, number> = { 'Gardner Golf Course': 36, 'Heritage Park': 71, 'Hillcrest': 72, 'Nicklaus': 72, 'Staley Farms': 72, 'Tomahawk Hills': 70 };
    for (const [n, want] of Object.entries(par)) {
      const c = byName(n), h = file(c.id).holes; expect(c.fitted, n).toBe(true); expect(h.map((q) => q[0]), n).toEqual(Array.from({ length: h.length }, (_, i) => i + 1)); expect(h.reduce((s, q) => s + q[2]!, 0), n).toBe(want);
      for (let i = 1; i < h.length; i++) { if (i === 9) continue; const g = unpack(h[i - 1][5]).at(-1)!, t = unpack(h[i][5])[0]; expect(Math.hypot(g[0] - t[0], g[1] - t[1]), `${n}: from green ${i} to tee ${i + 1}`).toBeLessThan(400); }
    }
  });
  it('leave out the holes that could only be guessed, and say how the others were numbered', () => {
    const c = byName('Shawnee Golf'), d = file(c.id), n = d.holes.map((h) => h[0]); for (const q of [4, 6, 7, 8, 9, 18]) expect(n).not.toContain(q); expect(n).toHaveLength(21);
    expect(links(c, d, '2026-12-20')[0].rows).toEqual(expect.arrayContaining([['Hole number', 'Matched from the scorecard'], ['Holes on the map', '21 so far']])); expect(links(byName('Swope Memorial'), file(byName('Swope Memorial').id), '2026-12-20')[0].rows.map((r) => r[0])).not.toContain('Hole number');
  });
  it('say a length measured off the map is that, and leave out what nobody mapped', () => {
    const bare = holeRows([3, null, null, null, null, [3900000, -9450000, 270, 0]], 'X'); expect(bare.map((r) => r[0])).toEqual(['Course', 'Length']); expect(bare[1][1]).toMatch(/^About 3\d\d yards, measured/); expect(holeRows([3, null, 4, 7, 375, [0, 0, 1, 1]], 'X').at(-1)).toEqual(['Length', '375 yards']);
    expect(links({ id: 'a', name: 'X', carts: 0, holes: 16 }, { holes: [[1, null, null, null, null, [0, 0, 1, 1]]], greens: [], tees: [], fairways: [], carts: [] }, '2026-12-20')[0].rows).toContainEqual(['Holes on the map', '16 so far']);
  });
  it('find the hole that was clicked, and light every cart path of a course as one', async () => {
    const { g, c } = await open('Swope Memorial'), hole = c.items!.find((i) => i.name === 'Hole 7')!, [a, b] = hole.lines[0].q; expect(g.pick((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 5)?.id).toBe(hole.id);
    const carts = c.items!.filter((i) => i.kind === 'Cart paths'); expect(carts).toHaveLength(1); expect(carts[0].lines.length).toBeGreaterThan(3); expect(g.pick(c.box[0] - 5000, c.box[1], 9)).toBeNull();
  });
  it('take their numbers away with the layer', async () => { let on = true; const { g, names, x, z } = await open('Swope Memorial', () => on); expect(names.length).toBeGreaterThanOrEqual(18); expect(names.every((n) => n.hi > 1)).toBe(true); on = false; g.update(2, 1, x, z, 1000); expect(names.every((n) => n.hi < 0)).toBe(true); expect(g.pick(x, z, 500)).toBeNull(); });
  it('cover a green with triangles of the same area, none too long to follow a slope', () => { const t = tiles([[0, 0], [100, 0], [100, 60], [0, 60], [0, 0]], 30), area = t.reduce((s, [a, b, c]) => s + Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2, 0); expect(area).toBeCloseTo(6000); expect(tiles([[0, 0], [1, 1]], 30)).toEqual([]); });
  it('have outlines that hold their own holes, and answer to a point on the ground', async () => {
    const d = new Districts('', flat, () => true, async () => read('edges.json'), [1, 1, 1, 1]); await d.load(); expect(d.list.length).toBeGreaterThanOrEqual(64);
    for (const o of d.list) for (const r of o.rings) expect(r[0], o.name).toEqual(r.at(-1));
    for (const n of ['Swope Memorial', 'Gardner Golf Course', 'Blue Hills']) { const c = byName(n), h = file(c.id).holes.map((q) => unpack(q[5])).map((q) => q[q.length >> 1]); expect(h.filter(([x, z]) => d.at(x, z)?.id === c.id).length, n).toBeGreaterThan(h.length * 0.9); }
    expect(outlines(read('edges.json')).every((o) => { const a = Number(o.rows.find((r) => r[0] === 'Land')![1].match(/\d+/)![0]); return a >= 5 && a < 900; })).toBe(true);
  });
  it('show an outline only for the course pointed at or picked', async () => {
    const d = new Districts('', flat, () => true, async () => read('edges.json'), [1, 1, 1, 1]); await d.load(); d.update(5); expect(d.group.visible).toBe(false); d.over = d.list[0].id; d.update(5); expect(d.group.visible).toBe(true); d.over = null; d.selected = d.list[1].id; d.update(5); expect(d.group.visible).toBe(true);
  });
});
