/** Fetches and decodes tiles off the main thread. */
import { decodeTile } from './codec.ts';
import { clearing, type Circle } from './clearing.ts';
import { strings } from './strings.ts';
const post = postMessage as unknown as (m: unknown, t?: Transferable[]) => void;
onmessage = async (e: MessageEvent<{ id: number; url: string; /** holiday lights to hang on the buildings: the share of the houses, and circles where all are lit, in the tile's own metres */ decor?: { share: number; all: number[][] }; /** where nothing of the tile should stand, in its own metres */ clear?: Circle[] }>) => {
  const { id, url, decor, clear } = e.data;
  try { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); const { head, s } = decodeTile(await r.arrayBuffer()); if (clear) clearing(s, clear); if (decor && s.p && s.i) { const { at, upto } = strings(s.p, s.a, s.i, decor.share, (x, z) => decor.all.some(([a, b, r]) => Math.hypot(x - a, z - b) < r)); if (upto[3]) { s.bulbs = at; head.upto = upto; } } let bytes = 0; const t = Object.values(s).map((a: any) => { bytes += a.byteLength; return a.buffer as ArrayBuffer; }); post({ id, head, s, bytes }, t); }
  catch (err) { post({ id, error: String(err) }); }
};
