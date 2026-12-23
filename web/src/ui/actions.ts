/**
 * Counts which features are used, in the city's own Umami (city.json "analytics"). Without Umami nothing is sent.
 *
 * Say what was used, never what it was about: no search words, no names or addresses, no positions. A value may only be a
 * fixed word of the page's own (a panel, a layer id, a kind of thing), which is what `clean` enforces. The privacy page
 * promises this. A browser that sends Global Privacy Control is not counted.
 */
export type Facts = Record<string, string | number | boolean>;
type Umami = { track: (name: string, data?: Facts) => unknown };
const waiting: [string, Facts][] = []; let sent = 0;
const MAX = 300;

/** Only short plain words, numbers and yes or no: a name, a sentence, an address or a coordinate does not pass. */
export function clean(d: Facts): Facts {
  const out: Facts = {};
  for (const [k, v] of Object.entries(d)) if (typeof v === 'boolean' || (typeof v === 'number' && Number.isInteger(v) && Math.abs(v) < 1000) || (typeof v === 'string' && /^(\d{3}|[A-Za-z][\w-]{0,39})$/.test(v))) out[k] = v;
  return out;
}

export function track(name: string, data: Facts = {}) {
  if (typeof window === 'undefined' || (navigator as any).globalPrivacyControl === true || sent >= MAX) return; sent++;
  const u = (window as any).umami as Umami | undefined, d = clean(data);
  try { if (u) void u.track(name, d); else waiting.push([name, d]); } catch { /* counting must never break the map */ }
}
/** Umami's script has arrived: send what happened before it did. */
export function flush() { for (const [n, d] of waiting.splice(0)) try { void (window as any).umami?.track(n, d); } catch { /* as above */ } }

/** The page's address without what a shared link adds to it: the item it opens and where the camera is. */
export function plainUrl(url: string, own: string): string {
  try { const u = new URL(url, own); if (u.origin !== new URL(own).origin) return url; u.hash = ''; u.searchParams.delete('item'); u.searchParams.delete('v'); return u.pathname + u.search; } catch { return ''; }
}

export interface LayerState { id: string; on: boolean; hi?: boolean }
export const layerState = (ls: readonly LayerState[]) => new Map(ls.map((l) => [l.id, [l.on, !!l.hi] as const]));
/** What a visitor just did to the layers. Many at once (a whole category, or all) is one action, not one for each. */
export function layerActions(was: ReturnType<typeof layerState>, ls: readonly LayerState[]): [string, Facts][] {
  const out: [string, Facts][] = [], on = ls.filter((l) => was.has(l.id) && was.get(l.id)![0] !== l.on), hi = ls.filter((l) => was.has(l.id) && was.get(l.id)![1] !== !!l.hi);
  // highlighting a hidden layer also shows it: that is one action, the highlight
  const shown = on.filter((l) => !(l.on && hi.includes(l) && l.hi));
  if (shown.length === 1) out.push(['layer', { layer: shown[0].id, on: shown[0].on }]); else if (shown.length) out.push(['layers', { count: shown.length, on: shown[0].on }]);
  if (hi.length === 1) out.push(['highlight', { layer: hi[0].id, on: !!hi[0].hi }]); else if (hi.length) out.push(['highlights', { count: hi.length, on: !!hi[0].hi }]);
  return out;
}
