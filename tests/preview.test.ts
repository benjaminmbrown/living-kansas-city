import { describe, expect, it } from 'vitest';
import { previewFor } from '../server/src/core/preview.ts';

/** A shared link to one map item must preview as that item, and nothing from the item may break out of the meta tag. */
const PAGE = '<meta name="description" content="site"><meta property="og:title" content="Site"><meta property="og:description" content="site"><meta property="og:url" content="https://x/"><meta name="twitter:title" content="Site"><meta name="twitter:description" content="site">';
describe('item link previews', () => {
  it('puts the item in the title, description and url', () => {
    const out = previewFor(PAGE, { title: 'WHB 810 AM · Living Kansas City', text: 'Kansas City, MO. On the live map.', url: 'https://x/?item=kc-radio%3AWHB' });
    expect(out).toContain('og:title" content="WHB 810 AM · Living Kansas City"'); expect(out).toContain('twitter:title" content="WHB 810 AM'); expect(out).toContain('og:url" content="https://x/?item=kc-radio%3AWHB"');
    expect(out).toContain('name="description" content="Kansas City, MO.');
  });
  it('escapes quotes and angle brackets from item names', () => {
    const out = previewFor(PAGE, { title: '"><script>alert(1)</script>', text: 'a', url: 'https://x/' });
    expect(out).not.toContain('<script>'); expect(out).toContain('&quot;&gt;&lt;script&gt;');
  });
  it('leaves the page alone without an item', () => { expect(previewFor(PAGE, null)).toBe(PAGE); });
});

describe('item preview image', () => {
  const SITE = '<meta property="og:image" content="https://x/media/social.jpg">\n<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="Site"><meta name="twitter:image" content="https://x/media/social.jpg"><meta name="twitter:image:alt" content="Site"><meta property="og:title" content="Site"><meta property="og:url" content="https://x/">';
  it("uses the item's own picture and drops the site picture's fixed size", () => {
    const out = previewFor(SITE, { title: 'Oyster mushroom', text: 'Fungus', url: 'https://x/?item=a', image: 'https://x/api/img?u=https%3A%2F%2Fa.example%2Fp.jpg' });
    expect(out).toContain('og:image" content="https://x/api/img?u=https%3A%2F%2Fa.example%2Fp.jpg"'); expect(out).toContain('twitter:image" content="https://x/api/img');
    expect(out).not.toContain('og:image:width'); expect(out).toContain('og:image:alt" content="Oyster mushroom"');
  });
  it('keeps the site picture and its size when the item has none', () => {
    const out = previewFor(SITE, { title: 'WHB', text: 'Radio', url: 'https://x/?item=b' });
    expect(out).toContain('og:image" content="https://x/media/social.jpg"'); expect(out).toContain('og:image:width');
  });
});
