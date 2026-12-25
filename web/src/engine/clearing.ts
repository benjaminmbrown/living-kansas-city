/** Takes out of a decoded tile what stands where something drawn better will: see City.clear. Apart from tiles.ts, as the tile worker does it. */
export type Circle = [x: number, z: number, r: number];
interface Parts { /** corners, rows of 4 in 1/16 m */ p?: Int16Array; /** triangles */ i?: Uint16Array | Uint32Array; /** trees, rows of 4: place in 1/16 m and size */ t?: Int16Array; /** a crown for each tree */ c?: Uint8Array | Int8Array | Uint16Array; /** boxes of buildings, rows of 7 in 1/4 m: west, south, east and north, foot, top, name */ info?: Int16Array }

/** `circles` in the tile's own metres. A building goes when all of it is inside one, a tree when its trunk is. */
export function clearing(s: Parts, circles: Circle[]) {
  const inside = (x: number, z: number, more: number) => circles.some(([a, b, r]) => (x - a) ** 2 + (z - b) ** 2 < (r + more) ** 2);
  if (s.p && s.i) { const p = s.p, hit = new Uint8Array(p.length / 4); let any = false; for (let v = 0; v < hit.length; v++) if (inside(p[v * 4] / 16, p[v * 4 + 2] / 16, 2)) { hit[v] = 1; any = true; } if (any) { const i = s.i; let n = 0; for (let k = 0; k + 2 < i.length; k += 3) if (!(hit[i[k]] && hit[i[k + 1]] && hit[i[k + 2]])) { i[n++] = i[k]; i[n++] = i[k + 1]; i[n++] = i[k + 2]; } s.i = i.slice(0, n) as typeof i; } }
  if (s.info) { const I = s.info; for (let k = 0; k < I.length; k += 7) if (inside(I[k] / 4, -I[k + 1] / 4, 2) && inside(I[k + 2] / 4, -I[k + 3] / 4, 2) || (inside((I[k] + I[k + 2]) / 8, -(I[k + 1] + I[k + 3]) / 8, 0) && circles.some(([, , r]) => I[k + 2] - I[k] < r * 10))) I[k + 5] = I[k + 4] = -8000; } // far under the ground, where no click finds it
  if (s.t) { const t = s.t; let n = 0; for (let k = 0; k < t.length / 4; k++) { if (inside(t[k * 4] / 16, t[k * 4 + 2] / 16, 1.5)) continue; if (n !== k) { t.copyWithin(n * 4, k * 4, k * 4 + 4); if (s.c) s.c[n] = s.c[k]; } n++; } if (n < t.length / 4) { s.t = t.slice(0, n * 4); if (s.c) s.c = s.c.slice(0, n) as typeof s.c; } }
}
