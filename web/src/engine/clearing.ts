/** Takes out of a decoded tile what stands where something drawn better will: see City.clear. Apart from tiles.ts, as the tile worker does it. */
export type Circle = [x: number, z: number, r: number, /** 1 if only trees go, as under a track that runs past houses */ trees?: 1];
interface Parts { /** corners, rows of 4 in 1/16 m */ p?: Int16Array; /** triangles */ i?: Uint16Array | Uint32Array; /** trees, rows of 4: place in 1/16 m and size */ t?: Int16Array; /** a crown for each tree */ c?: Uint8Array | Int8Array | Uint16Array; /** boxes of buildings, rows of 7 in 1/4 m: west, south, east and north, foot, top, name */ info?: Int16Array }

/** Buildings known to be taller than the tile has them: [outline as x, z, x, z, .. in the tile's own metres, height in metres]. What stands on the outline's ground gets that height; one that is taller already stays as it is. */
export function heighten(s: Parts & { a?: Uint8Array }, halls: [number[], number][]) {
  const inside = (x: number, z: number, r: number[]) => { let odd = false; for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if (r[i + 1] > z !== r[j + 1] > z && x < ((r[j] - r[i]) * (z - r[i + 1])) / (r[j + 1] - r[i + 1]) + r[i]) odd = !odd; return odd; }; if (!s.p) return; const p = s.p;
  for (const [ring, tall] of halls) {
    const own: number[] = []; let top = -Infinity, base = 0; for (let v = 0; v < p.length / 4; v++) if (inside(p[v * 4] / 16, p[v * 4 + 2] / 16, ring)) { own.push(v); if (p[v * 4 + 1] > top) { top = p[v * 4 + 1]; base = top - 2 * p[v * 4 + 3]; } } // the fourth of a corner is its height over the building's own ground, in 1/8 m
    const up = base + tall * 16 - top; if (!own.length || up <= 0) continue; for (const v of own) { if (p[v * 4 + 1] > top - 8) { p[v * 4 + 1] += up; p[v * 4 + 3] += up / 2; } if (s.a) s.a[v * 4 + 2] = Math.min(255, Math.round(tall)); }
    if (s.info) for (let k = 0; k < s.info.length; k += 7) if (Math.abs(s.info[k + 5] * 4 - top) < 8 && ring.every((q, i) => (i % 2 ? -q >= s.info![k + 1] / 4 - 2 && -q <= s.info![k + 3] / 4 + 2 : q >= s.info![k] / 4 - 2 && q <= s.info![k + 2] / 4 + 2))) s.info[k + 5] = Math.round((base + tall * 16) / 4);
  }
}
/** Bridges that something else is drawn for: the triangles of a decoded tile's decks (`sp` corners in 1/16 m, `si`) that lie along one of `lines`, [x, z, x, z, ..] in the tile's own metres, go. A road that crosses one is wider, so it stays. */
export function undeck(s: { sp?: Int16Array; si?: Uint16Array | Uint32Array }, lines: number[][], reach = 3.2) {
  if (!s.sp || !s.si) return; const p = s.sp, i = s.si, near = (x: number, z: number, l: number[]) => { for (let k = 0; k + 3 < l.length; k += 2) { const dx = l[k + 2] - l[k], dz = l[k + 3] - l[k + 1], q = dx * dx + dz * dz, t = q ? Math.max(0, Math.min(1, ((x - l[k]) * dx + (z - l[k + 1]) * dz) / q)) : 0; if ((l[k] + dx * t - x) ** 2 + (l[k + 1] + dz * t - z) ** 2 < reach * reach) return true; } return false; };
  const on = lines.map((l) => { const h = new Uint8Array(p.length / 4); for (let v = 0; v < h.length; v++) if (near(p[v * 4] / 16, p[v * 4 + 2] / 16, l)) h[v] = 1; return h; }); let n = 0;
  for (let k = 0; k + 2 < i.length; k += 3) if (!on.some((h) => h[i[k]] && h[i[k + 1]] && h[i[k + 2]])) { i[n++] = i[k]; i[n++] = i[k + 1]; i[n++] = i[k + 2]; } s.si = i.slice(0, n) as typeof i;
}

/** `circles` in the tile's own metres. A building goes when all of it is inside one that is not for trees only, a tree when its trunk is. */
export function clearing(s: Parts, circles: Circle[]) {
  const hard = circles.filter((c) => !c[3]), inside = (x: number, z: number, more: number, of = hard) => of.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < (r + more) ** 2);
  if (s.p && s.i) { const p = s.p, hit = new Uint8Array(p.length / 4); let any = false; for (let v = 0; v < hit.length; v++) if (inside(p[v * 4] / 16, p[v * 4 + 2] / 16, 2)) { hit[v] = 1; any = true; } if (any) { const i = s.i; let n = 0; for (let k = 0; k + 2 < i.length; k += 3) if (!(hit[i[k]] && hit[i[k + 1]] && hit[i[k + 2]])) { i[n++] = i[k]; i[n++] = i[k + 1]; i[n++] = i[k + 2]; } s.i = i.slice(0, n) as typeof i; } }
  if (s.info) { const I = s.info; for (let k = 0; k < I.length; k += 7) if (inside(I[k] / 4, -I[k + 1] / 4, 2) && inside(I[k + 2] / 4, -I[k + 3] / 4, 2) || (inside((I[k] + I[k + 2]) / 8, -(I[k + 1] + I[k + 3]) / 8, 0) && hard.some(([, , r]) => I[k + 2] - I[k] < r * 10))) I[k + 5] = I[k + 4] = -8000; } // far under the ground, where no click finds it
  if (s.t) { const t = s.t; let n = 0; for (let k = 0; k < t.length / 4; k++) { if (inside(t[k * 4] / 16, t[k * 4 + 2] / 16, 1.5, circles)) continue; if (n !== k) { t.copyWithin(n * 4, k * 4, k * 4 + 4); if (s.c) s.c[n] = s.c[k]; } n++; } if (n < t.length / 4) { s.t = t.slice(0, n * 4); if (s.c) s.c = s.c.slice(0, n) as typeof s.c; } }
}
