/**
 * How the golf carts of live/golfers.ts get about: where one waits beside a tee and a green, which way it takes, and where it is at any second. A cart keeps to a cart path of the map where one leads
 * from about here to about there, and else goes beside the line of the hole. It starts and brakes gently and turns no tighter than it can, and its two riders walk to it, get in, and get out. No browser parts in here.
 */
export type P2 = [number, number];
/** A place to stand, and which way it points, in radians from north by east. */ export interface Stop { at: P2; head: number }
export interface Stay extends Stop { a: number; b: number }
export interface Leg { /** sets out, arrives */ a: number; b: number; q: P2[]; L: number; v: number }
/** `legs[i]` leads from `stays[i]` to the next. */
export interface Buggy { /** the driver, and who sits beside */ who: number[]; stays: Stay[]; legs: Leg[] }

/** m/s, about 12 miles an hour; seconds to get up to it; seconds to get in or out; m/s on foot */ export const TOP = 5.4, RAMP = 3, SIT = 1.6, STEP = 1.4;
/** metres from one waiting cart to the next one's middle */ const GAP = 3.7;
export const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const long = (q: P2[]) => q.reduce((s, p, i) => (i ? s + dist(p, q[i - 1]) : 0), 0);
export const bearing = (a: P2, b: P2) => Math.atan2(b[0] - a[0], a[1] - b[1]);
const turn = (a: number, b: number) => { const d = (b - a) % (2 * Math.PI); return d > Math.PI ? d - 2 * Math.PI : d < -Math.PI ? d + 2 * Math.PI : d; }, soft = (u: number) => { const k = Math.min(1, Math.max(0, u)); return k * k * (3 - 2 * k); };
/** So far ahead and so far to the right of a place. */
export const off = ({ at: [x, z], head }: Stop, ahead: number, right: number): P2 => [x + Math.sin(head) * ahead + Math.cos(head) * right, z - Math.cos(head) * ahead + Math.sin(head) * right];
/** The seat on one side, -1 left and 1 right, and where one stands to get into it. */
export const seat = (s: Stop, side: number) => off(s, -0.28, side * 0.27), door = (s: Stop, side: number) => off(s, -0.2, side * 1.15);

/** Seconds for so many metres, from standing to standing, and how many of them are behind it after `t`. */
export const takes = (L: number, v = TOP) => (L < v * RAMP ? 2 * Math.sqrt((L * RAMP) / v) : L / v + RAMP);
export function gone(t: number, L: number, v = TOP): number { const T = takes(L, v), k = v / RAMP, r = Math.min(RAMP, T / 2); return t <= 0 ? 0 : t >= T ? L : t < r ? (k * t * t) / 2 : t > T - r ? L - (k * (T - t) ** 2) / 2 : (k * r * r) / 2 + k * r * (t - r); }
/** The point so many metres along a line. */
export function along(q: P2[], d: number): P2 { let left = Math.max(0, d); for (let i = 1; i < q.length; i++) { const s = dist(q[i - 1], q[i]); if (left <= s && s) { const k = left / s; return [q[i - 1][0] + (q[i][0] - q[i - 1][0]) * k, q[i - 1][1] + (q[i][1] - q[i - 1][1]) * k]; } left -= s; } return q[q.length - 1]; }
/** Is a line anywhere within `r` metres of a point? Its box is worked out once. */
const boxes = new WeakMap<P2[], [number, number, number, number]>();
function close(q: P2[], [x, z]: P2, r: number) { let b = boxes.get(q); if (!b) { b = [Infinity, Infinity, -Infinity, -Infinity]; for (const [u, v] of q) { b[0] = Math.min(b[0], u); b[1] = Math.min(b[1], v); b[2] = Math.max(b[2], u); b[3] = Math.max(b[3], v); } boxes.set(q, b); } return x > b[0] - r && z > b[1] - r && x < b[2] + r && z < b[3] + r; }
/** Is a place within a ring? */
export function within(r: P2[], [x, z]: P2): boolean { let odd = false; for (let i = 1; i < r.length; i++) { const [a, b] = r[i - 1], [c, d] = r[i]; if (b > z !== d > z && x < ((c - a) * (z - b)) / (d - b) + a) odd = !odd; } return odd; }
/** metres from the water at which one goes round it */ const SHORE = 4;
/** The nearest dry place to one that lies in a pond, or close to its edge. */
export function dry(p: P2, ponds: P2[][]): P2 { for (const r of ponds) { if (!close(r, p, 2)) continue; const wet = within(r, p), [s, d] = nearest(r, p); if (!wet && d > 1.5) continue; const e = along(r, s), u = along(r, Math.max(0, s - 0.5)), v = along(r, s + 0.5), l = dist(u, v) || 1, n: P2 = [(v[1] - u[1]) / l, -(v[0] - u[0]) / l]; for (const m of [SHORE, -SHORE, SHORE * 2, -SHORE * 2]) { const o: P2 = [e[0] + n[0] * m, e[1] + n[1] * m]; if (ponds.every((w) => !close(w, o, 1) || !within(w, o))) return o; } } return p; }
/** Where a straight way from a to b meets a ring: shares of the way, and places along the ring. */
function meets(r: P2[], a: P2, b: P2): [number, number][] { const out: [number, number][] = [], dx = b[0] - a[0], dz = b[1] - a[1]; let s = 0; for (let i = 1; i < r.length; i++) { const p = r[i - 1], ex = r[i][0] - p[0], ez = r[i][1] - p[1], l = Math.hypot(ex, ez), D = dx * ez - dz * ex; if (D) { const u = ((p[0] - a[0]) * ez - (p[1] - a[1]) * ex) / D, w = ((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / D; if (u >= 0 && u <= 1 && w >= 0 && w < 1) out.push([u, s + w * l]); } s += l; } return out.sort((x, y) => x[0] - y[0]); }
const apart = (r: P2[], a: P2, b: P2) => { const m: P2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; return !close(r, m, dist(a, b) / 2); };
/** How long the edge of a pond is, and every 5 metres of it a place a little way off, null where that is in the water or too near it. */
const shores = new WeakMap<P2[], { L: number; spots: (P2 | null)[] }>();
function shore(r: P2[]) {
  let w = shores.get(r); if (w) return w; const L = long(r), spots: (P2 | null)[] = [], turns = r.reduce((n, p, k) => (k ? n + (p[0] - r[k - 1][0]) * (p[1] + r[k - 1][1]) : 0), 0) < 0 ? 1 : -1;
  for (let c = 0; c < L; c += 5) { const u = along(r, Math.max(0, c - 1)), v = along(r, Math.min(L, c + 1)), k = dist(u, v) || 1, p = along(r, c), o: P2 = [p[0] + ((v[1] - u[1]) / k) * SHORE * turns, p[1] - ((v[0] - u[0]) / k) * SHORE * turns]; spots.push(!within(r, o) && nearest(r, o)[1] > SHORE * 0.6 ? o : null); }
  shores.set(r, (w = { L, spots })); return w;
}
/** The same way, but round the ponds and not across, on the shorter side. A pond in which it begins or ends stays as it is, and one that would take it very far about. */
export function skirt(line: P2[], ponds: P2[][]): P2[] {
  let q = line; if (!ponds.length) return q;
  for (const r of ponds) {
    const out: P2[] = [q[0]]; for (let i = 1; i < q.length; i++) {
      const a = q[i - 1], b = q[i], hit = apart(r, a, b) ? [] : meets(r, a, b); if (hit.length > 1 && hit.length % 2 === 0) {
        const { L, spots } = shore(r), [, s] = hit[0], [, e] = hit[hit.length - 1], on = (((e - s) % L) + L) % L, way = on < L / 2 ? 1 : -1, far = Math.min(on, L - on), d = dist(a, b); if (far < d * 2.5 + 60) {
          const l: P2[] = [a]; for (let m = 0, n = Math.max(1, Math.ceil(far / 5)), was = -1; m <= n; m++) { const k = Math.floor(((((s + (way * far * m) / n) % L) + L) % L) / 5) % spots.length, o = spots[k]; if (o && k !== was) l.push(o); was = k; } l.push(b);
          /* straight on wherever the water is not in the way */ for (let k = 0; k < l.length - 1; ) { let j = k + 1; while (j < l.length - 1 && !(meets(r, l[k], l[j + 1]).length || nearest(r, [(l[k][0] + l[j + 1][0]) / 2, (l[k][1] + l[j + 1][1]) / 2])[1] < 2.5)) j++; out.push(l[j]); k = j; } continue;
        }
      }
      out.push(b);
    } q = out;
  } return q;
}
/** Where on a line one is nearest to a point: metres from its beginning, and metres away. */
function nearest(q: P2[], [x, z]: P2): [number, number] { let s = 0, best = 0, least = Infinity; for (let i = 1; i < q.length; i++) { const [a, b] = q[i - 1], dx = q[i][0] - a, dz = q[i][1] - b, l = Math.hypot(dx, dz), u = l ? Math.min(1, Math.max(0, ((x - a) * dx + (z - b) * dz) / (l * l))) : 0, d = Math.hypot(a + dx * u - x, b + dz * u - z); if (d < least) { least = d; best = s + l * u; } s += l; } return [best, least]; }
/** The part of a line between two places on it, in that order. */
function piece(q: P2[], a: number, b: number): P2[] { const lo = Math.min(a, b), hi = Math.max(a, b), out: P2[] = [along(q, lo)]; let s = 0; for (let i = 1; i < q.length; i++) { s += dist(q[i - 1], q[i]); if (s > lo + 1 && s < hi - 1) out.push(q[i]); } out.push(along(q, hi)); return a > b ? out.reverse() : out; }
/** How long a way of `steer` is, and the place so many metres along it: its points are a metre apart but for the last. */
export const run = (q: P2[]) => q.length - 2 + dist(q[q.length - 2], q[q.length - 1]);
const spot = (q: P2[], d: number): P2 => { const i = Math.max(0, Math.min(q.length - 2, Math.floor(d))), a = q[i], b = q[i + 1], k = Math.max(0, Math.min(1, i === q.length - 2 ? (d - i) / (dist(a, b) || 1) : d - i)); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
/** The way a cart really takes when it follows a line: it starts as it stands, looks a few metres ahead and turns no tighter than `TIGHT` metres, but for the last bit before it stops. */
const TIGHT = 3.2, AHEAD = 5.5;
function steer({ at: [x, z], head }: Stop, line: P2[]): P2[] {
  const L = long(line), end = line[line.length - 1], out: P2[] = [[x, z]], ds = 0.5; let s = 0, h = head; if (L < 0.5) return [[x, z], end];
  /* what it heads for keeps a few metres ahead and waits for nobody, or a cart would circle round a corner it cannot reach */
  for (let n = 0; n < L * 3 + 120; n++) { const here: P2 = [x, z]; while (s < L && dist(here, along(line, s)) < AHEAD) s += 0.5; const aim = along(line, s), left = dist(here, aim); if (s >= L && left < 0.7) break;
    const most = ds / Math.min(TIGHT, Math.max(1.25, left * 0.42)), t = turn(h, bearing(here, aim)); h += Math.max(-most, Math.min(most, t)); x += Math.sin(h) * ds; z -= Math.cos(h) * ds; if (n % 2) out.push([x, z]); }
  if (out.length > 2 && dist(out[out.length - 1], end) < 1) out.pop(); out.push(end); return out;
}

/** The way from one stop to another: along a mapped path if one comes within `NEAR` metres of both and is no great detour, and else by way of `mids`. */
const NEAR = 45;
export function route(from: Stop, to: Stop, mids: P2[], paths: P2[][], /** it has to end up pointing as `to` says */ exact = false, ponds: P2[][] = []): P2[] {
  const d = dist(from.at, to.at); let way = mids, mapped = false, least = Infinity;
  if (d > 30) for (const q of paths) { if (!close(q, from.at, NEAR) || !close(q, to.at, NEAR)) continue; const [a, x] = nearest(q, from.at), [b, y] = nearest(q, to.at), L = Math.abs(a - b) + x + y; if (x < NEAR && y < NEAR && Math.abs(a - b) > d * 0.4 && L < d * 1.9 + 30 && L < least) { least = L; mapped = true; way = piece(q, a, b); } }
  const q: P2[] = [from.at]; for (const p of way) if (dist(p, q[q.length - 1]) > 2.5 && dist(p, to.at) > 8 && dist(p, from.at) > 5) q.push(p); if (exact && d > 18) q.push(off(to, -7, 0)); q.push(to.at); /* a mapped path has its bridges */ return steer(from, !mapped || q.length < 4 ? skirt(q, ponds) : [...skirt(q.slice(0, 2), ponds), ...q.slice(2, -2), ...skirt(q.slice(-2), ponds)]);
}

/** Two places on a path near `p` for cart `c` of a group, between `lo` and `hi` metres away from it, pointing towards `to`; null if there is no path. `clear` refuses a place. */
function beside(paths: P2[][], p: P2, lo: number, hi: number, to: P2, c: number, clear: (q: P2) => boolean): Stop | null {
  let best: [P2[], number] | null = null, least = hi; for (const q of paths) { if (!close(q, p, hi)) continue; let s = 0; for (let i = 1; i < q.length; i++) { const u = q[i - 1], l = dist(u, q[i]); if (dist(u, p) < hi + l) for (let k = 0; k < l; k += 3) { const a: P2 = [u[0] + ((q[i][0] - u[0]) * k) / l, u[1] + ((q[i][1] - u[1]) * k) / l], d = dist(a, p); if (d > lo && d < least && clear(a) && long(q) > 12) { least = d; best = [q, s + k]; } } s += l; } } if (!best) return null;
  const [q, s] = best, L = long(q), ends: [P2, P2] = [along(q, Math.max(0, s - 2)), along(q, Math.min(L, s + 2))], way = Math.cos(turn(bearing(ends[0], ends[1]), bearing(along(q, s), to))) >= 0 ? 1 : -1, head = way > 0 ? bearing(ends[0], ends[1]) : bearing(ends[1], ends[0]), here: Stop = { at: along(q, s), head }; if (!c) return here;
  const k = s - way * GAP * c; if (k > 0 && k < L) { const at = along(q, k), u = along(q, Math.max(0, k - 2)), v = along(q, Math.min(L, k + 2)); return { at, head: way > 0 ? bearing(u, v) : bearing(v, u) }; } return { at: off(here, -GAP * c, 0), head };
}
/** Where a cart waits while its riders tee off: on the path beside the tee but not in front of it, or on the grass to the right. */
export function teeStop(tee: P2, aim: P2, c: number, paths: P2[][], ponds: P2[][] = []): Stop { const t: Stop = { at: tee, head: bearing(tee, aim) }, fx = Math.sin(t.head), fz = -Math.cos(t.head); return beside(paths, tee, 8, 38, aim, c, ([x, z]) => { const a = (x - tee[0]) * fx + (z - tee[1]) * fz; return a < 4; }) ?? { at: dry(off(t, -2 - GAP * c, 9.5), ponds), head: t.head }; }
/** And while they putt: off the green, on the side of the next tee. */
export function greenStop(cup: P2, out: P2, c: number, paths: P2[][], ponds: P2[][] = []): Stop { const t: Stop = { at: cup, head: bearing(cup, out) }; return beside(paths, cup, 18, 55, out, c, () => true) ?? { at: dry(off(t, 27 - GAP * c, 3), ponds), head: t.head }; }

/** Where a cart is, which way it points and how fast it goes, `t` seconds into a hole. */
export function cartAt(c: Buggy, t: number): Stop & { v: number } {
  let i = 0; while (i < c.legs.length && t >= c.legs[i].b) i++; const g = c.legs[i], s = c.stays[i]; if (!g || t <= g.a) return { at: s.at, head: s.head, v: 0 };
  if (g.L < 1.5) { const e = c.stays[i + 1], u = (t - g.a) / (g.b - g.a), k = soft(u); return { at: [s.at[0] + (e.at[0] - s.at[0]) * k, s.at[1] + (e.at[1] - s.at[1]) * k], head: s.head + turn(s.head, e.head) * k, v: (g.L / (g.b - g.a)) * 6 * u * (1 - u) }; }
  const d = gone(t - g.a, g.L, g.v), at = spot(g.q, d), way = (m: number) => bearing(spot(g.q, m - 1.6), spot(g.q, m + 1.6)), e = c.stays[i + 1]; /* it pointed another way while it stood, which wears off over the first metres, and so at the end */ return { at, head: way(d) + turn(way(0), s.head) * (1 - soft(d / 4)) + turn(way(g.L), e.head) * soft(1 - (g.L - d) / 6), v: (gone(t - g.a + 0.1, g.L, g.v) - gone(t - g.a - 0.1, g.L, g.v)) / 0.2 };
}
