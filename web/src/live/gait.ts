/**
 * How somebody walks and runs, seen from the side, for the figures close to the eye (people.ts). It starts at the feet: a foot on the ground stays where it is while the body goes on over it, rolls from
 * heel to toe, and swings to the next step. How high the hips are, and how the knees bend, follows from that. In metres for a figure 1.75 m high; angles in radians, forward and toes up are above 0.
 */
export const THIGH = 0.41, SHIN = 0.4, ANKLE = 0.07, HIP = 0.885; const HEEL = 0.06, TOE = 0.16;
/** Metres gone with a left and a right step. */
export const STRIDE = { walk: 1.46, run: 2.05 };
export interface Foot { /** the ankle, forward of the hips */ f: number; /** and above the ground */ y: number; pitch: number }
const ease = (k: number) => k * k * (3 - 2 * k), mod = (u: number) => u - Math.floor(u);
/** The share of a stride for which a foot is on the ground. */
export const down = (run: boolean) => (run ? 0.36 : 0.62);
function stance(u: number, s: number, run: boolean): Foot {
  const D = down(run), q = u / D, much = Math.min(1, s / 1.3), flat = D * s * (run ? 0.42 : 0.35) - s * u, pitch = (!run && q < 0.16 ? 0.32 * (1 - q / 0.16) : q > 0.55 ? -0.95 * ease((q - 0.55) / 0.45) : 0) * much, c = Math.cos(pitch), n = Math.sin(pitch);
  return pitch > 0 ? { f: flat - HEEL + HEEL * c - ANKLE * n, y: HEEL * n + ANKLE * c, pitch } : { f: flat + TOE - TOE * c - ANKLE * n, y: ANKLE * c - TOE * n, pitch };
}
/** A foot at `u` of its stride, 0 to 1 from where the heel comes down; `s` is how long the stride is. */
export function foot(u: number, s: number, run: boolean): Foot {
  const D = down(run); u = mod(u); if (u <= D) return stance(u, s, run); const w = (u - D) / (1 - D), a = stance(D, s, run), b = stance(0, s, run), k = ease(w), much = Math.min(1, s / 1.3);
  return { f: a.f + (b.f - a.f) * k + (w * w - w * w * w) * s * (1 - D) * 0.5, y: a.y + (b.y - a.y) * k + Math.sin(Math.PI * w) * (run ? 0.26 : 0.05) * much, pitch: a.pitch + (b.pitch - a.pitch) * k };
}
/** The angles of thigh and shin that bring the ankle `f` forward of the hip and `d` below it. */
export function bend(f: number, d: number): [number, number] { const r = Math.min(Math.hypot(f, d), (THIGH + SHIN) * 0.9995), to = Math.atan2(f, d); return [to + Math.acos((THIGH * THIGH + r * r - SHIN * SHIN) / (2 * THIGH * r)), to - Math.acos((SHIN * SHIN + r * r - THIGH * THIGH) / (2 * SHIN * r))]; }
export interface Gait { /** how high the hips are */ hip: number; /** left and right: thigh, shin, foot */ legs: [number, number, number][] }
/** Both legs and the hips, for a stride of `s`; with 0 they stand. */
export function gait(u: number, s: number, run: boolean): Gait {
  const feet = [foot(u, s, run), foot(u + 0.5, s, run)], L = (THIGH + SHIN) * 0.999, [p, q] = feet.map((a) => a.y + Math.sqrt(Math.max(0.09, L * L - a.f * a.f))), top = run ? HIP - 0.065 + 0.04 * Math.cos(4 * Math.PI * (u - 0.43)) * Math.min(1, s) : HIP;
  /* the lowest of the three, without a corner where one takes over from another */ const hip = -0.005 * Math.log(Math.exp(-p / 0.005) + Math.exp(-q / 0.005) + Math.exp(-top / 0.005));
  return { hip, legs: feet.map((a) => [...bend(a.f, hip - a.y), a.pitch]) };
}
