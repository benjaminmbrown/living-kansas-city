/**
 * Layer sets: which layers are on and highlighted, kept under a name a visitor gives, in this browser only. A link can carry one to
 * someone else (?layers=a.b.c&hi=a); opening it does not touch what they have saved.
 */
export interface LayerSet { n: string; on: string[]; hi: string[] }
type L = { id: string; on: boolean; hi?: boolean };
export const MOST_SETS = 24, NAME_MOST = 40;
export const setOf = (n: string, ls: readonly L[]): LayerSet => ({ n: n.trim().replace(/\s+/g, ' ').slice(0, NAME_MOST), on: ls.filter((l) => l.on).map((l) => l.id), hi: ls.filter((l) => l.hi).map((l) => l.id) });
/** Layers a set does not name go off, also ones added to the map since. */
export function useSet(s: Pick<LayerSet, 'on' | 'hi'>, ls: readonly L[]) { const on = new Set(s.on), hi = new Set(s.hi); for (const l of ls) { l.on = on.has(l.id); l.hi = hi.has(l.id); } }
/** With a set kept: one of the same name is replaced where it stands. The oldest goes when there are too many. */
export function keepSet(sets: readonly LayerSet[], s: LayerSet): LayerSet[] { const i = sets.findIndex((x) => x.n.toLowerCase() === s.n.toLowerCase()); return i < 0 ? [...sets, s].slice(-MOST_SETS) : sets.map((x, j) => (j === i ? s : x)); }
/** What the browser had stored, without anything that is not a set. */
export const readSets = (v: unknown): LayerSet[] => (Array.isArray(v) ? v.filter((s) => s && typeof s.n === 'string' && s.n && [s.on, s.hi].every((a) => Array.isArray(a) && a.every((x) => typeof x === 'string'))) : []);
/** The part of a link that carries a set. "-" stands for no layers at all. */
export const setQuery = (s: Pick<LayerSet, 'on' | 'hi'>) => `layers=${s.on.map(encodeURIComponent).join('.') || '-'}${s.hi.length ? `&hi=${s.hi.map(encodeURIComponent).join('.')}` : ''}`;
export function setFrom(search: string): Pick<LayerSet, 'on' | 'hi'> | null {
  const q = new URLSearchParams(search), ids = (k: string) => (q.get(k) ?? '').slice(0, 8000).split('.').filter((x) => /^[\w-]{1,60}$/.test(x) && x !== '-'); return q.get('layers') ? { on: ids('layers'), hi: ids('hi') } : null;
}
