/**
 * Where a moving thing is between position reports. Pure maths: no scene, no clocks, metres and seconds.
 * x is east, z is south, headings are radians clockwise from north, turn rates radians a second (right is positive).
 */
export interface Fix { x: number; z: number; v: number; h: number; /** turn rate */ w: number; /** seconds the turn is trusted before it fades */ hold: number }
export interface Pose { x: number; z: number; h: number; v: number; w: number }
/** What is on screen: position, nose, and how fast both are changing. */
export interface Flight { x: number; z: number; h: number; ux: number; uz: number; uh: number; /** the turn itself, eased, without corrections: what the wings bank to */ w: number; live: boolean }

const G = 9.81, RAD = Math.PI / 180;
/** Nobody carrying passengers turns harder than this: 35 degrees of bank, and never over 6 degrees a second. */
const BANK = Math.tan(35 * RAD), RATE = 6 * RAD;
/** Below this speed (m/s) a track is taxiing or hovering, and its heading wanders too freely to extend. */
const SLOW = 25;
/** Rates under this (rad/s) are noise in a straight flight's reported track. */
const DEAD = 0.05 * RAD;
/** A turn past its trusted time dies away over about this many seconds. */
const FADE = 3;
/** With no new report an aircraft flies on this long (s), then coasts to a halt by the end: together worth 25 s of flight. */
const COAST = 20, STOP = 30;
/** How briskly an error is worked off (1/s), for position and for the nose. */
const PULL = 1.1, SWING = 1.3;
/** Share of a correction the nose turns into. */
const LEAN = 0.5;
/** While an error is worked off, speed over the ground stays between these fractions of the real speed. */
const MIN = 0.35, MAX = 2.5;
/** Farther out than this (m) there is no pretending it flew there. */
const LOST = 6000;

export const wrap = (a: number) => { a %= 2 * Math.PI; return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a; };
const sinc = (a: number) => (Math.abs(a) < 1e-4 ? 1 - (a * a) / 6 : Math.sin(a) / a);

/** Turn rate to extend a fix with: the feed's own when it has one, else what the last two headings imply; never more than an airliner's bank allows. */
export function turnRate(v: number, h: number, feed?: number, before?: { h: number; dt: number }): number {
  if (!(v >= SLOW)) return 0; let w = 0;
  if (feed !== undefined && Number.isFinite(feed)) w = feed; else if (before && before.dt >= 1.5 && before.dt <= 20) { const d = wrap(h - before.h); if (Math.abs(d) < 2.4) w = d / before.dt; }
  const most = Math.min(RATE, (G * BANK) / v); return Math.abs(w) < DEAD ? 0 : Math.max(-most, Math.min(most, w));
}
/** How long to believe a turn: about one report's wait, a little more for the post. */
export const holdFor = (gap: number) => Math.max(4, Math.min(12, gap * 1.1));

/** The fix flown on for `age` seconds: along its arc while the turn is trusted, then straightening out, then coasting to a stop. */
export function predict(f: Fix, age: number, o: Pose): Pose {
  const a = Math.min(age, f.hold), half = (f.w * a) / 2, L = f.v * a * sinc(half); o.x = f.x + Math.sin(f.h + half) * L; o.z = f.z - Math.cos(f.h + half) * L; o.h = f.h + 2 * half; o.v = f.v; o.w = f.w;
  // the tail has no closed form; one-second chords on a grid fixed to the report keep the answer the same at any frame rate
  for (let at = f.hold, end = Math.min(age, STOP); at < end; at += 1) {
    const dt = Math.min(1, end - at), u = at - f.hold, hd = (s: number) => f.h + f.w * (f.hold + FADE * (1 - Math.exp(-s / FADE))), h0 = hd(u), h1 = hd(u + dt), l = f.v * (run(at + dt) - run(at)), m = (h0 + h1) / 2;
    o.x += Math.sin(m) * l; o.z -= Math.cos(m) * l; o.h = h1; o.w = f.w * Math.exp(-(u + dt) / FADE); o.v = f.v * pace(at + dt);
  }
  if (age >= STOP) o.v = o.w = 0; return o;
}
const pace = (a: number) => (a <= COAST ? 1 : a >= STOP ? 0 : (STOP - a) / (STOP - COAST));
const run = (a: number) => (a <= COAST ? a : COAST + (STOP - COAST) * (1 - pace(a) ** 2) / 2);

const A: Pose = { x: 0, z: 0, h: 0, v: 0, w: 0 }, B: Pose = { x: 0, z: 0, h: 0, v: 0, w: 0 };
/**
 * Move what is on screen one frame toward the predicted flight. The gap between the two is a critically damped spring, so a new
 * report changes neither the position nor the speed at a stroke; and nothing under way is ever pulled backward, only slowed.
 */
export function follow(s: Flight, f: Fix, age: number, dt: number) {
  const a = predict(f, age, A), vx = Math.sin(a.h) * a.v, vz = -Math.cos(a.h) * a.v;
  // measured a frame back along the new prediction, so a jump in the prediction, or in the clock, lands in the gap and not on screen
  const b = predict(f, age - dt, B), dx = s.x - b.x, dz = s.z - b.z;
  if (!s.live || Math.hypot(dx, dz) > LOST) { s.x = a.x; s.z = a.z; s.h = a.h; s.ux = vx; s.uz = vz; s.uh = s.w = a.w; s.live = true; return; }
  if (dt <= 0) return;
  const e = Math.exp(-PULL * dt), px = s.ux - Math.sin(b.h) * b.v, pz = s.uz + Math.cos(b.h) * b.v, cx = px + PULL * dx, cz = pz + PULL * dz;
  let mx = a.x + (dx + cx * dt) * e - s.x, mz = a.z + (dz + cz * dt) * e - s.z; s.ux = vx + (px - PULL * cx * dt) * e; s.uz = vz + (pz - PULL * cz * dt) * e;
  const nx = Math.sin(s.h), nz = -Math.cos(s.h), go = mx * nx + mz * nz, now = s.ux * nx + s.uz * nz;
  // parked, it may be eased back onto its stand
  const lo = a.v < 2 ? -2 : a.v * MIN, hi = a.v * MAX + 20, k = Math.max(lo * dt, Math.min(hi * dt, go)) - go, j = Math.max(lo, Math.min(hi, now)) - now;
  mx += nx * k; mz += nz * k; s.ux += nx * j; s.uz += nz * j; s.x += mx; s.z += mz;
  // the nose turns partly into a correction, so the aircraft neither slides sideways nor weaves; too slow to tell, it takes the reported track
  const u = Math.hypot(s.ux, s.uz), to = u > 5 ? a.h + wrap(Math.atan2(s.ux, -s.uz) - a.h) * LEAN : a.h, dh = wrap(s.h - to + a.w * dt), eh = Math.exp(-SWING * dt), ch = s.uh - a.w + SWING * dh; s.h = to + (dh + ch * dt) * eh; s.uh = a.w + (s.uh - a.w - SWING * ch * dt) * eh; s.w += (a.w - s.w) * (1 - e);
}

/** The plain rule, for ships and for playback at 1x: carry on straight, and close a share of the error every frame. */
export function chase(s: { x: number; z: number }, f: { x1: number; z1: number; vx: number; vz: number }, age: number, dt: number) {
  const tx = f.x1 + f.vx * age, tz = f.z1 + f.vz * age, e = 1 - Math.exp(-dt * 1.6); if (Math.hypot(tx - s.x, tz - s.z) > 6000) { s.x = tx; s.z = tz; }
  s.x += f.vx * dt; s.z += f.vz * dt; s.x += (tx - s.x) * e; s.z += (tz - s.z) * e;
}
