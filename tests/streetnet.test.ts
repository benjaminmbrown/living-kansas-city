import { describe, expect, it } from 'vitest';
import { lanesFor, type Node, StreetNet } from '../web/src/live/streetnet.ts';
import { drive, make, type Way } from './helpers/streets.ts';

const at = (net: StreetNet, x: number, z: number) => { for (const s of net.squares.values()) for (const n of s.nodes) if (Math.hypot(n.x - x, n.z - z) < 3) return n; throw new Error(`no corner at ${x}, ${z}`); };

describe('the streets as a network', () => {
  it('cuts a street where another ends on it or goes through it, and joins the pieces', () => { const net = new StreetNet(); net.add(1, 0, 0, [make([[30, 2, -200, 0, 200, 0], [30, 2, 50, 0, 50, 150], [30, 2, -80, -100, -80, 100]])]); expect(at(net, 50, 0).out.length).toBe(3); expect(at(net, -80, 0).out.length).toBe(4); });
  it('does not join a bridge to what goes on under it', () => { const net = new StreetNet(); net.add(1, 0, 0, [make([[31, 4, -200, 0, 200, 0]]), make([[31, 4, 0, -200, 0, 200, 7]])]); expect(net.squares.get(1)!.nodes.length).toBe(4); });
  it('goes on over the edge of a square, and no longer when the next one has gone', () => {
    const net = new StreetNet(), a = net.add(1, 0, 0, [make([[31, 4, 0, 0, 500, 0]])]); const edge = at(net, 500, 0); expect(edge.out.length).toBe(1); net.add(2, 1000, 0, [make([[31, 4, -500, 0, 0, 0]])]); expect(edge.out.length).toBe(2); expect(edge.squares.length).toBe(2); expect(a.gates).toContain(edge);
    net.remove(2); expect(edge.out.length).toBe(1); expect(edge.squares).toEqual([a]);
  });
  it('leaves the middle one of an odd number of lanes to the side of the yellow line it is on', () => { // painted after the first floor(n / 2) lanes, counted from the left as the road is drawn
    for (const n of [2, 3, 4, 5]) { const wide = 60, lw = (wide / 4 - 1.6) / n, line = (Math.floor(n / 2) - n / 2) * lw; const on = lanesFor(31, wide, n, 1), back = lanesFor(31, wide, n, -1).map((v) => -v); expect(on.length + back.length).toBe(n); for (const v of on) expect(v).toBeGreaterThan(line); for (const v of back) expect(v).toBeLessThan(line); } });
  it('drives a one-way street one way only', () => { const net = new StreetNet(); net.add(1, 0, 0, [make([[30, 1 + 16, 0, 0, 100, 0]])]); const r = net.squares.get(1)!.runs; expect(r.length).toBe(1); expect(r[0].to.x).toBeCloseTo(100); expect(lanesFor(31, 60, 4, 1)).toHaveLength(2); for (const d of [1, -1] as const) for (const o of lanesFor(31, 60, 4, d)) expect(o).toBeGreaterThan(0); });
});
describe('the way to a destination', () => {
  // two squares side by side: a street straight through a neighborhood, and an avenue round it that is longer but faster
  const town = () => { const net = new StreetNet(); net.add('w', 0, 0, [make([[31, 4, 0, 0, 0, 100], [31, 4, 0, 100, 500, 100], [30, 2, 0, 0, 500, 0], [30, 2, 250, 0, 250, 100]])]); net.add('e', 1000, 0, [make([[31, 4, -500, 100, 0, 100], [31, 4, 0, 100, 0, 0], [30, 2, -500, 0, 0, 0], [30, 2, 0, 0, 100, 0]])]); return net; };
  it('is the quickest one, over the edge of a square too', () => { const net = town(), end = at(net, 1100, 0), g = net.goal(1100, 0, end), start = at(net, 0, 0).into.find((r) => r.road === 0)!; const way = drive(net, start, g); expect(way[way.length - 1]).toBe(end); expect(way).toContain(at(net, 500, 100)); expect(way).not.toContain(at(net, 500, 0)); });
  it('is the same as when the whole network is searched at once', () => {
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), net = new StreetNet(); // a town of four squares with streets left out here and there
    for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const w: Way[] = []; for (let a = -500; a <= 400; a += 100) for (let b = -450; b <= 450; b += 100) { if (rnd() < 0.8) w.push([rnd() < 0.3 ? 31 : 30, rnd() < 0.15 ? 17 : 2, a, b, a + 100, b]); if (rnd() < 0.8) w.push([rnd() < 0.3 ? 31 : 30, 2, b, a, b, a + 100]); } net.add(`${i},${j}`, i * 1000, j * 1000, [make(w)]); } net.work(Infinity);
    const all = [...new Set([...net.squares.values()].flatMap((s) => s.nodes))]; for (let t = 0; t < 5; t++) { const end = all[Math.floor(rnd() * all.length)], g = net.goal(end.x, end.z, end); net.solve(g); const cost = new Map<Node, number>([[end, 0]]), todo = new Set([end]); for (const n of todo) { todo.delete(n); for (const r of n.into) { const c = cost.get(n)! + r.time; if (c < (cost.get(r.from) ?? Infinity) - 1e-9) { cost.set(r.from, c); todo.add(r.from); } } } let far = 0; for (const n of all) { const c = cost.get(n) ?? Infinity, l = net.left(n, g); if (c === Infinity) expect(l).toBe(Infinity); else { expect(Math.abs(l - c)).toBeLessThan(0.05); far++; } } expect(far).toBeGreaterThan(100); }
  });
  it('leads out of what is known, on the side the destination is', () => { const net = town(); net.remove('e'); const g = net.goal(9000, 100), way = drive(net, at(net, 0, 100).into.find((r) => r.from === at(net, 0, 0))!, g); expect(net.left(at(net, 0, 0), g)).toBeLessThan(Infinity); expect(way[way.length - 1].x).toBe(500); });
  it('is worked out anew when a square comes that makes it shorter', () => { const net = new StreetNet(); net.add('w', 0, 0, [make([[30, 2, 0, 0, 500, 0], [30, 2, 0, 0, 0, 500]])]); const g = net.goal(1500, 0); net.solve(g); const v = net.version; net.add('e', 1000, 0, [make([[31, 4, -500, 0, 500, 0]])]); expect(net.version).toBeGreaterThan(v); net.solve(g); expect(net.left(at(net, 500, 0), g)).toBeLessThan(net.left(at(net, 0, 0), g)); });
});
