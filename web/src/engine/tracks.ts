/**
 * Train tracks in layers. The bake lays one narrow strip for each track, over the roads. Here it becomes three: a bed of ballast and the ties on it, which go
 * under every road and path, and the rails, which go over all, so that they run on through the pavement where a road crosses and through one another at a switch.
 * Tracks in a street have rails alone. ground.ts draws them.
 */
export const RAIL = 35;
/** what a strip is, in the byte that tells the lanes of a road; TRAM is the bake's own */
export const BED = 16, TIES = 32, RAILS = 48, TRAM = 1, CONCRETE = 2, /** one of several side by side */ YARD = 4;
/** the bed from edge to edge, metres */
const WIDE = 5.2, BAKED = 12, FIRST = 27;
interface Run { from: number; to: number; tram: boolean }

/** The strips of track on the ground: first corner and the one after the last. */
export function runsOf(a: Uint8Array): Run[] {
  const out: Run[] = [], n = a.length / 4, pair = (v: number) => v + 1 < n && a[v * 4] === RAIL && a[v * 4 + 2] === BAKED && a[v * 4 + 1] === 0 && a[v * 4 + 5] === 255;
  for (let v = 0; v < n;) { if (!pair(v)) { v++; continue; } let e = v + 2; while (pair(e) && a[e * 4 + 3] === a[v * 4 + 3]) e += 2; out.push({ from: v, to: e, tram: (a[v * 4 + 3] & TRAM) > 0 }); v = e; }
  return out;
}
/** Two strips can follow one another without a gap, so the index tells which corners belong together: pairs that no triangle joins are where one ends. */
export function split(runs: Run[], i: ArrayLike<number>): Run[] {
  const on = new Set<number>(); for (let k = 0; k < i.length; k += 3) on.add(Math.min(i[k], i[k + 1], i[k + 2]) >> 0);
  const out: Run[] = []; for (const r of runs) { let from = r.from; for (let v = r.from; v < r.to; v += 2) if (v + 2 >= r.to || !(on.has(v) || on.has(v + 1))) { if (v > from) out.push({ from, to: v + 2, tram: r.tram }); from = v + 2; } } return out;
}
/** For each strip, how many others run beside it within 16 m, at the middle one of the places looked at. */
export function beside(p: Int16Array, runs: Run[]): number[] {
  const C = 16, net = new Map<string, [number, number, number, number, number][]>(), at: [number, number, number, number][][] = runs.map((r, id) => {
    const l: [number, number, number, number][] = []; for (let v = r.from; v + 3 < r.to; v += 2) { const m = (k: number, o: number) => (p[(v + k) * 4 + o] + p[(v + k + 1) * 4 + o]) / 32, x0 = m(0, 0), z0 = m(0, 2), x1 = m(2, 0), z1 = m(2, 2), L = Math.hypot(x1 - x0, z1 - z0); if (L < 0.1) continue; for (let s = Math.min(4, L / 2); s < L; s += 8) l.push([x0 + ((x1 - x0) * s) / L, z0 + ((z1 - z0) * s) / L, (x1 - x0) / L, (z1 - z0) / L]); }
    for (const q of l) { const k = `${Math.floor(q[0] / C)},${Math.floor(q[1] / C)}`, c = net.get(k); if (c) c.push([...q, id]); else net.set(k, [[...q, id]]); } return l; });
  return at.map((l, id) => { const n = l.map(([x, z, ux, uz]) => { const seen = new Set<number>(), i = Math.floor(x / C), k = Math.floor(z / C); for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) for (const [a, b, c, d, o] of net.get(`${i + u},${k + v}`) ?? []) if (o !== id && !seen.has(o) && Math.abs(ux * c + uz * d) > 0.96 && Math.abs((a - x) * uz - (b - z) * ux) < C && Math.abs((a - x) * uz - (b - z) * ux) > 2 && Math.abs((a - x) * ux + (b - z) * uz) < 6) seen.add(o); return seen.size; }).sort((a, b) => a - b); return n[n.length >> 1] ?? 0; });
}

/** The ground with beds and ties laid under its roads and the baked strips taken out, and the rails apart, to be drawn after everything that lies on the ground. */
export function tracks(p: Int16Array, a: Uint8Array, i: Uint16Array | Uint32Array): { p: Int16Array; a: Uint8Array; i: Uint16Array | Uint32Array; rp: number[]; ra: number[]; ri: number[] } | null {
  const runs = split(runsOf(a), i); if (!runs.length) return null; const near = beside(p, runs), base = a.length / 4, P: number[] = [], A: number[] = [], beds: number[] = [], ties: number[] = [], rp: number[] = [], ra: number[] = [], ri: number[] = [], gone = new Uint8Array(base);
  const lay = (r: Run, wide: number, info: number, q: number[], b: number[], t: number[], first: number) => {
    for (let v = r.from; v < r.to; v += 2) for (const [k, o] of [[v, v + 1], [v + 1, v]]) { const f = (wide * 4) / BAKED, mid = (c: number) => (p[k * 4 + c] + p[o * 4 + c]) / 2, out = (c: number) => Math.max(-32767, Math.min(32767, Math.round(mid(c) + (p[k * 4 + c] - mid(c)) * f))); q.push(out(0), p[k * 4 + 1], out(2), p[k * 4 + 3]); b.push(RAIL, k === v ? 0 : 255, Math.round(wide * 4), info); }
    for (let k = 0; k + 3 < r.to - r.from; k += 2) t.push(first + k + 1, first + k + 3, first + k, first + k, first + k + 3, first + k + 2);
  };
  runs.forEach((r, n) => {
    gone.fill(1, r.from, r.to); const own = Math.abs(p[r.from * 4] * 7 + p[r.from * 4 + 2] * 13) % 10, look = r.tram ? TRAM : near[n] >= 3 ? YARD : own < 3 ? CONCRETE : 0;
    if (!r.tram) { lay(r, WIDE, BED | look, P, A, beds, base + P.length / 4); lay(r, 3, TIES | look, P, A, ties, base + P.length / 4); } lay(r, 3, RAILS | look, rp, ra, ri, rp.length / 4);
  });
  const kept: number[] = []; let lo = -1; for (let k = 0; k < i.length; k += 3) { if (gone[i[k]] && gone[i[k + 1]] && gone[i[k + 2]]) continue; if (lo < 0 && a[i[k] * 4] >= FIRST && a[i[k] * 4] < 37) lo = kept.length; kept.push(i[k], i[k + 1], i[k + 2]); } if (lo < 0) lo = kept.length;
  const Q = new Int16Array(p.length + P.length), B = new Uint8Array(a.length + A.length); Q.set(p); Q.set(P, p.length); B.set(a); B.set(A, a.length);
  const I = new (B.length / 4 > 65535 ? Uint32Array : Uint16Array)(kept.length + beds.length + ties.length); I.set(kept.slice(0, lo)); I.set(beds, lo); I.set(ties, lo + beds.length); I.set(kept.slice(lo), lo + beds.length + ties.length);
  return { p: Q, a: B, i: I, rp, ra, ri };
}
