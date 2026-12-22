import { chase, follow, holdFor, turnRate, wrap, type Fix, type Flight } from '../../web/src/live/reckon.ts';

/** Truth: where the aircraft really was, sampled finely. */
export interface Truth { t: number; x: number; z: number; h: number; v: number; w: number }
const RAD = Math.PI / 180;
/** Flies legs of [seconds, turn rate in degrees a second, acceleration] from a start heading and speed, at 50 steps a second. */
export function fly(legs: [number, number, number?][], h = 0, v = 100): Truth[] {
  const o: Truth[] = []; let x = 0, z = 0, t = 0; h *= RAD; const dt = 0.02;
  for (const [secs, deg, acc = 0] of legs) for (let i = 0; i < Math.round(secs / dt); i++) { const w = deg * RAD; o.push({ t, x, z, h, v, w }); x += Math.sin(h + (w * dt) / 2) * v * dt; z -= Math.cos(h + (w * dt) / 2) * v * dt; h += w * dt; v += acc * dt; t += dt; }
  return o;
}
export interface Report { err: number; p95: number; atFix: number; turn: number; turn95: number; nose: number; slip: number; yaw: number; back: number; lunge: number; end: { x: number; z: number } }
export interface How { mode: 'before' | 'after'; every: number; phase?: number; lag?: number; fps?: number; feed?: boolean; miss?: number[] }
const pick = (a: number[], q: number) => (a.length ? [...a].sort((m, n) => m - n)[Math.min(a.length - 1, Math.floor(a.length * q))] : 0), mean = (a: number[]) => a.reduce((s, x) => s + x, 0) / (a.length || 1);

/**
 * Plays fixes to the old rule or the new one and scores what a viewer sees, frame by frame, against the truth.
 *  err, p95: metres from the truth, mean and 95th percentile over every frame; atFix: the same, mean, as each fix lands
 *  turn, turn95: how far the direction of travel on screen swings in the one frame a fix lands (degrees), mean and 95th percentile
 *  nose: mean heading error (degrees); slip: angle between the nose and the way it moves, 95th percentile; yaw: fastest swing of the nose (degrees a second); back: share of frames moving tail first; lunge: worst speed on screen over real speed
 */
export function replay(truth: Truth[] | ((t: number) => Truth), span: [number, number], fixes: { t: number; at: number }[], how: How): Report {
  const at = typeof truth === 'function' ? truth : (t: number) => { const i = Math.max(0, Math.min(truth.length - 2, Math.floor(t / 0.02))), a = truth[i], b = truth[i + 1], k = t / 0.02 - i, m = (p: number, q: number) => p + (q - p) * k; return { t, x: m(a.x, b.x), z: m(a.z, b.z), h: m(a.h, b.h), v: m(a.v, b.v), w: a.w }; };
  const dt = 1 / (how.fps ?? 60), q = [...fixes], err: number[] = [], hit: number[] = [], turn: number[] = [], nose: number[] = [], slip: number[] = [], yaw: number[] = []; let back = 0, lunge = 0, frames = 0, seen = 0, gap = 8, ox = 0, oz = 0;
  const s: Flight = { x: 0, z: 0, h: 0, ux: 0, uz: 0, uh: 0, w: 0, live: false }, old = { x1: 0, z1: 0, vx: 0, vz: 0 }; let fix: Fix | null = null, ft = 0, hd = 0;
  for (let t = span[0]; t < span[1]; t += dt) {
    let landed = false;
    while (q.length && q[0].at <= t) {
      const p = at(q.shift()!.t), before: { h: number; dt: number } | null = fix && { h: fix.h, dt: p.t - ft }; if (fix) gap = gap * 0.6 + Math.min(30, p.t - ft) * 0.4;
      fix = { x: p.x, z: p.z, v: p.v, h: wrap(p.h), w: turnRate(p.v, p.h, how.feed ? p.w : undefined, before ?? undefined), hold: holdFor(gap) }; ft = p.t; landed = true; seen++;
      if (how.mode === 'before') { if (seen === 1) { s.x = p.x; s.z = p.z; s.h = p.h; } else { old.vx = Math.sin(p.h) * p.v; old.vz = -Math.cos(p.h) * p.v; } old.x1 = p.x; old.z1 = p.z; hd = p.h; }
    }
    if (!fix) continue; const px = s.x, pz = s.z, ph = s.h, was = s.live, age = Math.max(0, t - ft);
    if (how.mode === 'before') { chase(s, old, Math.min(25, age), dt); s.h += wrap(hd - s.h) * (1 - Math.exp(-dt * 2)); } else follow(s, fix, age, dt);
    // both rules are judged once they have had two fixes and time to settle
    const p = at(t), mx = s.x - px, mz = s.z - pz, e = Math.hypot(s.x - p.x, s.z - p.z);
    if (seen >= 3 && (how.mode === 'before' || was)) {
      frames++; err.push(e); yaw.push(Math.abs(wrap(s.h - ph)) / RAD / dt); if (Math.hypot(mx, mz) > 1e-6) slip.push(Math.abs(wrap(Math.atan2(mx, -mz) - s.h)) / RAD); nose.push(Math.abs(wrap(s.h - p.h)) / RAD); if (mx * Math.sin(s.h) - mz * Math.cos(s.h) < -1e-6) back++; lunge = Math.max(lunge, Math.hypot(mx, mz) / dt / Math.max(p.v, 1));
      if (landed) { hit.push(e); if (Math.hypot(mx, mz) > 1e-6 && Math.hypot(ox, oz) > 1e-6) turn.push(Math.abs(wrap(Math.atan2(mx, -mz) - Math.atan2(ox, -oz))) / RAD); }
    }
    ox = mx; oz = mz;
  }
  return { err: mean(err), p95: pick(err, 0.95), atFix: mean(hit), turn: mean(turn), turn95: pick(turn, 0.95), nose: mean(nose), slip: pick(slip, 0.95), yaw: Math.max(0, ...yaw.map((y) => +y.toFixed(1))), back: back / (frames || 1), lunge, end: { x: s.x, z: s.z } };
}
/** Fixes every so many seconds, arriving `lag` later; `miss` drops some by number. */
export const every = (secs: number, end: number, { lag = 1.7, phase = 0, miss = [] as number[] } = {}) => { const o: { t: number; at: number }[] = []; for (let t = phase, i = 0; t + lag < end; t += secs, i++) if (!miss.includes(i)) o.push({ t, at: t + lag }); return o; };

/** Averages a track over several poll phases, so the score does not hang on where a turn happens to fall between two fixes. */
export function score(truth: Truth[], how: How): Report {
  const end = truth[truth.length - 1].t, all = [0, 0.2, 0.4, 0.6, 0.8].map((k) => replay(truth, [0, end], every(how.every, end, { lag: how.lag, phase: k * how.every, miss: how.miss }), how)), m = (f: (r: Report) => number) => mean(all.map(f));
  return { err: m((r) => r.err), p95: m((r) => r.p95), atFix: m((r) => r.atFix), turn: m((r) => r.turn), turn95: Math.max(...all.map((r) => r.turn95)), nose: m((r) => r.nose), slip: m((r) => r.slip), yaw: Math.max(...all.map((r) => r.yaw)), back: m((r) => r.back), lunge: Math.max(...all.map((r) => r.lunge)), end: all[0].end };
}
export const TRACKS: Record<string, { truth: Truth[]; miss?: number[] }> = {
  'straight, 230 m/s': { truth: fly([[120, 0]], 75, 230) },
  'standard-rate turn, 90 m/s': { truth: fly([[40, 0], [60, 3], [40, 0]], 10, 90) },
  'S-turn, 120 m/s': { truth: fly([[30, 0], [25, 2], [25, -2], [40, 0]], 200, 120) },
  'final approach': { truth: fly([[25, 0], [30, 3, -0.4], [40, 0, -0.35], [40, 0]], 100, 100) },
  'missed fixes mid-turn': { truth: fly([[40, 0], [60, 3], [60, 0]], 10, 90), miss: [6, 7] },
};
