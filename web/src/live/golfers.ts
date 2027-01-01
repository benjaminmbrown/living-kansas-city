import * as THREE from 'three';
import type { Engine } from '../engine/engine.ts';
import { along, type Buggy, cartAt, door, dry, greenStop, long, off, type P2, route, run, seat, SIT, skirt, STEP, type Stop, takes, teeStop, TOP } from './buggies.ts';
import { h21 } from './cars.ts';
import { ANKLE, bend, HIP } from './gait.ts';
import { type CourseFile, unpack } from './golf.ts';
import { Figures, PAINT, type Part } from './figures.ts';
import { Seen } from './movers.ts';
import { type Now, outside } from './people.ts';

/**
 * Made-up golfers on real courses. Holes, from tee to green, are those of live/golf.ts; who plays is not: groups of two to four go from hole to hole by the clock, so that everyone sees the same ones. Each
 * drives, goes to the ball, plays it on to the green and putts, and now and then a shot is good enough to cheer. They talk while nobody is over a ball. Most go by cart, two in each (buggies.ts); on a short
 * course without cart paths, and now and then elsewhere, they walk with the bag on the back or on a trolley. Which courses are walked is a guess from the map, not what a club allows. How many are out is
 * assumed from the season, the light, the hour, the day and the weather, and nobody plays in winter. No tee times are used.
 */
/** One hole as it is played. */
export interface Hole { q: P2[]; L: number; par: number; /** the waters of the course */ ponds: P2[][] }
export interface Shot { /** who */ p: number; /** seconds into the hole at which the ball is hit, and for how long it goes */ t: number; fly: number; putt: boolean; from: P2; to: P2; /** it drops into the cup */ in: boolean; /** the others cheer when it comes to rest */ good: boolean }
/** A stay at one place: from, until, where, and where one looks. `bag` is where the bag stands meanwhile; without one it is carried from here on. */
export interface Post { a: number; b: number; x: number; z: number; look: P2; bag?: P2; /** the bag comes along from here */ take?: boolean; /** the way to the next place where it is not straight, round a pond */ via?: P2[]; /** the cart, its leg and the side of it on which one rides to the next place */ ride?: [cart: number, leg: number, side: number] }
/** Somebody says something, or laughs. */ export interface Word { t: number; p: number; laugh: boolean }
export interface Plan { n: number; shots: Shot[]; posts: Post[][]; /** when the last ball is in */ done: number; carts: Buggy[]; talk: Word[]; /** all are at the next tee, if there is one they can get to */ there: number | null }

export const /** seconds between a group and the next one */ TURN = 600, /** metres from the ball to the player */ OFF = 0.8; const /** seconds to get ready for a shot, and until the next one gets ready */ READY = 5, AFTER = 3.5, WALK = 1.42;
const dist = (a: P2, b: P2) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const parOf = (par: number | null, L: number) => par ?? (L < 215 ? 3 : L < 430 ? 4 : 5);
export function hole(line: number[], par: number | null, ponds: P2[][] = []): Hole { const q = unpack(line), L = q.reduce((s, p, i) => (i ? s + dist(p, q[i - 1]) : 0), 0); return { q, L, par: parOf(par, L), ponds }; }
function at(h: Hole, s: number, side = 0): P2 { let left = Math.max(0, Math.min(h.L, s)); for (let i = 1; i < h.q.length; i++) { const a = h.q[i - 1], b = h.q[i], d = dist(a, b); if (left <= d || i === h.q.length - 1) { const k = d ? left / d : 0, ux = (b[0] - a[0]) / (d || 1), uz = (b[1] - a[1]) / (d || 1); return [a[0] + (b[0] - a[0]) * k - uz * side, a[1] + (b[1] - a[1]) * k + ux * side]; } left -= d; } return h.q[0]; }
/** Where one stands who hits a ball: a right-handed player has the target on the left. */
export function stance(ball: P2, to: P2, off = OFF): P2 { const d = dist(ball, to) || 1; return [ball[0] + ((to[1] - ball[1]) / d) * off, ball[1] - ((to[0] - ball[0]) / d) * off]; }

/** How many seconds behind the others a group is, all the way round, so that no two of them hit at once. */
export const late = (group: number) => h21(group % 9973, 78) * 100;
/** Where one of a group waits beside a tee, and the bag beside them: the same at the end of one hole as at the start of the next. */
function waits(h: Hole, p: number): P2 { const tee = h.q[0], aim = at(h, Math.min(h.L, 60)), face = Math.atan2(aim[0] - tee[0], tee[1] - aim[1]), c = Math.cos(face), s = Math.sin(face), u = 3.4 + (p % 2) * 1.5, w = 0.6 + p * 1.3; return dry([tee[0] + c * u - s * w, tee[1] + s * u + c * w], h.ponds); }
const beside = (a: P2): P2 => [a[0] + 1.1, a[1] + 0.7];
/** Is this a course to walk? One with short holes and no cart path on the map. */
export const walked = (holes: Hole[], paths: P2[][]) => !paths.length && holes.length > 0 && holes.reduce((s, h) => s + h.L, 0) / holes.length < 200;
/** Does this group take carts on a course that has them? All but one in seven do. */
export const rides = (group: number) => h21(group % 9973, 81) >= 0.14;
/** How a group plays a hole. The same group and hole always make the same round; `next` is the hole it goes to afterwards. `paths` are the cart paths. With carts there is time to spare, so that it takes longer over each shot by `ease` seconds. */
export function plan(h: Hole, group: number, no: number, next: Hole | null, ride = false, paths: P2[][] = [], ease = -1, ways = new Map<string, P2[]>()): Plan {
  if (ride && ease < 0) { const q = plan(h, group, no, next, ride, paths, 0, ways), spare = TURN - 30 - (q.there ?? q.done + 60), n = q.shots.filter((s) => !s.putt).length; return spare > n ? plan(h, group, no, next, ride, paths, Math.min(16, spare / n), ways) : q; }
  ease = Math.max(0, ease);
  const id = (group % 9973) * 37 + no * 131 + 7, r = (p: number, k: number) => h21(id + p * 17, k + 1), n = 2 + Math.floor(h21((group % 9973) + 3, 5) * 2.99), cup = h.q[h.q.length - 1], full = h.L < 135 ? 1 : Math.max(1, Math.min(3, h.par - 2)), tee = h.q[0], aim = at(h, Math.min(h.L, 60));
  const B: P2[][] = Array.from({ length: n }, (_, p) => { const l: P2[] = [[tee[0] + (r(p, 1) - 0.5) * 1.6, tee[1] + (r(p, 2) - 0.5) * 1.6]]; for (let s = 1; s < full; s++) l.push(dry(at(h, ((h.L * s) / full) * (0.93 + r(p, s * 5) * 0.12), (((p + s) % n) - (n - 1) / 2) * 6.5 + (r(p, s * 5 + 1) - 0.5) * 4), h.ponds)); const a = r(p, 30) * 6.283, d = 1.3 + r(p, 31) ** 1.5 * 8.5; l.push([cup[0] + Math.cos(a) * d, cup[1] + Math.sin(a) * d]); return l; });
  const shots: Shot[] = [], posts: Post[][] = B.map(() => []), goal = next?.q[0], out: P2 = goal && dist(goal, cup) < 400 ? goal : at(h, h.L - 60, 30), od = dist(out, cup) || 1, edge = (p: number): P2 => dry([cup[0] + ((out[0] - cup[0]) / od) * 11 + (p - 1.5) * 1.4 * (-(out[1] - cup[1]) / od), cup[1] + ((out[1] - cup[1]) / od) * 11 + (p - 1.5) * 1.4 * ((out[0] - cup[0]) / od)], h.ponds), /* how far it is on foot */ /* worked out once, also for the second time round */ round = (a: P2, b: P2): P2[] => { const k = `${a}>${b}`; let w = ways.get(k); if (!w) ways.set(k, (w = skirt([a, b], h.ponds))); return w; }, walk = (a: P2, b: P2) => long(round(a, b));
  const order = (s: number) => B.map((_, p) => p).sort((a, b) => (s ? dist(B[b][s], cup) - dist(B[a][s], cup) : a - b)), far = B[0].slice(1).reduce((s, _, k) => s + Math.max(...B.map((l) => walk(l[k], l[k + 1]))), 0);
  /* they step out where the way is long, so that the group behind does not catch them */ const still = 30 + full * (n * (READY + AFTER) + 7) + n * 26, v = Math.max(WALK, Math.min(2.3, far / Math.max(60, TURN - 45 - still)));
  let t = 4; const wait = (p: number) => waits(h, p);
  const carts: Buggy[] = ride ? [[0, 1], [2, 3]].map((w) => w.filter((p) => p < n)).filter((w) => w.length).map((who, c) => ({ who, stays: [{ a: 0, b: Infinity, ...teeStop(tee, aim, c, paths, h.ponds) }], legs: [] })) : [], here: number[] = [];
  /* the riders of a cart get in where they last stood, and out near `spot` */
  const drive = (c: number, goal: Stop, mids: P2[], spot: (p: number) => P2, fit = 0) => {
    const k = carts[c], s = k.stays[k.stays.length - 1], last = k.who.map((p) => posts[p].at(-1)!), a = Math.max(...last.map((o, i) => o.b + dist([o.x, o.z], door(s, i ? 1 : -1)) / STEP)) + SIT, name = `${s.at}/${goal.at}`, q = ways.get(name) ?? route(s, goal, mids, paths, !!fit, h.ponds), /* it stands as it came, but for a tee, where the next hole begins with it */ to: Stop = fit || q.length < 4 ? goal : { at: goal.at, head: bearing(q[q.length - 4], goal.at) }, L = run(q), v = L < 15 ? /* a short hop, often with a turn in it */ 2 : Math.max(TOP, Math.min(7.5, L / Math.max(1, (fit || Infinity) - a - 15))), b = a + takes(L, v);
    ways.set(name, q); k.who.forEach((p, i) => { last[i].ride = [c, k.legs.length, i ? 1 : -1]; here[p] = b + SIT + dist(door(to, i ? 1 : -1), spot(p)) / STEP; }); s.b = a; k.legs.push({ a, b, q, L, v }); k.stays.push({ a: b, b: Infinity, ...to });
  };
  /* a cart stops beside the balls of its two, and not on anybody's */
  const near = (c: number, s: number): Stop => { const l = carts[c].who.map((p) => B[p][s]), m: P2 = [l.reduce((a, q) => a + q[0], 0) / l.length, l.reduce((a, q) => a + q[1], 0) / l.length], on = (h.L * s) / full, head = bearing(at(h, on - 6), at(h, on + 6)), side = c ? 1 : -1, taken = [...B.flatMap((b) => [b[s], stance(b[s], b[s + 1])]), ...carts.flatMap((k, i) => (i < c ? [k.stays[s].at] : []))]; for (const back of [4, 7, 10]) for (const x of [6, 8, 10.5, -7]) { const at = off({ at: m, head }, -back, side * x); if (taken.every((q) => dist(q, at) > 3.4) && dry(at, h.ponds) === at) return { at, head }; } return { at: dry(off({ at: m, head }, -14, side * 6), h.ponds), head }; };
  /** the bends of the hole between two places on it */ const bends = (a: number, b: number): P2[] => { let s = 0; return h.q.filter((p, i) => { if (i) s += dist(p, h.q[i - 1]); return s > (h.L * a) / full + 15 && s < (h.L * b) / full - 25; }); };
  for (let s = 0; s < full; s++) {
    const l = order(s);
    for (const p of l) { const hit = t + READY + ease * (0.5 + 0.5 * r(p, 70 + s)), d = dist(B[p][s], B[p][s + 1]), fly = 1.9 + d / 48, near = dist(B[p][s + 1], cup), good = s === full - 1 ? near < 2.4 : r(p, 40 + s) < 0.1; shots.push({ p, t: hit, fly, putt: false, from: B[p][s], to: B[p][s + 1], in: false, good }); t = hit + Math.max(AFTER, good ? fly + 3 : 0); }
    if (!s) l.forEach((p) => { const w = wait(p), q = shots.find((o) => o.p === p)!, [x, z] = stance(q.from, q.to), bag: P2 = beside(w); posts[p].push({ a: 0, b: q.t - 6.6, x: w[0], z: w[1], look: tee, bag }, { a: q.t - 3.2, b: q.t + 2.4, x, z, look: q.from, bag }, { a: q.t + 6, b: Math.max(q.t + 6.2, t), x: w[0], z: w[1], look: aim }); });
    else for (const p of l) { const q = shots.filter((o) => o.p === p).at(-1)!, [x, z] = stance(q.from, q.to), last = posts[p].at(-1)!; posts[p].push({ a: ride ? here[p] : Math.min(q.t - 2, last.b + walk([last.x, last.z], [x, z]) / v), b: t, x, z, look: q.from }); posts[p].at(-1)!.bag = undefined; }
    if (ride) { const end = s === full - 1; carts.forEach((_, c) => drive(c, end ? greenStop(cup, out, c, paths, h.ponds) : near(c, s + 1), bends(s, s + 1), (p) => (end ? edge(p) : stance(B[p][s + 1], B[p][s + 2])))); t = Math.max(...here) + 1; continue; }
    t += Math.max(...B.map((b, p) => { const o = posts[p].at(-1)!; return walk([o.x, o.z], s === full - 1 ? edge(p) : b[s + 1]); })) / v + (s === full - 1 ? 12 : 1);
  }
  /* they wait beside the green, where the bags are, and come up to their balls in turn, the farthest first */
  const come = B.map((_, p) => { const e = edge(p), o = posts[p].at(-1)!; o.bag = undefined; return ride ? here[p] : o.b + walk([o.x, o.z], e) / v; }), free: number[] = []; const rest = (p: number, a: number, b: number, look: P2) => { const e = edge(p); posts[p].push({ a, b, x: e[0], z: e[1], look, bag: beside(e) }); };
  for (const p of order(full)) {
    const from = B[p][full], d = dist(from, cup), one = r(p, 50) < 1.15 - d * 0.11, miss: P2 = [cup[0] + (r(p, 51) - 0.5) * 1.1 + 0.25, cup[1] + (r(p, 52) - 0.5) * 1.1], to = one ? cup : miss, e = edge(p), [x, z] = stance(from, to), go = Math.max(come[p] + 1.5, t - 1), bag = beside(e), hit = go + dist(e, [x, z]) / 1.3 + READY - 1.4, fly = 1.1 + d * 0.22, good = one && d > 3;
    rest(p, come[p], go, cup); posts[p].push({ a: go + dist(e, [x, z]) / 1.3, b: hit + (good ? fly + 3.1 : one ? 2 : fly * 0.7), x, z, look: from, bag }); shots.push({ p, t: hit, fly, putt: true, from, to, in: one, good }); t = hit + fly + (good ? 3.5 : 1);
    if (!one) { const [u, w] = stance(miss, cup), g = posts[p].at(-1)!, a = g.b + dist([g.x, g.z], [u, w]) / 1.2 + 0.2, tap = Math.max(a + 3, hit + fly + 1); posts[p].push({ a, b: tap + 1.6, x: u, z: w, look: miss, bag }); shots.push({ p, t: tap, fly: 0.7, putt: true, from: miss, to: cup, in: true, good: false }); t = tap + 2; }
    const g = posts[p].at(-1)!; free[p] = g.b + dist([g.x, g.z], e) / 1.3;
  }
  const done = Math.max(t, ...free) + 1; free.forEach((a, p) => rest(p, a, done + p * 0.4, cup)); let there: number | null = null;
  if (next && goal) {
    const to = B.map((_, p) => waits(next, p)), way = Math.max(...posts.map((l, p) => walk([l.at(-1)!.x, l.at(-1)!.z], to[p]))), then = (p: number, a: number) => posts[p].push({ a, b: Infinity, x: to[p][0], z: to[p][1], look: goal, bag: beside(to[p]) });
    if (ride && way < 2600) { carts.forEach((_, c) => drive(c, teeStop(goal, at(next, Math.min(next.L, 60)), c, paths, h.ponds), [], (p) => to[p], TURN)); here.forEach((a, p) => then(p, a)); there = Math.max(...here); }
    else if (!ride && way < 2.4 * (TURN - done - 5)) { posts.forEach((l, p) => { const o = l.at(-1)!, d = walk([o.x, o.z], to[p]); o.take = true; then(p, o.b + d / Math.max(WALK, d / (TURN - o.b - 3))); }); there = Math.max(...posts.map((l) => l.at(-1)!.a)); }
  }
  for (const l of posts) l.forEach((p, i) => { const q = l[i + 1]; if (!q || p.ride) return; const w = round([p.x, p.z], [q.x, q.z]); if (w.length > 2) p.via = w; });
  /* they talk on the way and while they wait, and hush for whoever is over a ball */
  const talk: Word[] = []; for (let s = 3 + r(0, 80) * 8, k = 0; s < (there ?? done) - 2; s += 3.5 + r(1, 81 + k) * 15, k++) if (shots.every((q) => s < q.t - 6 || s > q.t + 1.2)) talk.push({ t: s, p: Math.floor(r(2, 81 + k) * n * 0.999), laugh: r(3, 81 + k) < 0.13 });
  return { n, shots, posts, done, carts, talk, there };
}
/** Someone at `t` seconds into a hole: where they are, whether they stand, and which way they face. */
export interface Place { x: number; z: number; head: number; /** metres gone on foot since the last stay, or null while standing */ gone: number | null; /** how long that way is */ far: number; bag: P2 | null; post: number; /** in a cart */ sits?: boolean }
const bearing = (a: P2, b: P2) => Math.atan2(b[0] - a[0], a[1] - b[1]);
export function where(l: Post[], t: number, carts: Buggy[] = []): Place {
  let k = 0; while (k + 1 < l.length && t >= l[k + 1].a) k++; const p = l[k], here: P2 = [p.x, p.z]; if (t <= p.b || k + 1 === l.length) return { x: p.x, z: p.z, head: bearing(here, p.look), gone: null, far: 0, bag: p.bag ?? [p.x + 1.1, p.z + 0.7], post: k };
  const q = l[k + 1]; if (p.ride) {
    const [c, i, side] = p.ride, k0 = carts[c], g = k0.legs[i], on = t < (g.a + g.b) / 2, s = on ? k0.stays[i] : k0.stays[i + 1], d = door(s, side), mid = { far: 0, bag: null, post: k };
    if (t > g.a - SIT && t < g.b + SIT) { const w = cartAt(k0, t), u = Math.min(1, on ? t - g.a + SIT : g.b + SIT - t), e = seat(w, side); return { x: d[0] + (e[0] - d[0]) * u, z: d[1] + (e[1] - d[1]) * u, head: w.head, gone: null, sits: true, ...mid }; }
    const [from, to, a, b]: [P2, P2, number, number] = on ? [here, d, p.b, p.b + dist(here, d) / STEP] : [d, [q.x, q.z], g.b + SIT, q.a], L = dist(from, to), u = Math.min(1, (t - a) / Math.max(0.1, b - a)); if (u >= 1 || L < 0.05) return { x: to[0], z: to[1], head: on ? s.head : bearing(to, q.look), gone: null, ...mid };
    return { x: from[0] + (to[0] - from[0]) * u, z: from[1] + (to[1] - from[1]) * u, head: bearing(from, to), gone: L * u, ...mid, far: L };
  }
  const far = p.via ? long(p.via) : Math.hypot(q.x - p.x, q.z - p.z), u = Math.min(1, (t - p.b) / Math.max(0.1, q.a - p.b)), left = p.bag && q.bag && !p.take ? p.bag : null; if (far < 0.05) return { x: q.x, z: q.z, head: bearing([q.x, q.z], q.look), gone: null, far: 0, bag: left, post: k }; if (p.via) { const o = along(p.via, far * u), f = along(p.via, Math.min(far, far * u + 0.8)), e = along(p.via, Math.max(0, far * u - 0.8)); return { x: o[0], z: o[1], head: bearing(e, f), gone: far * u, far, bag: left, post: k }; } return { x: p.x + (q.x - p.x) * u, z: p.z + (q.z - p.z) * u, head: bearing(here, [q.x, q.z]), gone: far * u, far, bag: left, post: k };
}
/** Where a ball is `s` seconds after it was hit: how far on its way, 0 to 1, and its height as a share of the way's length. A ball that flies lands before the end and rolls on. */
export function flight(s: number, q: Shot): [number, number] { const u = Math.min(1, Math.max(0, s / q.fly)); if (q.putt) return [1 - (1 - u) ** 1.8, 0]; const land = 0.8; return u < land ? [(u / land) * 0.94, 0.19 * 4 * (u / land) * (1 - u / land)] : [0.94 + 0.06 * (1 - (1 - (u - land) / (1 - land)) ** 2), 0]; }

const key = (l: number[][], t: number) => { if (t <= l[0][0]) return l[0][1]; for (let i = 1; i < l.length; i++) if (t < l[i][0]) { const [a, p] = l[i - 1], [b, q] = l[i], k = (t - a) / (b - a); return p + (q - p) * k * k * (3 - 2 * k); } return l[l.length - 1][1]; };
const ARM = [[-1.25, 0], [-0.34, -2.05], [-0.26, -2.05], [0, 0], [0.2, 1.5], [0.5, 2.35], [1.9, 2.35], [2.6, 0.2]], CLUB = [[-1.25, 0], [-0.9, -0.35], [-0.34, -1.5], [-0.14, -1.2], [0, 0], [0.22, 0.5], [0.55, 1.6], [1.9, 1.6], [2.6, 0]], PUTT = [[-1.1, 0], [-0.45, -0.26], [0, 0], [0.4, 0.34], [1.4, 0.34], [2, 0]];
/** Angles of the arms in the plane of the swing, 0 at the ball and above 0 towards the target, and of the club against the arms, `t` seconds after the ball is hit. */
export const swing = (t: number, putt: boolean): [number, number] => (putt ? [key(PUTT, t), 0] : [key(ARM, t), key(CLUB, t)]);

/** metres per pixel beyond which a golfer, and a cart, is too small to draw */ const SMALL = 0.3, CART = 0.55; const Y = new THREE.Vector3(), X = new THREE.Vector3(), Z = new THREE.Vector3(), A = new THREE.Vector3(), H = new THREE.Vector3(), C = new THREE.Vector3(), D = new THREE.Vector3(), E1 = new THREE.Vector3(), S1 = new THREE.Vector3();
const BAGS = ['#2b3a55', '#5a2a2a', '#2f4636', '#3a3b3e', '#7a6a4a'].map((c) => new THREE.Color(c)), PAINTS = ['#e4e0d2', '#e4e0d2', '#c9bfa2', '#39503c', '#34465e'].map((c) => new THREE.Color(c)), FLAG = new THREE.Color('#b8322c'), WHITE = new THREE.Color('#e8e8e2');
interface Course { id: string; box: [number, number, number, number]; status?: string }
interface Played { holes: Hole[]; /** by hole, the number of the round it belongs to and its place in it */ part: [number, number][]; /** how many holes each round has */ size: number[]; paths: P2[][]; walk: boolean; box: [number, number, number, number][] }
export type Heard = 'drive' | 'putt' | 'cup' | 'cheer' | 'talk' | 'laugh';
export class Golfers extends Figures {
  movers = new Seen('people'); private files = new Map<string, Played | null>(); /** null for a group that is not out */ private plans = new Map<string, Plan | null>(); private last = 0; private room = 0; /** the carts in view */ rolling: { id: number; x: number; z: number; v: number }[] = [];
  constructor(en: Engine, private on: () => boolean, clock: () => number, private now: () => Now, private courses: () => readonly Course[], private get: (id: string) => Promise<CourseFile>, /** told of what is to be heard, and where */ private heard: (what: Heard, x: number, z: number) => void = () => {}) { super(en, clock); this.group.visible = false; en.scene.add(this.group); }
  /** The share of the groups that are out: none from December to February, and from March on also on a cool day. */
  static out(n: Now) { const soft = (a: number, b: number) => Math.min(1, Math.max(0, Math.min((n.hour - a) / 1.5, (b - n.hour) / 1.5))); return n.snow > 0.05 || n.month === 12 || n.month < 3 ? 0 : (n.light && n.temp > 3 && n.rain <= 0.08 ? Math.max(0.5, outside(n)) : outside(n)) * soft(6, 21) * (n.day === 0 || n.day === 6 ? 0.95 : 0.7); }
  private file(c: Course): Played | null {
    const f = this.files.get(c.id); if (f !== undefined) return f; this.files.set(c.id, null);
    void this.get(c.id).then((d) => { const rows = d.holes.filter((h) => h[5].length >= 4), names = [...new Set(rows.map((h) => h[1] ?? ''))], seen = names.map(() => 0), sorted = rows.map((h, i) => [h, i] as const).filter(([h]) => h[0] !== null).sort(([a], [b]) => names.indexOf(a[1] ?? '') - names.indexOf(b[1] ?? '') || a[0]! - b[0]!); const ponds = (d.ponds ?? []).map(unpack), holes = sorted.map(([h]) => hole(h[5], h[2], ponds)), paths = (d.carts ?? []).filter((s) => s.length >= 4).map(unpack);
      this.files.set(c.id, { holes, part: sorted.map(([h]) => { const k = names.indexOf(h[1] ?? ''); return [k, seen[k]++]; }), size: seen, paths, walk: walked(holes, paths), box: holes.map(({ q }) => [Math.min(...q.map((p) => p[0])), Math.min(...q.map((p) => p[1])), Math.max(...q.map((p) => p[0])), Math.max(...q.map((p) => p[1]))]) }); }).catch(() => {}); return null;
  }
  update() {
    const en = this.en, p = en.rig.pose, show = this.on() && !!en.city.heightData && en.mpp < CART * en.city.more; this.count = 0; this.rolling.length = 0; this.room = 1; this.movers.clear(); this.group.visible = show; const t = this.clock() / 1000, was = this.last; this.last = t; if (!show) { for (const b of this.batch.values()) b.flush(); return; }
    const n = this.now(), share = Golfers.out(n), R = (this.reach = Math.min(700, p.dist * 1.2 + 80)), slot = Math.floor(t / TURN), /* changes before dawn */ day = Math.floor((t - 36000) / 86400) % 89; this.warm = n.temp > 15; if (this.plans.size > 160) for (const k of this.plans.keys()) if (+k.slice(k.lastIndexOf('/') + 1) < slot - 1) this.plans.delete(k); if (this.plans.size > 2000) this.plans.clear();
    for (const c of this.courses()) {
      if (c.status || p.x < c.box[0] - R - 300 || p.x > c.box[2] + R + 300 || p.z < c.box[1] - R - 300 || p.z > c.box[3] + R + 300) continue; const f = this.file(c); if (!f) continue; const own = [...c.id].reduce((s, q) => (s * 31 + q.charCodeAt(0)) % 9973, 7);
      f.holes.forEach((h, i) => {
        const b = f.box[i]; if (p.x < b[0] - R - 60 || p.x > b[2] + R + 60 || p.z < b[1] - R - 60 || p.z > b[3] + R + 60) return; this.pin(h.q[h.q.length - 1], h.q[0]);
        const [part, k] = f.part[i], of = f.size[part], next = of > 1 ? f.holes[k + 1 < of ? i + 1 : i - k] : null;
        /* the one that has just come, and before that the one that is about to leave */ for (const come of [slot, slot - 1]) { /* as many groups as holes: from the last one they go on to the first, so that none has to vanish */ const crew = own + part * 101 + (((come - k) % of) + of) % of * 7 + day * 13, start = come * TURN + late(crew); if (!share || t < start || t >= start + TURN) continue; const name = `${c.id}/${i}/${crew}/${come}`; let q = this.plans.get(name); if (q === undefined) { /* one in each picture */ if (this.room-- <= 0) continue; this.plans.set(name, (q = h21(crew % 9973, 77) >= share ? null : plan(h, crew, i, next, !f.walk && rides(crew), f.paths))); } if (q) this.play(q, t - start, was - start, crew * 5 + 400009, h); }
      });
    }
    for (const b of this.batch.values()) b.flush();
  }
  /** on the grass that golf.ts lays, which is a little above the ground */ protected stand(x: number, z: number, head: number, size: number, up = 0) { super.stand(x, z, head, size, up + 0.04); }
  private far(x: number, z: number) { const p = this.en.rig.pose; return Math.abs(x - p.x) > this.reach || Math.abs(z - p.z) > this.reach; }
  private pin([x, z]: P2, [a, b]: P2) { if (this.far(x, z)) return; const wind = (this.clock() / 1000) * 1.3; this.stand(x, z, Math.atan2(a - x, z - b) + 1.9 + Math.sin(wind) * 0.18 + Math.sin(wind * 2.3) * 0.08, 1); this.put('pin', this.base, WHITE); this.put('flag', this.base, FLAG); }
  private play(q: Plan, t: number, was: number, id: number, h: Hole) {
    q.carts.forEach((c, i) => this.cart(c, t, id + i * 100003)); const glad = q.shots.find((s) => s.good && t > s.t + s.fly && t < s.t + s.fly + 3), cup = h.q[h.q.length - 1];
    for (const s of q.shots) for (const [what, at, x, z] of [[s.putt ? 'putt' : 'drive', /* the club is heard a moment into the recording */ s.t - (s.putt ? 0.2 : 0.3), ...s.from], ...(s.in ? [['cup', s.t + s.fly, ...s.to]] : []), ...(s.good ? [['cheer', s.t + s.fly + 0.1, ...(s.putt ? s.to : s.from)]] : [])] as [Heard, number, number, number][]) if (was < at && t >= at && t - was < 1) this.heard(what, x, z);
    for (const s of q.talk) if (was < s.t && t >= s.t && t - was < 1) { const w = where(q.posts[s.p], t, q.carts); this.heard(s.laugh ? 'laugh' : 'talk', w.x, w.z); }
    if (this.en.mpp >= SMALL * this.en.city.more) return;
    for (let p = 0; p < q.n; p++) {
      const me = id + p * 100003, { x, z, head, gone, far, bag, sits } = where(q.posts[p], t, q.carts), trolley = !q.carts.length && h21(me, 63) < 0.5;
      const mine = q.shots.filter((s) => s.p === p), s = mine.find((o) => t > o.t - 3.4 && t < o.t + (o.putt ? 2 : 2.6) && gone === null), ball = [...mine].reverse().find((o) => t >= o.t), lie = ball ?? mine[0];
      if (!this.far(x, z)) {
        if (sits) this.sitter(x, z, head, me, false, 0.84, q.carts.some((c) => c.who[0] === p) ? 0.55 : 0); else if (s) this.striker(x, z, bearing([x, z], s.from), me, s, t - s.t); else if (gone !== null) this.person(x, z, head, me, false, { step: 0.42, gone, stride: far / Math.max(1, Math.round(far / 1.5)), wave: trolley && !bag ? 0 : 0.6, arms: trolley && !bag ? 0.62 : 0 });
        else { const up = glad && (glad.p === p || h21(me, 60) < 0.6), beat = up ? Math.sin((t - glad!.t) * (glad!.p === p ? 7 : 21) + p) : 0; const d = ball && t < ball.t + ball.fly + 1 ? bearing([x, z], ball.to) : head; this.person(x, z, glad ? bearing([x, z], glad.p === p || glad.putt ? cup : [q.posts[glad.p][1].x, q.posts[glad.p][1].z]) : d, me, false, { arms: up ? (glad!.p === p ? 2.7 + beat * 0.2 : 1.25 + beat * 0.1) : 0.12 }); }
        this.movers.add(me, x, Math.max(0, this.en.city.height(x, z)) + 0.9, z, 1.8, 'Golfer');
        const bc = BAGS[Math.floor(h21(me, 61) * BAGS.length)]; if (q.carts.length) { /* it is on the cart */ } else if (trolley) { const [a, b] = bag ?? [x + Math.sin(head) * 0.78, z - Math.cos(head) * 0.78]; this.stand(a, b, bag ? h21(me, 62) * 6 : head, 1); this.put('trolley', this.base, PAINT.as); this.J.makeRotationX(0.5).setPosition(0, 0.2, -0.12); this.put('bag', this.M.multiplyMatrices(this.base, this.J), bc); } else if (bag) { this.stand(bag[0], bag[1], h21(me, 62) * 6, 1); this.J.makeRotationX(0.28).setPosition(0, 0.02, 0); this.put('bag', this.M.multiplyMatrices(this.base, this.J), bc); } else { this.stand(x, z, head, 1); this.J.makeRotationZ(0.95).setPosition(0.34, 0.86, 0.2); this.put('bag', this.M.multiplyMatrices(this.base, this.J), bc); }
      }
      if (!ball && t < lie.t - READY) continue; if (ball?.in && t > ball.t + ball.fly) continue; const o = ball ?? lie, [u, up] = ball ? flight(t - ball.t, ball) : [0, 0], bx = o.from[0] + (o.to[0] - o.from[0]) * u, bz = o.from[1] + (o.to[1] - o.from[1]) * u; if (this.far(bx, bz)) continue; const eye = this.en.rig.cam.position, y = up * Math.hypot(o.to[0] - o.from[0], o.to[1] - o.from[1]) , away = Math.hypot(bx - eye.x, y - eye.y + this.en.city.height(bx, bz), bz - eye.z), r = Math.max(0.0215, Math.min(up > 0 ? 0.3 : 0.06, away * (this.en.mpp / this.en.rig.pose.dist) * 1.3)); this.stand(bx, bz, 0, r, y + r - 0.02); this.put('ball', this.base, WHITE);
    }
  }
  /** A cart on the slope it stands on, with the bags of its riders at the back. */
  private cart(c: Buggy, t: number, id: number) {
    const w = cartAt(c, t), [x, z] = w.at; if (this.far(x, z)) return; const H = (a: number, r: number) => { const [u, v] = off(w, a, r); return Math.max(0, this.en.city.height(u, v)); }, f = H(0.85, 0), b = H(-0.85, 0), l = H(0, -0.5), r = H(0, 0.5), sx = Math.sin(w.head), cz = Math.cos(w.head);
    Z.set(-sx * 1.7, b - f, cz * 1.7).normalize(); X.set(cz, r - l, sx).addScaledVector(Z, -(cz * Z.x + (r - l) * Z.y + sx * Z.z)).normalize(); Y.crossVectors(Z, X); this.base.makeBasis(X, Y, Z).setPosition(x, (f + b) / 2 + 0.07, z); this.put('cart', this.base, PAINTS[Math.floor(h21(id % 9973, 64) * PAINTS.length)]);
    c.who.forEach((p, i) => { this.J.makeRotationX(0.2).setPosition(i ? 0.26 : -0.26, 0.5, 0.92); this.put('bag', this.M.multiplyMatrices(this.base, this.J), BAGS[Math.floor(h21(id + p * 7, 61) * BAGS.length)]); });
    this.rolling.push({ id, x, z, v: w.v }); this.movers.add(id + 50021, x, Math.max(0, this.en.city.height(x, z)) + 0.9, z, 2.4, 'Golf cart', sx, -cz);
  }
  /** A part that hangs `len` metres down, laid from one point of the figure to another. */
  private span(k: Part, a: THREE.Vector3, b: THREE.Vector3, len: number, c: THREE.Color) { Y.subVectors(a, b); const l = Y.length() || 1; Y.divideScalar(l); X.set(1, 0, 0).addScaledVector(Y, -Y.x); if (X.lengthSq() < 0.01) X.set(0, 0, 1).addScaledVector(Y, -Y.z); X.normalize(); Z.crossVectors(X, Y); this.J.makeBasis(X, S1.copy(Y).multiplyScalar(l / len), Z).setPosition(a); this.put(k, this.M.multiplyMatrices(this.base, this.J), c); }
  /** Someone with a club at the ball, `t` seconds after hitting it. */
  private striker(x: number, z: number, head: number, id: number, s: Shot, t: number) {
    if (this.count++ > 250) return; const of = (l: THREE.Color[], j: number) => l[Math.floor(h21(id, j) * l.length)], top = of(this.warm ? PAINT.shirts : PAINT.coats, 3), skin = of(PAINT.skin, 4), legs = of(PAINT.legs, 5), hair = of(PAINT.hair, 7), size = 0.92 + h21(id, 6) * 0.13, near = this.near(x, z), [arm, cock] = swing(t, s.putt), ready = Math.min(1, Math.max(0, (t + 3.4) / 1.2)) * (1 - Math.min(1, Math.max(0, (t - (s.putt ? 1.4 : 1.9)) / 0.6)));
    this.stand(x, z, head, size); const own = this.O.copy(this.base), rise = s.putt ? 0 : Math.min(1, Math.max(0, arm / 2.35)), lean = -(s.putt ? 0.55 : 0.42) * ready * (1 - rise * 0.8), turn = arm * (s.putt ? 0.15 : 0.55), hip = HIP - 0.03 * ready, wide = 0.1 + 0.07 * ready;
    for (const e of [-1, 1]) if (near) this.leg(e * wide, hip, 0, [...bend(0.02, hip - ANKLE), 0], legs); else this.joint('leg', e * wide, 0.84, 0, legs);
    const lie = (y: number, a: number) => { this.J.makeRotationFromEuler(this.E.set(a, y, 0)); const e = this.J.elements; e[12] = -e[4] * HIP; e[13] = hip - e[5] * HIP; e[14] = -e[6] * HIP; this.base.multiplyMatrices(own, this.J); };
    if (near) { lie(turn * 0.4, 0); this.put('seat', this.base, legs); } lie(turn, lean); if (near) this.trunk(top, skin, hair); else { this.put('body', this.base, top); this.put('head', this.base, skin); this.put('hair', this.base, hair); } this.base.copy(own);
    /* arms and club turn about the middle of the chest, in the plane through it and the ball */ C.set(0, hip + 0.5 * Math.cos(lean), 0.5 * Math.sin(lean) - 0.02); D.set(0, 0.02, -OFF / size).sub(C).normalize(); const reach = 0.57; H.copy(C).addScaledVector(D, Math.cos(arm) * reach); H.x -= Math.sin(arm) * reach; const c = arm + cock; A.copy(D).multiplyScalar(Math.cos(c)); A.x -= Math.sin(c);
    H.lerp(S1.set(0.12, 0.86, -0.18), 1 - Math.max(ready, t > -1.3 && t < 1.9 ? 1 : 0)); const sleeve = this.warm ? skin : top; for (const e of [-1, 1]) { const a = E1.set(e * 0.2 * Math.cos(turn), C.y, C.z - e * 0.2 * Math.sin(turn)).clone(); if (near) { const m = a.clone().lerp(H, 0.5); m.y -= 0.02; this.span('sleeve', a, m, 0.28, top); this.span('fore', m, H, 0.25, sleeve); } else this.span('arm', a, H, 0.56, sleeve); }
    const club = Math.max(0.6, C.distanceTo(S1.set(0, 0.02, -OFF / size)) - reach); if (near) this.span('hand', S1.copy(H).addScaledVector(A, -0.29).clone(), S1.copy(H).addScaledVector(A, 0.1).clone(), 0.41, skin); this.span('club', H.clone(), S1.copy(H).addScaledVector(A, club).clone(), 0.9, PAINT.as);
  }
}
