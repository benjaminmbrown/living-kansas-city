import { createHash, randomBytes } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { Busy, Gate, RateLimiter } from './guard.ts';
import { userAgent } from './http.ts';

/**
 * Feedback from the page, kept as issues in a GitHub repository the environment names. Off unless the city file asks for it
 * AND the environment holds everything it needs; until then the route refuses posts and the page's security policy is unchanged.
 *
 * Every word a visitor sends is hostile until shown otherwise. It goes into fenced code blocks it cannot close, where GitHub
 * makes nothing of @names, #numbers, HTML, pictures or links. Titles and labels come from the tables here, never from a visitor.
 * No visitor address is stored, logged or passed on, and nothing GitHub or Cloudflare answers is shown to the browser.
 */
export const TURNSTILE = 'https://challenges.cloudflare.com';
export const TEXT_MAX = 2000, BODY_MAX = 24 * 1024;
export const KINDS = { bug: ['Bug', 'type:bug'], suggestion: ['Suggestion', 'type:feature'], data: ['Wrong data', 'type:data'], other: ['Other feedback', null] } as const;
export type Kind = keyof typeof KINDS;
/** What a card can be about, and the part of the project it falls to. */
export const ABOUT = { entity: 'area:data', event: 'area:data', obs: 'area:data', building: 'area:render', place: 'area:data' } as const;
export type About = { t: keyof typeof ABOUT; id: string; name: string };
export interface Report { kind: Kind; text: string; email: string; token: string; about: About | null; view: string; tier: string }
/** What the server itself knows of the item a report is about. */
export interface Known { source: string; name: string }

export interface Config { repo: string; token: string; secret: string }
/** The settings, or the names of those that are missing or malformed. Values are never repeated: one of them is a password. */
export function readConfig(env: Record<string, string | undefined>): { config: Config | null; missing: string[] } {
  const repo = env.FEEDBACK_GITHUB_REPO ?? '', token = env.FEEDBACK_GITHUB_TOKEN ?? '', secret = env.FEEDBACK_TURNSTILE_SECRET ?? '';
  const missing = [/^[A-Za-z0-9-]{1,39}\/(?!\.{1,2}$)[\w.-]{1,100}$/.test(repo) ? '' : 'FEEDBACK_GITHUB_REPO', /^[\x21-\x7e]+$/.test(token) ? '' : 'FEEDBACK_GITHUB_TOKEN', /^[\x21-\x7e]+$/.test(secret) ? '' : 'FEEDBACK_TURNSTILE_SECRET'].filter(Boolean);
  return { config: missing.length ? null : { repo, token, secret }, missing };
}
/** What the page's security policy must also allow while feedback is on: Turnstile's script, and the frame it draws in. */
export const policy = (on: boolean) => (on ? { script: ' ' + TURNSTILE, frame: `; frame-src 'self' ${TURNSTILE}` } : { script: '', frame: '' });

/** One kind of line ending, and nothing that is invisible or reorders the text around it. */
export const clean = (s: string) => s.replace(/\r\n?|[\u2028\u2029\u0085]/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '');
const line = (s: string, max: number) => clean(s).replace(/\s+/g, ' ').trim().slice(0, max);

/** Check what arrived. A string back is the reason it was refused, in words for the visitor. */
export function parse(raw: string): Report | string {
  let j: any; try { j = JSON.parse(raw); } catch { return 'That could not be read.'; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) return 'That could not be read.';
  if (typeof j.kind !== 'string' || !Object.hasOwn(KINDS, j.kind)) return 'Choose what kind of feedback this is.';
  if (typeof j.text !== 'string') return 'Write a few words first.';
  const text = clean(j.text).trim();
  if (!text) return 'Write a few words first.';
  if (text.length > TEXT_MAX) return `Keep it to ${TEXT_MAX.toLocaleString('en-US')} characters.`;
  const email = typeof j.email === 'string' ? j.email.trim() : '';
  if (email && (email.length > 254 || !/^[^\s@<>"'`]+@[^\s@<>"'`]+\.[^\s@<>"'`]+$/.test(email) || clean(email) !== email)) return 'That email address does not look right.';
  if (typeof j.token !== 'string' || !/^[\x21-\x7e]{1,2048}$/.test(j.token)) return 'The check that you are a person has not finished.';
  const a = j.about, about = a && typeof a === 'object' && typeof a.t === 'string' && Object.hasOwn(ABOUT, a.t) ? { t: a.t as About['t'], id: typeof a.id === 'string' ? line(a.id, 200) : '', name: typeof a.name === 'string' ? line(a.name, 200) : '' } : null;
  const view = typeof j.view === 'string' && /^-?\d{1,7},-?\d{1,7},\d{1,7},\d{1,3},\d{1,2}$/.test(j.view) ? j.view : '';
  return { kind: j.kind as Kind, text, email, token: j.token, about, view, tier: ['high', 'medium', 'low', 'mini'].includes(j.tier) ? j.tier : '' };
}

/** A code block its contents cannot close: the fence is longer than any run of backticks inside it. */
export function fence(s: string) {
  s = s.replace(/\p{Surrogate}/gu, '\ufffd');
  const mark = '`'.repeat(Math.max(3, ...[...s.matchAll(/`+/g)].map((m) => m[0].length + 1)));
  return `${mark}text\n${s}\n${mark}`;
}
const inUrl = (s: string) => encodeURIComponent(s).replace(/[!'()*~_]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase());

export function issue(r: Report, by: { known: Known | null; agent: string; version: string; publicUrl: string }) {
  const labels = ['from:app', 'status:triage', KINDS[r.kind][1], r.about ? ABOUT[r.about.t] : r.kind === 'bug' ? 'area:ui' : null].filter((x): x is NonNullable<typeof x> => !!x);
  const about = r.about ? [`Item: ${by.known?.name ? line(by.known.name, 200) : r.about.name || '(no name)'}`, `Kind of item: ${r.about.t}`, r.about.id ? `Item id: ${r.about.id}` : '', by.known ? `Source: ${line(by.known.source, 200)}` : 'Source: not on the server when this was sent; the name and id are as the browser gave them'] : [];
  const context = [...about, r.view ? `View: #${r.view}` : '', by.version ? `Version: ${by.version}` : '', by.agent ? `Browser: ${line(by.agent, 300)}` : '', r.tier ? `Graphics: ${r.tier}` : '', r.email ? `Reply to: ${r.email}` : ''].filter(Boolean);
  // the one live link is ours: our own address, digits, and an id with everything but letters, digits, dots and hyphens escaped
  const q = [r.about?.id && by.known ? 'item=' + inUrl(r.about.id) : '', r.view ? 'v=' + r.view : ''].filter(Boolean).join('&');
  const link = by.publicUrl && q ? `[Open this on the map](${by.publicUrl}/?${q})` : '';
  return {
    title: `${KINDS[r.kind][0]} from the map${r.about ? `, about ${{ entity: 'an item', event: 'an event', obs: 'an activity note', building: 'a building', place: 'a place' }[r.about.t]}` : ''}`,
    body: ['Sent from the feedback form. Everything in the boxes is as a visitor or a feed wrote it, and unverified.', fence(r.text), ...(context.length ? [fence(context.join('\n'))] : []), ...(link ? [link] : [])].join('\n\n'),
    labels,
  };
}

/** Whether a post came from this site's own page. With no public address set, the page and the post must share a host. */
export function sameSite(req: IncomingMessage, publicUrl: string): string | null {
  let o: URL; try { o = new URL(String(req.headers.origin ?? '')); } catch { return null; }
  if (publicUrl) { try { return o.origin === new URL(publicUrl).origin ? o.hostname : null; } catch { return null; } }
  return o.host === req.headers.host ? o.hostname : null;
}

/** The body, or null as soon as it passes the limit. */
function read(req: IncomingMessage, max: number): Promise<string | null> {
  if (+(req.headers['content-length'] ?? 0) > max) return Promise.resolve(null);
  return new Promise((ok, no) => {
    const parts: Buffer[] = []; let n = 0;
    req.on('data', (b: Buffer) => { n += b.length; if (n > max) { req.pause(); ok(null); } else parts.push(b); });
    req.on('end', () => ok(Buffer.concat(parts).toString('utf8'))); req.on('error', no); req.on('close', () => no(new Error('closed')));
  });
}

export interface Options {
  /** the city file asks for feedback */
  wanted: boolean; env: Record<string, string | undefined>; publicUrl: string;
  /** what the server knows of an item, by id */
  find: (a: About) => Known | null;
  fetch?: typeof fetch; warn?: (m: string) => void;
}
export class Feedback {
  readonly on: boolean; private cfg: Config | null; private out: Gate; private get: typeof fetch; private warn: (m: string) => void;
  // sending is scarce, so these buckets refill slowly and must outlive the usual two idle minutes
  private sent = new RateLimiter(5000, 3600e3); private all = new RateLimiter(1, 864e5); private salt = randomBytes(16);
  constructor(private o: Options) {
    const { config, missing } = readConfig(o.env); this.cfg = o.wanted ? config : null; this.on = !!this.cfg;
    this.out = new Gate(2, 8); this.get = o.fetch ?? fetch; this.warn = o.warn ?? ((m) => console.warn(m));
    if (o.wanted && missing.length) this.warn(`feedback is off: ${missing.join(', ')} not set or not valid`);
  }
  /** Forget visitors who have been quiet for an hour. Called on the server's own timer. */
  prune() { this.sent.prune(); }
  /** One post. `visitor` is the rate-limit key; only a salted hash of it is held, in memory, and it goes nowhere else. */
  async post(req: IncomingMessage, res: ServerResponse, visitor: string) {
    const say = (status: number, error?: string) => { if (res.headersSent || res.destroyed) return; const unread = !req.readableEnded; res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(status === 429 ? { 'retry-after': '600' } : {}), ...(unread ? { connection: 'close' } : {}) }).end(JSON.stringify(error ? { error } : { ok: true })); };
    if (!this.cfg) return say(404, 'Feedback is not open here.');
    const host = sameSite(req, this.o.publicUrl); if (!host) return say(403, 'Feedback can only be sent from the map itself.');
    if (!/^application\/json\s*(;|$)/i.test(String(req.headers['content-type'] ?? ''))) return say(415, 'That could not be read.');
    let raw: string | null; try { raw = await read(req, BODY_MAX); } catch { return; }
    if (raw == null) return say(413, 'That is too long to send.');
    const r = parse(raw); if (typeof r === 'string') return say(400, r);
    const cfg = this.cfg, who = createHash('sha256').update(this.salt).update(visitor).digest('base64url');
    try {
      await this.out.run(async () => {
        const person = await this.person(cfg, r.token, host);
        if (person == null) return say(502, 'The check that you are a person could not be made just now. Please try again in a minute.');
        if (!person) return say(403, 'The check that you are a person did not pass. Please try it again.');
        // counted only once a person is behind it: three at once and one more every ten minutes each, and thirty an hour from everyone
        if (!this.sent.take(who, 1 / 600, 3)) return say(429, 'That is a lot of feedback at once, thank you. Please send the rest in a little while.');
        if (!this.all.take('all', 30 / 3600, 30)) return say(429, 'A lot of feedback is arriving just now. Please try again later.');
        const made = await this.file(cfg, r, String(req.headers['user-agent'] ?? ''));
        return made ? say(201) : say(502, 'It could not be delivered just now. Please try again later.');
      });
    } catch (e) { if (!(e instanceof Busy)) throw e; say(429, 'A lot of feedback is arriving just now. Please try again later.'); }
  }
  /** Ask Cloudflare whether the token is good and was given on this site. Null when it could not be asked. The visitor's address is not sent. */
  private async person(cfg: Config, token: string, host: string): Promise<boolean | null> {
    try {
      const a = await this.get(TURNSTILE + '/turnstile/v0/siteverify', { method: 'POST', signal: AbortSignal.timeout(5000), redirect: 'error', headers: { 'content-type': 'application/json', 'user-agent': userAgent() }, body: JSON.stringify({ secret: cfg.secret, response: token }) });
      const j: any = await a.json(), codes: string[] = Array.isArray(j?.['error-codes']) ? j['error-codes'].map(String) : [];
      if (j?.success === true) return j.hostname === host;
      // our own setting is wrong, or theirs is down: not the visitor's doing
      if (codes.some((c) => /secret|internal-error/.test(c)) || (!codes.length && !a.ok)) { this.warn(`feedback: Turnstile answered ${a.status}${codes.some((c) => /secret/.test(c)) ? ', the secret was refused' : ''}`); return null; }
      return false;
    } catch { this.warn('feedback: Turnstile could not be reached'); return null; }
  }
  /** Make the issue. Only the status is ever logged: the answer can quote the visitor's words. */
  private async file(cfg: Config, r: Report, agent: string): Promise<boolean> {
    const version = /^[0-9a-f]{7,40}$/.test(this.o.env.APP_COMMIT ?? '') ? this.o.env.APP_COMMIT! : '';
    try {
      const a = await this.get(`https://api.github.com/repos/${cfg.repo}/issues`, { method: 'POST', signal: AbortSignal.timeout(8000), redirect: 'error', headers: { authorization: `Bearer ${cfg.token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'content-type': 'application/json', 'user-agent': userAgent() }, body: JSON.stringify(issue(r, { known: r.about ? this.o.find(r.about) : null, agent, version, publicUrl: this.o.publicUrl })) });
      void a.body?.cancel().catch(() => {});
      if (a.status !== 201) this.warn(`feedback: GitHub answered ${a.status}`); return a.status === 201;
    } catch { this.warn('feedback: GitHub could not be reached'); return false; }
  }
}
