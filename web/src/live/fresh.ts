/**
 * A page left open keeps running the program it started with, while the server may already send things that program has no layer
 * for. Every build names its script anew, so asking for the page again says whether a newer one is out.
 */
export const script = (html: string) => /<script[^>]*\ssrc="([^"]*\/assets\/[^"]+\.js)"/.exec(html)?.[1];

/** True when the site now serves another script than `mine`. False when that can't be told: no answer, or a development page. */
export async function outdated(mine: string | undefined, get: () => Promise<string> = async () => { const r = await fetch('/', { cache: 'no-cache' }); return r.ok ? r.text() : ''; }) {
  if (!mine) return false; try { const now = script(await get()); return !!now && now !== mine; } catch { return false; }
}
