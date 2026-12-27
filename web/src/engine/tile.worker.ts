/** Fetches and decodes tiles off the main thread. */
import { decodeHeight, decodeTile } from './codec.ts';
import { ready } from '../../../shared/heights.ts';
import { clearing, heighten, undeck, type Circle } from './clearing.ts';
import { streetsOf, wallsOf } from './porches.ts';
import { divide, groundMap, yards, type EdgeJob, type YardJob } from './yards.ts';
import { coverOf, fieldsOf } from './crops-cut.ts';
import { lanesOf, roadIds, uncap } from './roads.ts';
import { strings, wound } from './strings.ts';
const post = postMessage as unknown as (m: unknown, t?: Transferable[]) => void;
onmessage = async (e: MessageEvent<{ id: number; url: string; /** holiday lights to hang on the buildings: the share of the houses, and circles where all are lit, in the tile's own metres */ decor?: { share: number; /** the tile of the trees on the same ground, and how many of those beside a lit house are lit too */ trees?: { url: string; share: number }; all: number[][] }; /** where nothing of the tile should stand, in its own metres */ clear?: Circle[]; /** bridges to leave out, as lines in its own metres */ decks?: number[][]; /** buildings that are taller, see clearing.ts */ halls?: [number[], number][] }>) => {
  const { id, url, decor, clear } = e.data; const job = (e.data as { yards?: YardJob }).yards;
  const edge = (e.data as { edges?: EdgeJob }).edges, platOf = (u?: string) => (u ? fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null);
  const land = (e.data as { land?: { url: string; w: number; h: number; half: Uint16Array } }).land;
  if (land) { try { const r = await fetch(land.url, { priority: 'low' }); if (!r.ok) throw new Error(String(r.status)); const g = ready(decodeHeight(await r.arrayBuffer(), land.w, land.h), land.w, land.h, land.half); post({ id, ...g }, [g.data.buffer as ArrayBuffer, g.tex.buffer as ArrayBuffer]); } catch (err) { post({ id, error: String(err) }); } return; }
  if (edge) { try { const l = divide(edge.homes, await platOf(edge.url), edge.ground); post({ id, l }, l ? [l.map.buffer as ArrayBuffer, l.table.buffer as ArrayBuffer] : []); } catch (err) { post({ id, error: String(err) }); } return; }
  if (job) { try { const y = yards(job, await platOf(job.url)); post({ id, y }, y.lots ? [y.lots.map.buffer as ArrayBuffer, y.lots.table.buffer as ArrayBuffer] : []); } catch (err) { post({ id, error: String(err) }); } return; }
  try { const r = await fetch(url); if (!r.ok) throw new Error(String(r.status)); const { head, s } = decodeTile(await r.arrayBuffer()); if (clear) clearing(s, clear); if (e.data.decks) undeck(s, e.data.decks); if (e.data.halls) heighten(s, e.data.halls); if (s.op && s.oi) { s.oi = uncap(s.op, s.oa, s.oi); const f = fieldsOf(s.op, s.oa, s.oi); if (f) { s.fp = f.p; s.fa = f.a; s.fi = f.i; s.fo = coverOf(s.op, s.oa, s.oi); } s.streets = streetsOf(s.op, s.oa, s.oi); s.under = groundMap(s.op, s.oa, s.oi); s.road = roadIds(s.op, s.oa); const l = lanesOf(s.op, s.oa, s.road); s.lane = l.at; s.ways = l.ways; } if (s.sp && s.sa) { const l = lanesOf(s.sp, s.sa, roadIds(s.sp, s.sa)); s.span = l.at; s.spans = l.ways; } if (s.info && s.p && s.i) s.walls = wallsOf(s.p, s.a, s.i); if (decor && s.p && s.i) { const { at, upto } = strings(s.p, s.a, s.i, decor.share, (x, z) => decor.all.some(([a, b, r]) => Math.hypot(x - a, z - b) < r)); if (upto[3]) { s.bulbs = at; head.upto = upto; if (decor.trees) await fetch(decor.trees.url).then(async (q) => { if (!q.ok) return; const w = decodeTile(await q.arrayBuffer()).s; if (clear) clearing(w, clear); if (!w.t) return; const l = wound(w.t, w.c, { at, upto }, decor.trees!.share); if (l.upto[3]) { s.wound = l.at; head.wound = l.upto; } }).catch(() => { /* the houses keep theirs */ }); } } let bytes = 0; const t = Object.values(s).map((a: any) => { bytes += a.byteLength; return a.buffer as ArrayBuffer; }); post({ id, head, s, bytes }, t); }
  catch (err) { post({ id, error: String(err) }); }
};
