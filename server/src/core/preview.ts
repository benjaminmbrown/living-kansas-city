const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
/** A shared link to one map item (?item=<id>) gets that item's name in its preview; anything else gets the site's own. */
export function previewFor(html: string, item: { title: string; text: string; url: string; image?: string; alt?: string } | null): string {
  if (!item) return html;
  const set = (attr: string, key: string, v: string) => { html = html.replace(new RegExp(`(<meta ${attr}="${key}" content=")[^"]*(")`), `$1${esc(v)}$2`); };
  for (const [a, k] of [['property', 'og:title'], ['name', 'twitter:title']]) set(a, k, item.title);
  for (const [a, k] of [['property', 'og:description'], ['name', 'twitter:description'], ['name', 'description']]) set(a, k, item.text);
  set('property', 'og:url', item.url);
  // the item's own picture when it has one; the site picture's fixed 1200x630 size no longer applies, so it is dropped
  if (item.image) { for (const [a, k] of [['property', 'og:image'], ['name', 'twitter:image']]) set(a, k, item.image); for (const [a, k] of [['property', 'og:image:alt'], ['name', 'twitter:image:alt']]) set(a, k, item.alt ?? item.title); html = html.replace(/<meta property="og:image:width" content="[^"]*">\s*/, '').replace(/<meta property="og:image:height" content="[^"]*">\s*/, ''); }
  return html;
}
