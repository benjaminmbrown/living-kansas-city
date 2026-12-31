import type { Lanes } from '../../web/src/engine/roads.ts';
import type { Line } from '../../web/src/live/queues.ts';
import { type Goal, type Node, type Run, StreetNet } from '../../web/src/live/streetnet.ts';
import { type Car, Trips } from '../../web/src/live/trips.ts';

/** Roads as [material, lanes and one-way bit, x0, z0, x1, z1, height at either end], in the square's own metres. */
export type Way = [number, number, number, number, number, number, number?, number?];
export function make(list: Way[]): Lanes { const at: number[] = [], ways: number[] = []; for (const [mat, info, x0, z0, x1, z1, y0 = 0, y1 = y0] of list) { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.ceil(L / 40)), from = at.length / 4; for (let k = 0; k <= n; k++) at.push(x0 + ((x1 - x0) * k) / n, y0 + ((y1 - y0) * k) / n, z0 + ((z1 - z0) * k) / n, (L * k) / n); ways.push(from, at.length / 4, mat, mat === 30 ? 36 : 60, info, 5); } return { at: new Float32Array(at), ways: new Int32Array(ways) }; }
/** Drives by the field from the end of a run and tells the corners. */
export function drive(net: StreetNet, r: Run, g: Goal, most = 60): Node[] { net.work(Infinity); if (g.version !== net.version) net.solve(g); const out = [r.to]; while (out.length < most && r.to !== g.node) { const w = net.ways(r, g).filter(([, c]) => c < Infinity).sort((a, b) => a[1] - b[1]); if (!w.length) break; r = w[0][0]; out.push(r.to); } return out; }
/** An avenue 1 km long with two lanes each way, and one car after another setting out along it. `lines` are for those; `over` has the lines that somebody's nose has just gone over. */
export function road(lines: Line[], secs: number, see: (t: number, cars: Car[], over: number[]) => void, every = 4, start = 1000) {
  const net = new StreetNet(); net.add(1, 0, 0, [make([[31, 4, -500, 0, 500, 0]])]); let n = 0; const trips = new Trips(net, { lines: (_, dir) => (dir > 0 ? lines : []), pace: [7.5, 10, 24], lean: 0, long: (_, s) => (s < 0.1 ? 20 : 5), seen: () => true }), run = net.squares.get(1)!.runs.find((r) => r.dir > 0)!, was = new Map<Car, number>();
  for (let k = 0; k * 0.05 < secs; k++) { const t = k * 0.05, over: number[] = []; if (k % Math.round((every * 20) / 2) === 0) trips.put(run, 14, trips.lanes(run)[n % 2] ? [2, 6][n % 2] : null, ((n++ * 0.37) % 1) + 0.001, start + t); trips.run(start + t, 0, 0, 480, 1e9); for (const c of trips.cars) { const x = c.x + 500, p = was.get(c); if (p != null) for (const l of lines) if (p < l.s - 0.25 && x >= l.s - 0.25) over.push(l.s); was.set(c, x); } see(t, trips.cars, over); }
}
