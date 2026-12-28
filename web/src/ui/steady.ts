/**
 * Notices when the last page of this tab was cut off: a phone that ran out of memory takes the page away without the goodbye
 * (`pagehide`) that closing, reloading or following a link gives. The next page can then start lighter, not break the same way.
 * A page put in the background may be thrown out by the phone at any time, so only one that is being looked at counts.
 */
const KEY = 'lb.here';
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
export function cutOff(store: () => Store, page: Pick<Window, 'addEventListener'>, doc: Pick<Document, 'addEventListener' | 'hidden'>): boolean {
  const here = (on: boolean) => { try { if (on) store().setItem(KEY, '1'); else store().removeItem(KEY); } catch { /* private mode: no memory of it */ } };
  let was = false; try { was = store().getItem(KEY) === '1'; } catch { /* as above */ }
  here(!doc.hidden); page.addEventListener('pagehide', () => here(false)); page.addEventListener('pageshow', () => here(!doc.hidden)); doc.addEventListener('visibilitychange', () => here(!doc.hidden));
  return was;
}
