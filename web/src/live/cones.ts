import { toX, toZ } from '../../../shared/geo.ts';

/** What one camera sees: where it stands, the way it faces (degrees), how far and how wide, and its colour. */
export interface Fan { lat: number; lon: number; heading: number; len: number; wide: number; r: number; g: number; b: number }
const KEYS = ['lat', 'lon', 'heading', 'len', 'wide', 'r', 'g', 'b'] as const, SLICES = 6;
const same = (a: Fan[], b: Fan[]) => a.length === b.length && a.every((f, i) => f === b[i] || KEYS.every((k) => f[k] === b[i][k]));

/** Each view as a fan of thin triangles from the camera out along its heading; colour alpha carries 0 at the camera, 1 at the far edge. */
export function fanShape(fans: Fan[], height: (x: number, z: number) => number) {
  const pos = new Float32Array(fans.length * SLICES * 9), col = new Float32Array(fans.length * SLICES * 12); let p = 0, q = 0;
  for (const f of fans) {
    const x0 = toX(f.lon), z0 = toZ(f.lat), y0 = height(x0, z0) + 1.5, rim: number[][] = [];
    for (let i = 0; i <= SLICES; i++) {
      const a = ((f.heading - f.wide / 2 + (f.wide * i) / SLICES) * Math.PI) / 180, x = toX(f.lon + (f.len * Math.sin(a)) / (111320 * Math.cos((f.lat * Math.PI) / 180))), z = toZ(f.lat + (f.len * Math.cos(a)) / 111320);
      rim.push([x, Math.max(height(x, z) + 1.5, y0 - 8), z]);
    }
    for (let i = 0; i < SLICES; i++) for (const [at, edge] of [[[x0, y0, z0], 0], [rim[i], 1], [rim[i + 1], 1]] as const) { pos.set(at, p); p += 3; col[q++] = f.r; col[q++] = f.g; col[q++] = f.b; col[q++] = edge; }
  }
  return { pos, col };
}

/** The views show only from close up, so their shapes wait until someone is close, and are made again only when a view has changed. */
export class Fans {
  private want: Fan[] = []; private made: Fan[] = [];
  get count() { return this.want.length; }
  set(fans: Fan[]) { this.want = fans.filter((f) => f.len > 0 && f.len < 500 && f.wide > 0 && f.wide < 180); }
  /** The new shapes, or null while the ones already made still hold. */
  shape(height: (x: number, z: number) => number) { if (same(this.want, this.made)) return null; this.made = this.want; return fanShape(this.made, height); }
}
