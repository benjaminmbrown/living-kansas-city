import type { Official } from '../../../shared/city.ts';

/** The official records to point to for what is typed in the filter of the layers. Nothing is shown until someone looks for it, and nothing of the records is on the map. */
export function official(all: Official[] | undefined, q: string): Official[] { const t = q.toLowerCase().trim(); return t.length < 4 ? [] : (all ?? []).filter((o) => [o.name, ...o.words].some((w) => w.toLowerCase().split(/\s+/).some((x) => x.startsWith(t)) || w.toLowerCase().includes(t))); }
