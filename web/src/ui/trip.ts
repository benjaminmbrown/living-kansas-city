import type { End, Trip } from '../live/movers.ts';

/**
 * The words for where somebody made up comes from and goes to. Only parts of town, streets, parks and kinds of places: never an address, and never one house.
 * No browser parts in here. x is east, z south, in metres.
 */
export interface Names { /** the town or district whose outline a point is in, its middle and its size in square metres */ area(x: number, z: number): { n: string; x: number; z: number; a: number } | null; /** names on the map with their kinds, as in App.poi */ poi: readonly { n: string; k: string; x: number; z: number }[]; /** names of streets, each at several places along it */ streets: readonly [string, number, number][] }

const /** larger than this, and the side of it is told too */ LARGE = 100e6, PART = /^(Suburb|Neighbourhood|Quarter|Village|Hamlet|Locality)$/, TOWN = /^(City|Town|Village|Hamlet)$/, DOORS = ['A place of worship', 'A school', 'A shop', 'A public building', 'A restaurant'], WAYS = ['north', 'east', 'south', 'west'];
function nearest<T>(l: readonly T[], at: (t: T) => [number, number] | null, e: End): [T, number] | null { let b: T | null = null, d0 = Infinity; for (const t of l) { const p = at(t); if (!p) continue; const d = Math.hypot(p[0] - e.x, p[1] - e.z); if (d < d0) { d0 = d; b = t; } } return b && [b, d0]; }
/** Which way from one point to another. */
const way = (x: number, z: number) => WAYS[(Math.round(Math.atan2(x, -z) / (Math.PI / 2)) + 4) % 4];

/** The part of town a point is in, or what it is near to. */
export function part(e: End, n: Names): string {
  const p = nearest(n.poi, (q) => (PART.test(q.k) ? [q.x, q.z] : null), e); if (p && p[1] < 2500) return p[1] < 900 ? p[0].n : `Near ${p[0].n}`; const a = n.area(e.x, e.z); if (a) return a.a < LARGE ? a.n : `The ${way(e.x - a.x, e.z - a.z)} side of ${a.n}`;
  const t = nearest(n.poi, (q) => (TOWN.test(q.k) ? [q.x, q.z] : null), e); return t && t[1] < 8000 ? `Near ${t[0].n}` : `Out of town, to the ${way(e.x, e.z)}`;
}
const near = (s: string) => (s.startsWith('Near ') ? `n${s.slice(1)}` : s.startsWith('The ') ? `on t${s.slice(1)}` : s.startsWith('Out of') ? `o${s.slice(1)}` : `in ${s}`);
function spot(e: End, n: Names): string | null { const p = nearest(n.poi, (q) => (q.k === 'Park' ? [q.x, q.z] : null), e); if (p && p[1] < 200) return p[0].n; const s = nearest(n.streets, (q) => [q[1], q[2]], e); return s && s[1] < 150 ? `Near ${s[0][0]}` : null; }

/** The rows of a card. */
export function tripRows(t: Trip, n: Names): [string, string][] {
  const say = (e: End) => (e.door !== undefined ? DOORS[e.door] ?? 'A building' : e.lot ? (t.to.door !== undefined || t.from.door !== undefined ? 'The parking lot' : `A parking lot ${near(part(e, n))}`) : part(e, n)); let a: string, b: string;
  if (t.walk) { const dx = t.from.x - t.to.x, dz = t.from.z - t.to.z, end = (x: number, z: number) => `The ${way(x, z)} end of this path`; a = spot(t.from, n) ?? end(dx, dz); b = spot(t.to, n) ?? end(-dx, -dz); if (a === b) { a = end(dx, dz); b = end(-dx, -dz); } }
  else { a = say(t.from); b = say(t.to); if (a === b) b = `Another place ${near(b)}`; }
  return [['Coming from', a], ['Going to', b]];
}
