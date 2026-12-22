import type { Place } from '../ui/labels.ts';
import type { Opens } from './community.ts';

/**
 * Names of subdivisions and apartment complexes, for a city that ships them (city.json "labels.names", a folder among its static
 * files). meta.json lists square cells, `cell` metres on a side; each is <cx>_<cz>.json, rows of [name, x, z, size, complex], in
 * metres from the city's centre, and an id when the city has cards for them (community.ts). A city can have thousands, so nothing is fetched until the view is close enough to show one,
 * and then only the cells around it.
 */
type Row = [name: string, x: number, z: number, size: number, complex: 0 | 1, id?: string];
/** Metres per pixel beyond which no name shows. Neighborhood names show from farther out, to 4.2 and more. */
export const FAR = 3;

/** A subdivision shows once its ground is about as wide on screen as its name, and gives way to neighborhoods and landmarks. A complex shows at street level. */
export function label([n, x, z, size, complex, id]: Row, cell?: string): Place {
  const open: Opens = { kind: complex ? 'Apartment or condo complex' : 'Subdivision', ...(cell && id ? { ref: [cell, id] as [string, string] } : {}) };
  return complex ? { n, x, z, rank: 66, cls: 'cplx', lo: 0, hi: 0.9, pad: 10, open } : { n, x, z, rank: 64 - Math.min(9, size / 200), cls: 'subd', lo: 0, hi: Math.min(FAR, Math.max(0.9, size / 130)), pad: 6, open };
}

/** The cells within `r` metres of a point. */
export function around(x: number, z: number, r: number, cell: number): string[] {
  const out: string[] = []; for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) for (let k = Math.floor((z - r) / cell); k <= Math.floor((z + r) / cell); k++) out.push(`${i}_${k}`); return out;
}

export class Names {
  private meta: { cell: number; cells: Set<string> } | null = null; private busy = false; private wait = 0; private have = new Set<string>();
  constructor(private base: string, private add: (list: Place[]) => void, private get: (url: string) => Promise<any> = async (u) => { const r = await fetch(u, { priority: 'low' }); if (!r.ok) throw new Error(String(r.status)); return r.json(); }) {}
  /** Call as the view changes: x and z are where it looks, `dist` how far the camera is from there, all in metres. */
  async update(now: number, mpp: number, x: number, z: number, dist: number) {
    if (this.busy || now < this.wait || mpp > FAR) return; this.busy = true;
    try {
      if (!this.meta) { const m = await this.get(`${this.base}/meta.json`); this.meta = { cell: m.cell, cells: new Set(m.cells) }; }
      const { cell, cells } = this.meta, want = around(x, z, dist * 1.2, cell).filter((c) => cells.has(c) && !this.have.has(c)); if (!want.length) return;
      // one that fails is asked for again later; the others still show
      const got = await Promise.allSettled(want.map(async (c) => { const rows: Row[] = await this.get(`${this.base}/${c}.json`); this.have.add(c); return rows.map((r) => label(r, c)); }));
      const list = got.flatMap((g) => (g.status === 'fulfilled' ? g.value : [])); if (list.length) this.add(list); if (got.some((g) => g.status === 'rejected')) this.wait = now + 30000;
    } catch { this.wait = now + 30000; } finally { this.busy = false; }
  }
}
