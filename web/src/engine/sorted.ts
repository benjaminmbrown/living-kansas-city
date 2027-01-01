import { near, type Listing } from './listings.ts';
import type { Circle } from './clearing.ts';

/**
 * What is known of places and where the tiles are to be left clear, sorted by squares of a kilometre, as the tiles are. Each tile asks for what concerns it
 * when it is fetched; to go through all of it each time took a fifth of the map's work in a flight.
 */
const KM = 1000, at = (i: number, j: number) => `${i},${j}`, cell = (v: number) => Math.floor(v / KM);
/** Whether a circle reaches a square of `half` metres around (cx, cz), with something to spare. */
export const touches = ([x, z, r]: Circle, cx: number, cz: number, half: number) => Math.abs(x - cx) < half + r + 30 && Math.abs(z - cz) < half + r + 30;
export class Clearings {
  private all: Circle[] = []; private cells = new Map<string, number[]>(); /** too wide to look for only in the squares beside */ private wide: number[] = [];
  get length() { return this.all.length; }
  add(l: Circle[]) { for (const c of l) { const n = this.all.push(c) - 1; if (c[2] > 900) { this.wide.push(n); continue; } const k = at(cell(c[0]), cell(c[1])), q = this.cells.get(k); if (q) q.push(n); else this.cells.set(k, [n]); } }
  /** Those that reach a square, in the order they came; only from the `from`th on. */
  near(cx: number, cz: number, half: number, from = 0): Circle[] {
    const out: number[] = [], R = half + 930, take = (l: number[]) => { for (const n of l) if (n >= from && touches(this.all[n], cx, cz, half)) out.push(n); }; take(this.wide);
    for (let i = cell(cx - R); i <= cell(cx + R); i++) for (let j = cell(cz - R); j <= cell(cz + R); j++) { const l = this.cells.get(at(i, j)); if (l) take(l); }
    return out.sort((a, b) => a - b).map((n) => this.all[n]);
  }
}
/** The same for listings. It gives each square of a kilometre the parts that `near` of listings.ts would find for it. */
export class Places {
  readonly all: Listing[] = []; private cells = new Map<string, Map<number, Listing>>();
  private part(i: number, j: number, n: number): Listing { const k = at(i, j); let c = this.cells.get(k); if (!c) this.cells.set(k, (c = new Map())); let l = c.get(n); if (!l) c.set(n, (l = {})); return l; }
  add(list: Listing[]) {
    for (const l of list) {
      const n = this.all.push(l) - 1, around = (x: number, z: number, f: (p: Listing) => void) => { for (let i = cell(x) - 1; i <= cell(x) + 1; i++) for (let j = cell(z) - 1; j <= cell(z) + 1; j++) if (Math.abs(x - (i + 0.5) * KM) < 700 && Math.abs(z - (j + 0.5) * KM) < 700) f(this.part(i, j, n)); };
      for (const r of l.dry ?? []) around(r[0], r[1], (p) => (p.dry ??= []).push(r)); for (const b of l.looks ?? []) around(b.ring[0], b.ring[1], (p) => (p.looks ??= []).push(b));
      const t = l.trees ?? []; for (let k = 0; k + 4 < t.length; k += 5) (this.part(cell(t[k]), cell(t[k + 2]), n).trees ??= []).push(t[k], t[k + 1], t[k + 2], t[k + 3], t[k + 4]);
      const g = l.plants ?? []; for (let k = 0; k + 4 < g.length; k += 5) (this.part(cell(g[k]), cell(g[k + 1]), n).plants ??= []).push(g[k], g[k + 1], g[k + 2], g[k + 3], g[k + 4]);
      for (const q of l.paving ?? []) (this.part(cell(q.p[0]), cell(q.p[2]), n).paving ??= []).push(q);
      for (const f of l.fields ?? []) { const x = f.ring.filter((_, k) => k % 2 === 0), z = f.ring.filter((_, k) => k % 2); for (let i = cell(Math.min(...x)); i <= cell(Math.max(...x)); i++) for (let j = cell(Math.min(...z)); j <= cell(Math.max(...z)); j++) (this.part(i, j, n).fields ??= []).push(f); }
    }
  }
  /** The parts around the middle of a square of a kilometre, for `near` to cut to size. */
  at(cx: number, cz: number): Listing[] { const c = this.cells.get(at(cell(cx), cell(cz))); return c ? [...c].sort((a, b) => a[0] - b[0]).map((e) => e[1]) : []; }
  near(cx: number, cz: number): Listing | undefined { const l = this.at(cx, cz); return l.length ? near(l, cx, cz) : undefined; }
}
