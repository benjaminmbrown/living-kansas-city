import { matcher } from './match.ts';

/** One thing in a layer's list. x and z are its place on the map, in metres. */
export interface Listed { id: string; name: string; sub: string; x: number; z: number }

/** What a layer's list shows: the nearest first, narrowed by what was typed (a name or the line under it), at most `limit`. */
export function listed(all: Listed[], typed: string, from: { x: number; z: number }, limit = 200): { rows: (Listed & { d: number })[]; total: number } {
  const q = typed.trim(), sc = matcher(q), hit = q ? all.filter((i) => sc(i.name) > 0 || sc(i.sub) > 0) : all;
  const rows = hit.map((i) => ({ ...i, d: Math.hypot(i.x - from.x, i.z - from.z) })).sort((a, b) => a.d - b.d || a.name.localeCompare(b.name));
  return { rows: rows.slice(0, limit), total: rows.length };
}
