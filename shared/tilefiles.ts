/**
 * The files every visitor needs before the city can be drawn, and where they are. The page asks for them by these
 * addresses, and the server names the same ones in the page itself (early()), so the browser can start on them while the
 * code is still arriving. An address that differs by one character would be fetched twice, so both sides ask here.
 */
export interface TilesMeta { v?: string; built?: string }
export const tilesVersion = (m: TilesMeta) => m.v ?? m.built;
export const listFile = (version: unknown) => '/city/meta.json?v=' + version;
export const heightFile = (version: unknown) => '/city/height.bin?v=' + version;
/** the same ground, rough and small, made by the server (heights.ts); a page that was not told of it takes the full one */
export const roughFile = (version: unknown) => '/city/rough.bin?v=' + version;
export const shoreFile = (version: unknown) => '/city/shore.bin?v=' + version;

/**
 * The tile list. The page is always fresh and names the list by version, so a CDN may keep that copy. Should the copy be
 * of another bake (the server changed hands in between), or the page name none, ask by the minute instead: a CDN in front
 * may hold the plain address for hours whatever the server says.
 */
export async function tileList<T extends TilesMeta>(announced: string | null | undefined, get: (url: string, init?: RequestInit) => Promise<Response>, now = Date.now()): Promise<T> {
  if (announced) try { const r = await get(announced); if (r.ok) { const m = (await r.json()) as T; if (listFile(tilesVersion(m)) === announced) return m; } } catch { /* ask the other way */ }
  return (await get(`/city/meta.json?t=${Math.floor(now / 60000)}`, { cache: 'no-cache' })).json() as Promise<T>;
}

/** The page with those files announced at the end of its head: after the code and the styles, which come first. */
export function early(html: string, version: string | undefined, rough = false): string {
  if (!version) return html;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  // crossorigin, though the files are our own: without it the browser does not match the preload to the page's fetch()
  const links = [listFile(version), (rough ? roughFile : heightFile)(version), shoreFile(version)].map((u) => `<link rel="preload" as="fetch" crossorigin href="${esc(u)}">`).join('\n');
  return html.replace('</head>', () => links + '\n</head>');
}
