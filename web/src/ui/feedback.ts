import './feedback.css';
import { CITY } from '../../../shared/city.ts';
import { h } from './dom.ts';
import { track } from './actions.ts';

/**
 * The feedback form, when city.json has "feedback" and the server says it is set up for it. Until both are true there is no
 * button, no form and no request to Cloudflare; its script is fetched only when a visitor opens the form.
 *
 * It is a modal <dialog>, apart from the card and the drawer, which are redrawn under it. The browser keeps the focus inside,
 * closes it on Escape and puts the focus back where it was.
 */
export interface Item { t: 'entity' | 'event' | 'obs' | 'building' | 'place'; id: string; name: string }
export interface Context { about: Item | null; view: string; tier: string }
const MAX = 2000, KINDS = [['bug', 'Bug'], ['suggestion', 'Feature or suggestion'], ['data', 'Wrong data'], ['other', 'Other']] as const;
const API = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let on = false;
/** what was typed and not sent, so that closing the form by accident loses nothing */
let draft = { text: '', email: '' };

/** Ask the server once whether feedback is open here. */
export async function learnFeedback(): Promise<boolean> {
  if (!CITY.feedback) return false;
  try { const r = await fetch('/api/feedback'); on = r.ok && (await r.json()).on === true; } catch { on = false; }
  return on;
}
/** A line with the button that opens the form, or null while feedback is off. */
export function feedbackButton(label: string, context: () => Context): HTMLElement | null {
  return on ? h('p', { class: 'fbk' }, h('button', { class: 'lk', 'aria-haspopup': 'dialog', onclick: () => open(label, context()) }, label)) : null;
}

let loading: Promise<any> | null = null;
function turnstile(): Promise<any> {
  return (loading ??= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = API; s.async = true;
    s.onload = () => ((window as any).turnstile ? ok((window as any).turnstile) : no(new Error('blocked'))); s.onerror = () => no(new Error('blocked'));
    document.head.append(s);
  }).catch((e) => { loading = null; throw e; }));
}

function open(title: string, c: Context) {
  if (document.querySelector('dialog.fb')) return;
  let token = '', widget: string | null = null, api: any = null, sending = false, /** the note is about the check itself, so passing it clears the note; any other stays to be read */ waiting = false;
  const note = h('p', { class: 'fb-note', role: 'alert' }), count = h('span', { id: 'fb-count', class: 'fb-count' }), check = h('div', { class: 'fb-check' });
  const text = h('textarea', { id: 'fb-text', name: 'text', required: true, maxLength: MAX, rows: 5, 'aria-describedby': 'fb-count' }); text.value = draft.text;
  const email = h('input', { id: 'fb-email', type: 'email', name: 'email', maxLength: 254, autocomplete: 'email', 'aria-describedby': 'fb-why' }); email.value = draft.email;
  const tally = () => { count.textContent = `${text.value.length.toLocaleString('en-US')} of ${MAX.toLocaleString('en-US')} characters`; }; tally(); text.addEventListener('input', tally);
  const send = h('button', { type: 'submit', class: 'pri' }, 'Send'), close = () => box.close();
  const renew = () => { token = ''; if (widget != null) api.reset(widget); };
  const form = h('form', { class: 'fb-form' },
    h('fieldset', {}, h('legend', {}, 'What kind?'), ...KINDS.map(([v, n]) => h('label', {}, h('input', { type: 'radio', name: 'kind', value: v, required: true, checked: v === 'data' && !!c.about }), h('span', {}, n)))),
    h('label', { for: 'fb-text' }, c.about ? 'What is wrong with it?' : 'What would you like to say?'), text, count,
    h('label', { for: 'fb-email' }, 'Email, if you would like a reply (optional)'), email,
    h('p', { class: 'fb-why', id: 'fb-why' }, `Sent with it: the view you are looking at${c.about ? ', this item' : ''}, your browser and your graphics setting. We do not keep your network address. Cloudflare checks that you are a person. `, CITY.text?.privacy ? h('a', { href: CITY.text.privacy, target: '_blank', rel: 'noopener noreferrer' }, 'Privacy policy') : null),
    check, note, h('p', { class: 'acts' }, send, h('button', { type: 'button', onclick: () => close() }, 'Cancel')));
  const box = h('dialog', { class: 'fb', 'aria-labelledby': 'fb-title' }, h('h2', { id: 'fb-title' }, title), c.about?.name ? h('p', { class: 'fb-item' }, c.about.name) : null, form);

  form.addEventListener('submit', async (e) => {
    e.preventDefault(); if (sending) return; note.textContent = ''; waiting = false;
    if (!text.value.trim()) { note.textContent = 'Write a few words first.'; text.focus(); return; }
    if (!token) { waiting = true; note.textContent = widget == null ? note.dataset.why ?? 'Still loading the check that you are a person. Please try again in a moment.' : 'Please finish the check that you are a person, then send.'; return; }
    sending = true; send.setAttribute('aria-disabled', 'true'); send.textContent = 'Sending…';
    let ok = false, why = 'It could not be sent. Check your connection and try again.';
    try {
      const r = await fetch('/api/feedback', { method: 'POST', headers: { 'content-type': 'application/json' }, signal: AbortSignal.timeout(30000), body: JSON.stringify({ kind: new FormData(form).get('kind'), text: text.value, email: email.value.trim(), token, about: c.about, view: c.view, tier: c.tier }) });
      ok = r.ok; if (!ok) { const j = await r.json().catch(() => null); why = r.status === 429 && j?.error === 'slow down' ? 'That was a lot of tries at once. Please wait a minute.' : typeof j?.error === 'string' ? j.error : why; }
    } catch { /* said below */ }
    sending = false; send.removeAttribute('aria-disabled'); send.textContent = 'Send';
    if (!ok) { note.textContent = why; renew(); return; }        // a token works once, so a second try needs a new one
    track('feedback', { kind: String(new FormData(form).get('kind') ?? 'other') });
    draft = { text: '', email: '' }; text.value = ''; email.value = '';
    if (widget != null) { api.remove(widget); widget = null; }
    const done = h('button', { type: 'button', class: 'pri', onclick: () => close() }, 'Close');
    form.replaceWith(h('div', { class: 'fb-done' }, h('p', { role: 'status' }, 'Thank you. Your feedback was sent.'), h('p', { class: 'acts' }, done))); done.focus();
  });
  // the map's own keys (L for layers, W to move, Escape to close the drawer) must not fire while someone is in the form
  box.addEventListener('keydown', (e) => e.stopPropagation());
  box.addEventListener('click', (e) => e.stopPropagation());
  const from = document.activeElement as HTMLElement | null, kind = c.about ? '.panel .fbk button' : '.drawer .fbk button';
  box.addEventListener('close', () => {
    draft = { text: text.value, email: email.value }; if (widget != null) api.remove(widget); box.remove();
    // a card redrawn while the form was open has a new button in place of the one that opened it
    if (!from?.isConnected) document.querySelector<HTMLElement>(kind)?.focus();
  });
  document.body.append(box); box.showModal(); (c.about ? text : form.querySelector<HTMLElement>('input[type=radio]'))?.focus();
  turnstile().then((t) => {
    if (!box.open || !form.isConnected) return; api = t;
    widget = t.render(check, { sitekey: CITY.feedback!.turnstile, theme: 'dark', size: check.clientWidth < 300 ? 'compact' : 'flexible', action: 'feedback', callback: (k: string) => { token = k; if (waiting) { waiting = false; note.textContent = ''; } }, 'expired-callback': () => { token = ''; }, 'error-callback': () => { token = ''; waiting = true; note.textContent = 'The check that you are a person could not run. Please try again in a minute.'; return true; } });
  }, () => { note.dataset.why = note.textContent = 'The check that you are a person could not load. A content blocker may be stopping it.'; });
}
