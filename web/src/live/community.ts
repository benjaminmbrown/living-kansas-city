/**
 * The card behind a neighborhood, subdivision or complex name. A city that ships names (city.json "labels.names") may ship, in
 * the same folder, d/<cell>.json (by label id), d/places.json (neighborhoods lettered from the map's own places, matched by
 * name and ground) and index.json (every name, for search). Nothing here is fetched until a name is clicked or search opened.
 */
export interface Picture { /** the picture, its page, its author, its licence and where that is set out */ u: string; f: string; a: string; c: string; cu?: string; d?: string }
/** A page found by looking a place up by name: whose (its association's, or with `rental` its own, or with `builder` that of the company that laid it out or builds there), where, who manages the place, the day it was read, and pages of the same site worth a link of their own. */
export interface Association { name: string; url: string; rental?: boolean; builder?: boolean; by?: string; checked: string; pages?: Record<string, string> }
export const PAGES: Record<string, string> = { dues: 'Dues', rules: 'Rules', bylaws: 'Bylaws', meetings_news: 'Meetings and news', amenities: 'Amenities' };
export interface Detail { k?: string; t?: string; /** outer rings, [x, north] metres */ r?: [number, number][][]; /** houses counted, lots on record, buildings counted */ h?: number; l?: number; b?: number; u?: string; p?: Picture[]; /** its association's page, or its own when it is rented out */ a?: Association; /** drawn in more detail than the map data has: from what, and when (tools/bake/listings.py) */ m?: { from: string; updated: string } }
/** What a lettered name opens: what to call it, and where its details are kept. */
export interface Opens { kind: string; /** a numbered highway, by its place in the file of live/routes.ts */ road?: number; ref?: [cell: string, id: string]; /** one of the city's own areas (meta.hoods), which has its outline already and can be explored */ area?: boolean; /** a river or creek, by its id in live/waters.ts */ water?: string; /** a tower, by its name in live/towers.ts */ tank?: string; tower?: string; /** a golf hole, by its id in live/golf.ts */ golf?: string }
export type Entry = [name: string, x: number, z: number, kind: 0 | 1 | 2, id: string, town: string, cell: string];

const num = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v > 0;
/** The rows a card shows for what is known, and no others. */
export function facts(d: Detail, count: (n: number) => string = String): [string, string][] {
  const out: [string, string][] = [];
  if (num(d.h)) out.push(['Homes', `About ${count(d.h)} houses, counted from mapped buildings`]);
  if (num(d.l)) out.push(['Lots', `${count(d.l)} lots on the county's plat`]);
  if (num(d.b)) out.push(['Buildings', `About ${count(d.b)} buildings, counted from mapped buildings`]);
  return out;
}

export interface Box { x: number; y: number; w: number; h: number }
/** The name under a point, nearest its middle. A finger gets a taller and wider target than a mouse. */
export function pick<T extends Box>(boxes: T[], x: number, y: number, coarse: boolean): T | null {
  let best: T | null = null, near = Infinity;
  for (const b of boxes) {
    const w = coarse ? Math.max(48, b.w + 12) : b.w + 4, h = coarse ? Math.max(40, b.h) : b.h, dx = Math.abs(x - b.x), dy = Math.abs(y - b.y);
    if (dx <= w / 2 && dy <= h / 2 && Math.hypot(dx, dy) < near) { best = b; near = Math.hypot(dx, dy); }
  }
  return best;
}

type Point = Detail & { n: string; x: number; z: number };
export class Communities {
  private files = new Map<string, Promise<any>>();
  constructor(private base: string, private get: (url: string) => Promise<any> = async (u) => { const r = await fetch(u); if (!r.ok) throw new Error(String(r.status)); return r.json(); }) {}
  private file(name: string): Promise<any> {
    let f = this.files.get(name);
    if (!f) this.files.set(name, (f = this.get(`${this.base}/${name}.json`).catch(() => { this.files.delete(name); return null; })));
    return f;
  }
  async detail(name: string, x: number, z: number, ref?: [string, string]): Promise<Detail | null> {
    if (ref) return (await this.file(`d/${ref[0]}`))?.[ref[1]] ?? null;
    const l: Point[] = (await this.file('d/places')) ?? [];
    return l.filter((p) => p.n === name && Math.hypot(p.x - x, p.z - z) < 300)[0] ?? null;
  }
  async index(): Promise<Entry[]> { return (await this.file('index')) ?? []; }
}
