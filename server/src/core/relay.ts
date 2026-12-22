import type { Entity } from '../../../shared/model.ts';

/** What the image relay may fetch: only addresses live data already references. */
export function relayList(entities: Iterable<Entity>, radar: any, clouds: any) {
  const set = new Set<string>(), prefix: string[] = [];
  for (const e of entities) if (typeof e.props.image === 'string') set.add(e.props.image);
  if (radar) { if (radar.url) set.add(radar.url); for (const f of radar.frames ?? []) if (f.url) set.add(f.url); for (const u of [radar.template, radar.url, ...(radar.frames ?? []).map((f: any) => f.url)]) { const i = typeof u === 'string' ? u.indexOf('{') : -1; if (i > 12) prefix.push(u.slice(0, i)); } }
  if (typeof clouds?.url === 'string') set.add(clouds.url); // the one picture, never a prefix
  return (url: string) => url.startsWith('https://') && (set.has(url) || prefix.some((p) => url.startsWith(p) && !url.includes('..')));
}
