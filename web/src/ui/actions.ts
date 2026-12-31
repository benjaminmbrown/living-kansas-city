/**
 * Counts which features are used, in the city's own Umami (city.json "analytics"). Without Umami nothing is sent.
 *
 * Say what was used, not what it was about: no names of people, no addresses, no positions. An event and each word it may use has
 * to be in the list in counted.ts, or it is not sent. Two things say more, only where city.json allows them and the privacy page
 * says so: which public places are opened, and the words of a search that found nothing (see `PUBLIC` and `missed`). A browser that sends Global
 * Privacy Control is not counted.
 */
import { allowed } from './counted.ts';
export type Facts = Record<string, string | number | boolean>;
type Umami = { track: (name: string, data?: Facts) => unknown };
const waiting: [string, Facts][] = [], sent = new Map<string, number>(), told: ((name: string) => void)[] = [];
/** how often one event, or one control, may be counted on one page, so that a busy one never crowds out the rest */
const MOST = 100;
/** Hear of each event as it is counted. */
export const onTrack = (f: (name: string) => void) => { told.push(f); };

export function track(name: string, data: Facts = {}) {
  if (typeof window === 'undefined' || (navigator as any).globalPrivacyControl === true) return; const d = allowed(name, data); if (!d) return;
  const key = `${name} ${d.control ?? ''}`, n = (sent.get(key) ?? 0) + 1; sent.set(key, n); if (n > MOST) { if (n === MOST + 1 && name !== 'enough') track('enough', { of: name }); return; }
  try { const u = (window as any).umami as Umami | undefined; if (u) void u.track(name, d); else waiting.push([name, d]); for (const f of told) f(name); } catch { /* counting must never break the map */ }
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
