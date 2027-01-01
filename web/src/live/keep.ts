import type { Entity } from '../../../shared/model.ts';

/** One source's places as they were last received: what the server called that state, and when this browser got it. */
export interface Kept { source: string; sum: string; saved: number; /** its places as JSON: to read thousands of objects from a browser's database takes a phone longer than to fetch them anew, to read text takes next to nothing */ text: string }
/** Where places are kept between visits. Nothing in it is ever shown before the server has said that it still holds. */
export interface Keep { /** what there is, by source */ sums(): Promise<Record<string, string>>; get(sources: string[]): Promise<(Kept | null)[]>; put(rows: Kept[], /** sources there still are; the others are thrown out */ all: string[]): Promise<void> }

const done = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
/** A browser may refuse storage, or keep a page waiting for it: then everything comes from the server, as on a first visit. */
const within = <T>(p: Promise<T>, ms: number) => Promise.race([p, new Promise<never>((_, no) => setTimeout(() => no(new Error('storage is slow')), ms))]);

/** Places in the browser's own database (IndexedDB): public city data, the same for everyone, and nothing about the visitor. */
export class Shelf implements Keep {
  private opening: Promise<IDBDatabase> | null = null;
  /** `city` and `shape` are part of the name, so that a change of the format starts with an empty shelf */
  constructor(private city: string, private shape = 1) {}
  private open() {
    return (this.opening ??= new Promise<IDBDatabase>((ok, no) => {
      const r = indexedDB.open(`living-${this.city}-${this.shape}`, 1); r.onupgradeneeded = () => { r.result.createObjectStore('lists', { keyPath: 'source' }); r.result.createObjectStore('sums', { keyPath: 'source' }); };
      r.onsuccess = () => { r.result.onversionchange = () => r.result.close(); ok(r.result); }; r.onerror = () => no(r.error); r.onblocked = () => no(new Error('storage is blocked'));
    }));
  }
  /** The names of the states alone, without reading megabytes of places for them. */
  async sums() { const db = await within(this.open(), 1500), all: { source: string; sum: string }[] = await within(done(db.transaction('sums').objectStore('sums').getAll()), 1500); return Object.fromEntries(all.map((x) => [x.source, x.sum])); }
  async get(sources: string[]) { const db = await this.open(), o = db.transaction('lists').objectStore('lists'); return within(Promise.all(sources.map((s) => done(o.get(s) as IDBRequest<Kept | undefined>).then((k) => k ?? null))), 5000); }
  async put(rows: Kept[], all: string[]) {
    const db = await this.open(), t = db.transaction(['lists', 'sums'], 'readwrite'), lists = t.objectStore('lists'), sums = t.objectStore('sums'), end = new Promise<void>((ok, no) => { t.oncomplete = () => ok(); t.onerror = t.onabort = () => no(t.error); });
    for (const r of rows) { lists.put(r); sums.put({ source: r.source, sum: r.sum, saved: r.saved }); } const keys = sums.getAllKeys(); keys.onsuccess = () => { for (const k of keys.result) if (!all.includes(String(k))) { lists.delete(k); sums.delete(k); } }; await end;
  }
}
/** What was asked for, put together from the answer and the shelf. Null when the shelf does not have what the server counted on. */
export async function together(d: { up?: Entity[]; same?: string[]; sums?: Record<string, string> }, keep: Keep): Promise<Entity[] | null> {
  let since = performance.now(); const up = d.up ?? []; if (!d.same?.length) return up; const kept = await keep.get(d.same), out = [up];
  for (let i = 0; i < kept.length; i++) { const k = kept[i]; if (!k || k.sum !== d.sums?.[d.same[i]]) return null; out.push(JSON.parse(k.text)); if (performance.now() - since > 40) { /* thousands of places: a picture in between */ await new Promise((r) => setTimeout(r, 0)); since = performance.now(); } } return out.flat();
}
