import { describe, expect, it } from 'vitest';
import { early, heightFile, listFile, roughFile, shoreFile, tileList, tilesVersion } from '../shared/tilefiles.ts';

const page = '<html><head><script type="module" src="/a.js"></script></head><body></head-like></body></html>';
const links = (html: string) => [...html.matchAll(/<link rel="preload" as="fetch" crossorigin href="([^"]+)">/g)].map((m) => m[1].replaceAll('&amp;', '&'));

describe('files announced in the page', () => {
  it('are the very addresses the city asks for, or they would be downloaded twice', () => {
    for (const m of [{ v: '41c2ec8dcb', built: 'x' }, { built: '2026-12-23T07:34:00+00:00' }, { v: 'a&b' }]) {
      const v = tilesVersion(m)!; expect(links(early(page, v))).toEqual([listFile(v), heightFile(v), shoreFile(v)]);
    }
  });
  it('name the rough ground in place of the full one where the server has it, never both', () => expect(links(early(page, 'x', true))).toEqual([listFile('x'), roughFile('x'), shoreFile('x')]));
  it('follow the tiles: new tiles, new addresses', () => expect(links(early(page, 'one'))).not.toEqual(links(early(page, 'two'))));
  it('come after the code in the head, so the code is asked for first', () => {
    const html = early(page, 'x'); expect(html.indexOf('/a.js')).toBeLessThan(html.indexOf('height.bin')); expect(html.indexOf('shore.bin')).toBeLessThan(html.indexOf('</head>'));
  });
  it('are left out when the tiles have no version, rather than announcing a file nobody asks for', () => expect(early(page, tilesVersion({}))).toBe(page));
});

describe('the tile list', () => {
  const now = 120 * 60000, fresh = '/city/meta.json?t=120';
  const server = (files: Record<string, unknown>) => { const asked: string[] = []; return { asked, get: async (u: string) => { asked.push(u); return u in files ? new Response(JSON.stringify(files[u])) : new Response('not found', { status: 404 }); } }; };
  it('is the one the page announced, asked for once', async () => {
    const s = server({ [listFile('b')]: { v: 'b' }, [fresh]: { v: 'b' } });
    expect(await tileList(listFile('b'), s.get, now)).toEqual({ v: 'b' }); expect(s.asked).toEqual([listFile('b')]);
  });
  it('is asked for again when a CDN kept the list of another bake under that name, or the map would load the wrong tiles', async () => {
    const s = server({ [listFile('b')]: { v: 'a' }, [fresh]: { v: 'b' } });
    expect(await tileList(listFile('b'), s.get, now)).toEqual({ v: 'b' });
  });
  it('is still found when the announced copy is missing or the page announces none', async () => {
    const s = server({ [fresh]: { v: 'b' } });
    expect(await tileList(listFile('b'), s.get, now)).toEqual({ v: 'b' }); expect(await tileList(undefined, s.get, now)).toEqual({ v: 'b' });
  });
});
