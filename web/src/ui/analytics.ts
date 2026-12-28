import { CITY } from '../../../shared/city.ts';
import { h } from './dom.ts';
import { flush, plainUrl } from './actions.ts';

/**
 * Visit analytics, when a city turns them on in city.json ("analytics"). Off by default, and nothing here runs without it.
 *
 * - Umami is cookieless and records no personal data, so it loads straight away. It counts visits, and which features are used
 *   (see actions.ts and counted.ts).
 * - Neither is told what a shared link opens or where its camera is: the address and title they get are the plain page's.
 * - Google Analytics 4 sets cookies, so it is not even requested until the visitor accepts. Reject, or no answer yet, means no
 *   request to Google at all. A browser sending Global Privacy Control counts as a rejection and is not asked.
 *   Google signals and ad personalisation stay off.
 * The choice is kept in this browser (localStorage "lb.consent"), and "Privacy choices" in About asks again.
 */
const A = CITY.analytics, KEY = 'lb.consent';
type Choice = 'granted' | 'denied';
const gpc = () => (navigator as any).globalPrivacyControl === true;
const saved = (): Choice | null => { try { const v = localStorage.getItem(KEY); return v === 'granted' || v === 'denied' ? v : null; } catch { return null; } };
const save = (c: Choice) => { try { localStorage.setItem(KEY, c); } catch { /* private mode: ask again next visit */ } };
let gaOn = false;

function script(src: string, attrs: Record<string, string> = {}, ready?: () => void) {
  const s = document.createElement('script'); s.src = src; s.defer = true; s.async = true;
  for (const [k, v] of Object.entries(attrs)) s.setAttribute(k, v); if (ready) s.onload = ready; document.head.append(s);
}

function startGA() {
  if (gaOn || !A?.ga4) return; gaOn = true;
  const w = window as any; w.dataLayer = w.dataLayer || []; w.gtag = function () { w.dataLayer.push(arguments); };
  w.gtag('js', new Date()); w.gtag('config', A.ga4, { page_location: location.origin + plainUrl(location.href, location.href), page_title: CITY.title, allow_google_signals: false, allow_ad_personalization_signals: false });
  script(`https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(A.ga4)}`);
}

/** Whether to show the consent card: only when GA4 is on, the browser sends no GPC, and the visitor has not chosen. */
export const needsConsent = () => !!A?.ga4 && !gpc() && saved() === null;

let begun = false;
export function startAnalytics() {
  if (!A || begun || /^(localhost|127\.|\[::1\])/.test(location.hostname)) return; begun = true; // a preview on one's own computer is not a visit
  if (A.umami) {
    (window as any).lbPlain = (_type: string, p: any) => ({ ...p, title: CITY.title, url: plainUrl(p.url ?? location.href, location.href), referrer: p.referrer ? plainUrl(p.referrer, location.href) : p.referrer });
    script(A.umami.script, { 'data-website-id': A.umami.website, 'data-exclude-hash': 'true', 'data-before-send': 'lbPlain' }, flush); // the map keeps its camera in the URL hash: do not count each move as a page
  }
  if (A.ga4 && !gpc() && saved() === 'granted') startGA();
}

/** The consent card. `force` shows it even after a choice (from "Privacy choices"). */
export function consentCard(root: HTMLElement, force = false) {
  if (!A?.ga4 || (!force && !needsConsent())) return;
  root.querySelector('.consent')?.remove();
  const done = (c: Choice) => { save(c); card.remove(); if (c === 'granted') startGA(); else if (gaOn) location.reload(); };
  const card = h('section', { class: 'consent', role: 'dialog', 'aria-label': 'Privacy choices' },
    h('p', {}, gpc() ? 'Your browser asks sites not to share or sell your data (Global Privacy Control), so Google Analytics stays off.' : 'May we use Google Analytics to see how the map is used? It sets cookies. Our own counter (Umami) uses no cookies and runs either way.'),
    h('p', { class: 'acts' },
      gpc() ? null : h('button', { class: 'pri', onclick: () => done('granted') }, 'Accept'),
      h('button', { onclick: () => done('denied') }, gpc() ? 'OK' : 'Reject'),
      CITY.text?.privacy ? h('a', { href: CITY.text.privacy, target: '_blank', rel: 'noopener noreferrer' }, 'Privacy policy') : null));
  root.append(card);
}
