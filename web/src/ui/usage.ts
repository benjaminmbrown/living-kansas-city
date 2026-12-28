/**
 * Counts the use of the page's own controls, from one place: whatever carries `data-use="control"` or `"control:choice"`, and
 * every link that leads out. Only real presses and releases count, never what the page does by itself. See counted.ts for the
 * words, actions.ts for the promise.
 */
import { areaOf, partOfDay, seasonOfDay } from './counted.ts';
import { track, type Facts } from './actions.ts';

/** What a control says when it is used. A box also says whether it went on, and a slider which part of its range it was left in. */
export function useOf(el: HTMLElement, card?: string): Facts | null {
  const [control, choice] = (el.dataset.use ?? '').split(':'), area = areaOf(control); if (!area) return null;
  const i = el as HTMLInputElement, slid = control === 'light-hour' ? partOfDay(+i.value) : control === 'day-of-year' ? seasonOfDay(+i.value) : null, pick = slid ?? choice;
  return { area, control, ...(pick ? { choice: `${control}-${pick}` } : {}), ...(i.type === 'checkbox' ? { on: i.checked } : {}), ...(area === 'card' && card ? { card } : {}) };
}
/** Where a link leads, as a fixed word. Its address stays here. */
export function linkOf(a: HTMLAnchorElement, own: string): string | null {
  let u: URL; try { u = new URL(a.href, own); } catch { return null; } if (!/^https?:$/.test(u.protocol) || u.origin === new URL(own).origin) return null;
  const said = (a.textContent ?? '').trim();
  return a.closest('.feat') ? 'featured' : a.closest('.mast,.foot') ? 'maker' : /(^|\.)wikipedia\.org$/.test(u.hostname) ? 'wikipedia' : a.closest('figure') || /photo/i.test(said) ? 'photo' : u.hostname === 'github.com' ? 'project'
    : a.closest('.panel') && (said === 'Website' || said === 'More' || said === u.hostname.replace(/^www\./, '')) ? 'website' : a.closest('.credits,.prov,.note') ? 'credit' : said === 'Source' || said === 'Documentation' ? 'source' : 'other';
}
const areaAt = (e: Element) => (e.closest('.panel') ? 'card' : e.closest('.feat') ? 'feature' : e.closest('.mast,.foot') ? 'title' : /\bd-(\w+)/.exec(e.closest('.drawer')?.className ?? '')?.[1] ?? 'other');

export function watchUse(root: Document = document) {
  const card = () => root.querySelector<HTMLElement>('.panel:not([hidden])')?.dataset.kind;
  const seen = (e: Event) => {
    if (!e.isTrusted || !(e.target instanceof Element)) return;
    const el = e.target.closest<HTMLElement>('[data-use]'), box = el instanceof HTMLInputElement || el instanceof HTMLSelectElement, own = el instanceof HTMLInputElement && el.classList.contains('ga'); // a group's box undoes its own tick, so it never changes
    if (el && (box && !own ? e.type === 'change' : e.type === 'click')) { const f = useOf(el, card()); if (f) { if (own) delete f.on; track('use', f); } }
    if (e.type === 'change') return;
    const a = e.target.closest<HTMLAnchorElement>('a[href]'), to = a && linkOf(a, location.href); if (a && to) { const k = areaAt(a) === 'card' ? card() : undefined; track('link', { to, area: areaAt(a), ...(k ? { card: k } : {}) }); }
  };
  root.addEventListener('click', seen, true); root.addEventListener('change', seen, true); root.addEventListener('auxclick', (e) => { if ((e as MouseEvent).button === 1) seen(e); }, true);
}
