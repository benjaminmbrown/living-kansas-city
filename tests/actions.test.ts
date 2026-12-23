import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clean, layerActions, layerState, plainUrl } from '../web/src/ui/actions.ts';

/** The privacy page promises that actions are counted without what they were about. These fail if that stops being true. */
describe('counting actions', () => {
  const got: any[] = [];
  beforeEach(() => { got.length = 0; vi.resetModules(); });
  afterEach(() => vi.unstubAllGlobals());
  const page = (gpc: boolean, ready = true) => { vi.stubGlobal('window', ready ? { umami: { track: (...a: any[]) => got.push(a) } } : {}); vi.stubGlobal('navigator', { globalPrivacyControl: gpc }); };

  it('drops names, addresses, sentences and positions, and keeps fixed words', () => {
    expect(clean({ a: '1200 Main St', b: 'Union Station', c: '39.0997,-94.5786', d: 39.0997, e: '', f: 'x'.repeat(60) })).toEqual({});
    expect(clean({ panel: 'layers', layer: 'disc-golf', on: false, stop: 3 })).toEqual({ panel: 'layers', layer: 'disc-golf', on: false, stop: 3 });
    expect(clean({ layer: '311' })).toEqual({ layer: '311' });
  });
  it('sends an action, but nothing from a browser with Global Privacy Control', async () => {
    const { track } = await import('../web/src/ui/actions.ts');
    page(false); track('open', { panel: 'layers' }); expect(got).toEqual([['open', { panel: 'layers' }]]);
    page(true); track('open', { panel: 'time' }); expect(got).toHaveLength(1);
  });
  it('keeps what happened before the counter loaded, and sends it once', async () => {
    const { track, flush } = await import('../web/src/ui/actions.ts');
    page(false, false); track('search'); page(false); flush(); flush(); expect(got).toEqual([['search', {}]]);
  });
  it('takes the item and the camera out of a shared link, and keeps a campaign tag', () => {
    const own = 'https://map.example/?item=venue:9&v=1,2,3,4,5&utm_source=x#1,2,3,4,5';
    expect(plainUrl(own, own)).toBe('/?utm_source=x');
    expect(plainUrl('https://other.example/a?v=1', own)).toBe('https://other.example/a?v=1');
  });
  it('counts a whole category as one action, and a highlight that also shows its layer as one', () => {
    const L = (on: boolean, hi = false) => ['a', 'b', 'c'].map((id) => ({ id, on, hi })), was = layerState(L(false));
    expect(layerActions(was, L(false))).toEqual([]);
    expect(layerActions(was, L(true))).toEqual([['layers', { count: 3, on: true }]]);
    expect(layerActions(was, [{ id: 'a', on: true }, { id: 'b', on: false }, { id: 'c', on: false }])).toEqual([['layer', { layer: 'a', on: true }]]);
    expect(layerActions(was, [{ id: 'a', on: true, hi: true }, { id: 'b', on: false }, { id: 'c', on: false }])).toEqual([['highlight', { layer: 'a', on: true }]]);
  });
});
