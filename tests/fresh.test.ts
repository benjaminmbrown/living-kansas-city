import { describe, expect, it } from 'vitest';
import { outdated, script } from '../web/src/live/fresh.ts';
import { homeLayer } from '../web/src/live/layers.ts';

/** A page open across an update kept its old layers and filed the new sports courts under "Satellites & radio". */
const page = (s: string) => `<html><head><script type="application/ld+json">{}</script><script type="module" crossorigin src="${s}"></script></head></html>`;
describe('an open page after an update', () => {
  it('knows when the site serves a newer script', async () => {
    const mine = script(page('/assets/index-AAA.js')); expect(mine).toBe('/assets/index-AAA.js');
    expect(await outdated(mine, async () => page('/assets/index-BBB.js'))).toBe(true);
    expect(await outdated(mine, async () => page('/assets/index-AAA.js'))).toBe(false);
  });
  it('says nothing when it cannot tell', async () => {
    expect(await outdated('/assets/a.js', async () => { throw new Error('offline'); })).toBe(false);
    expect(await outdated('/assets/a.js', async () => '<h1>502 Bad Gateway</h1>')).toBe(false);
    expect(await outdated(script('<script type="module" src="/src/main.ts"></script>'), async () => page('/assets/b.js'))).toBe(false);
  });
  it('never files a place under the catch-all when the place names a layer of its own', () => {
    const e = (props: object) => ({ id: 'x', kind: 'place', source: 'someone-new', props }) as any;
    expect(homeLayer(e({ layer: 'curling' }))).toBeUndefined(); expect(homeLayer(e({}))?.id).toBe('infra');
  });
});
