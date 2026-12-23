/**
 * The two files every visitor needs before the city can be drawn, and where they are. The page asks for them by these
 * addresses, and the server names the same ones in the page itself (early()), so the browser can start on them while the
 * code is still arriving. An address that differs by one character would be fetched twice, so both sides ask here.
 */
export interface TilesMeta { v?: string; built?: string }
export const tilesVersion = (m: TilesMeta) => m.v ?? m.built;
export const heightFile = (version: unknown) => '/city/height.bin?v=' + version;
export const shoreFile = (version: unknown) => '/city/shore.bin?v=' + version;

/** The page with those files announced at the end of its head: after the code and the styles, which come first. */
export function early(html: string, version: string | undefined): string {
  if (!version) return html;
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  // crossorigin, though the files are our own: without it the browser does not match the preload to the page's fetch()
  const links = [heightFile(version), shoreFile(version)].map((u) => `<link rel="preload" as="fetch" crossorigin href="${esc(u)}">`).join('\n');
  return html.replace('</head>', () => links + '\n</head>');
}
