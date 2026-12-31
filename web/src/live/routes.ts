import type { Place } from '../ui/labels.ts';
import type { NetLine } from './network.ts';

/** Numbered highways (tools/bake/routes.py): a stretch that is several at once has them all, and a highway is lit from one end of the map to the other. */
export interface RouteFile { asOf: string; /** full names of the states by their short ones */ states: Record<string, string>; /** I, US or a state; number; what follows it; miles on the map */ roads: [string, number, string, number][]; lines: [number[], number[]][] }
export const ROUTES: [string, string][] = [['#5b9dff', 'Interstates'], ['#ffffff', 'US highways'], ['#ffc24d', 'State highways']];
const rank = (sys: string) => (sys === 'I' ? 0 : sys === 'US' ? 1 : 2);
export function routeNet(f: RouteFile, toX: (lon: number) => number, toZ: (lat: number) => number): NetLine[] {
  return f.lines.map(([on, l], id) => { const q: [number, number, number][] = []; let a = 0, b = 0; for (let i = 0; i < l.length; i += 2) { a += l[i]; b += l[i + 1]; q.push([toX(b / 1e5), toZ(a / 1e5), 0]); } const r = rank(f.roads[on[0]][0]); return { id, q, color: ROUTES[r][0], minor: r === 2, whole: on }; });
}
export function routeName(f: RouteFile, i: number) { const [s, n, more] = f.roads[i]; return `${s === 'I' ? 'Interstate' : s === 'US' ? 'US' : `${f.states[s] ?? s} Highway`} ${n}${more ? ` ${more}` : ''}`; }
export const routeKind = (f: RouteFile, i: number) => { const s = f.roads[i][0]; return s === 'I' ? 'Interstate highway' : s === 'US' ? 'US highway' : 'State highway'; };
/** `with` are the highways that share the road at the spot picked. */
export function routeRows(f: RouteFile, i: number, shared: number[], metric: boolean): [string, string][] {
  const mi = f.roads[i][3], also = shared.filter((k) => k !== i).map((k) => routeName(f, k)); return [['On this map', metric ? `About ${Math.round(mi * 1.609)} km` : `About ${Math.max(1, Math.round(mi))} mile${Math.round(mi) > 1 ? 's' : ''}`], ...(also.length ? [['Shares the road here with', also.join(', ')] as [string, string]] : []), ['From', 'OpenStreetMap contributors']];
}
const SHORT: Record<string, string> = { Business: 'Bus', Alternate: 'Alt', Express: 'Exp', Bypass: 'Byp', Truck: 'Trk' };
/** What a shield says: the number alone, as on the signs, but with its state on a state's highway. */
export function shieldText(f: RouteFile, i: number) { const [s, n, more] = f.roads[i]; return `${rank(s) === 2 ? `${s} ` : ''}${n}${more ? ` ${SHORT[more] ?? more}` : ''}`; }
/** Shields along every highway: a few that show from afar, more between them the nearer one is, never two of one highway close together. */
/** Is none of them nearer than that, squared? Plainly written: a hundred thousand pairs while the page opens. */
function clearOf(l: [number, number][], p: [number, number], d2: number) { for (let k = 0; k < l.length; k++) { const x = l[k][0] - p[0], z = l[k][1] - p[1]; if (x * x + z * z < d2) return false; } return true; }
export function shields(f: RouteFile, net: NetLine[], off: () => boolean): Place[] {
  const out: Place[] = []; f.roads.forEach(([s], i) => {
    const spots: [number, number][] = []; for (const l of net) if (l.whole!.includes(i)) { let left = 200; for (let k = 1; k < l.q.length; k++) { const [a, b] = l.q[k - 1], [c, d] = l.q[k], m = Math.hypot(c - a, d - b); let at = left; for (; at < m; at += 400) spots.push([a + ((c - a) * at) / m, b + ((d - b) * at) / m]); left = at - m; } if (l.q.length > 1 && left === 200) spots.push([l.q[0][0], l.q[0][1]]); }
    if (!spots.length) for (const l of net) if (l.whole!.includes(i)) { const m = l.q[l.q.length >> 1]; spots.push([m[0], m[1]]); break; }
    const taken: [number, number][] = [], r = rank(s); for (const apart of [16000, 8000, 4000, 2000, 1000]) for (const p of spots) if (clearOf(taken, p, apart * apart)) { taken.push(p); out.push({ n: shieldText(f, i), x: p[0], z: p[1], rank: 1 + r * 2, cls: `sh sh-${['i', 'us', 'st'][r]}`, lo: 0, hi: apart === 16000 && r < 2 ? 999 : apart / (r === 2 ? 130 : 90), pad: 4, open: { kind: routeKind(f, i), road: i }, off }); }
  }); return out;
}
/** What people put before the number, besides the state's name, its two letters or, as Kansans say K-10, its first one. */
const SAID: Record<number, string[]> = { 0: ['i', 'interstate', 'interstate highway'], 1: ['us', 'us highway', 'us route', 'united states highway'], 2: ['state', 'state highway', 'state route', 'state road', 'sr'] }, ANY = ['highway', 'hwy', 'route', 'rt', 'freeway'];
/** The highways that answer what was typed ("i-435", "us 69", "k10", "435"), with how well, on the scale of match.ts. A number alone may as well be a bus or a street, so it counts for less. */
export function findRoutes(f: RouteFile, typed: string): [road: number, w: number][] {
  const m = /^([a-z ]*?) ?(\d+)(?: ([a-z]+))?$/.exec(typed.toLowerCase().replace(/[.,]/g, '').replace(/[-\s]+/g, ' ').replace(/([a-z])(\d)/g, '$1 $2').trim()); if (!m) return []; const [, by, no, more = ''] = m, out: [number, number][] = [];
  f.roads.forEach(([s, n, x], i) => {
    const r = rank(s), state = (f.states[s] ?? '').toLowerCase(), said = [...SAID[r], ...(r === 2 ? [s.toLowerCase(), s[0].toLowerCase(), state, ...ANY.flatMap((a) => [`${s.toLowerCase()} ${a}`, `${state} ${a}`])] : []), ...ANY], N = String(n);
    if (by && !said.includes(by)) return; if (more && !(x.toLowerCase().startsWith(more) || (SHORT[x] ?? '').toLowerCase() === more)) return;
    const w = N === no ? (by ? 9 : 4) : by && N.startsWith(no) ? 3 : 0; if (w) out.push([i, w - r * 0.1 - (x && !more ? 0.5 : 0)]);
  }); return out;
}
