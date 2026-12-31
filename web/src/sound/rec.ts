import list from './recordings.json' with { type: 'json' };

/**
 * The recordings: people, and what is all around. Real ones, made elsewhere by the people named in recordings.json, cut and laid over each other by tools/sounds/cut.py. Everything else that is
 * heard is worked out in clips.ts. A kind here is one there no longer, and a name is that kind and a number under `n`.
 */
export interface Source { title: string; by: string; page: string; licence: string; terms?: string }
export interface Kind { /** how many there are */ n: number; loop?: boolean; /** keys of `sources` */ from: string[] }
export const SOURCES = list.sources as Record<string, Source>, KINDS = list.kinds as Record<string, Kind>;
/** The file behind a name such as "laugh3" and whether it goes round, or null when that sound is worked out. */
export function recorded(name: string): { file: string; loop: boolean } | null { const m = /^([a-z]+)(\d*)$/.exec(name), k = m && KINDS[m[1]]; return k ? { file: `${m[1]}${+(m[2] || 0) % k.n}`, loop: !!k.loop } : null; }
/** seconds at the end of a loop's file that belong over its beginning, and what is left out at both ends, where an encoder pads with silence */ export const FOLD = 1.5, PAD = 0.08;
/** Lays the end of a recording over its beginning, so that it goes round without a seam: both at equal power, since they are not the same sound. */
export function fold(s: Float32Array, rate: number): Float32Array<ArrayBuffer> {
  const a = Math.round(PAD * rate), f = Math.round(FOLD * rate), n = s.length - 2 * a - f; if (n < f) return new Float32Array(s); const o = new Float32Array(n);
  for (let i = 0; i < n; i++) o[i] = i < f ? s[a + i] * Math.sin((Math.PI / 2) * (i / f)) + s[a + n + i] * Math.cos((Math.PI / 2) * (i / f)) : s[a + i]; return o;
}
