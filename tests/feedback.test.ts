import { createServer, request, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { check, CITY } from '../shared/city.ts';
import { RateLimiter } from '../server/src/core/guard.ts';
import { BODY_MAX, fence, Feedback, issue, parse, policy, readConfig, TEXT_MAX, type Report } from '../server/src/core/feedback.ts';

/**
 * The feedback route takes words from strangers and writes them, with our token, into a repository people read. These tests
 * hold what keeps that safe: it is shut unless fully set up, only a person on our own page can use it, their words cannot act
 * once they are in an issue, and neither our secrets nor GitHub's answers come back out.
 */
const ENV = { FEEDBACK_GITHUB_REPO: 'owner/reports', FEEDBACK_GITHUB_TOKEN: 'gh-test-token', FEEDBACK_TURNSTILE_SECRET: 'ts-test-secret' };
const SITE = 'https://city.example', GOOD = { kind: 'data', text: 'This sign is gone.', token: 'tok', about: { t: 'entity', id: 'kc:1', name: 'browser name' }, view: '-30,1200,900,15,40', tier: 'high' };
const json = (o: unknown, status = 200) => new Response(JSON.stringify(o), { status });
const person = () => json({ success: true, hostname: 'city.example', 'error-codes': [] });

let servers: Server[] = [];
afterEach(() => { servers.forEach((s) => s.close()); servers = []; });
/** A real HTTP server around the route, with Cloudflare and GitHub played by the options. */
async function site(o: { env?: Record<string, string | undefined>; wanted?: boolean; publicUrl?: string; turnstile?: () => Response; github?: () => Response } = {}) {
  const calls: { url: string; init: any; body: any }[] = [], warned: string[] = [];
  const out = vi.fn(async (url: any, init: any) => { calls.push({ url: String(url), init, body: JSON.parse(init.body) }); return String(url).includes('siteverify') ? (o.turnstile ?? person)() : (o.github ?? (() => json({ number: 7, html_url: 'https://github.com/owner/reports/issues/7' }, 201)))(); });
  const fb = new Feedback({ wanted: o.wanted ?? true, env: o.env ?? ENV, publicUrl: o.publicUrl ?? SITE, fetch: out as any, warn: (m) => warned.push(m), find: (a) => (a.id === 'kc:1' ? { source: 'kc-signs', name: 'Server name' } : null) });
  const s = createServer((q, r) => void fb.post(q, r, String(q.headers['x-visitor'] ?? '203.0.113.9'))); servers.push(s);
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r)); const port = (s.address() as AddressInfo).port;
  // node:http, because fetch does not let a test choose its Origin
  const post = (body: unknown = GOOD, headers: Record<string, string> = {}) => new Promise<{ status: number; text: string }>((ok, no) => {
    const q = request({ port, host: '127.0.0.1', method: 'POST', path: '/api/feedback', headers: { 'content-type': 'application/json', origin: SITE, ...headers } }, (r) => { let t = ''; r.on('data', (d) => (t += d)); r.on('end', () => ok({ status: r.statusCode!, text: t })); });
    q.on('error', no); q.end(typeof body === 'string' ? body : JSON.stringify(body));
  });
  return { fb, post, calls, warned, port, github: () => calls.filter((c) => c.url.includes('api.github.com')) };
}

/** Read Markdown the way CommonMark does for our purpose: which lines are inside a fenced block, and which are live. */
function split(md: string) {
  const live: string[] = [], boxed: string[] = []; let mark = '';
  for (const l of md.split(/\r\n|\r|\n/)) {
    if (!mark) { const m = /^ {0,3}(`{3,}|~{3,})/.exec(l); if (m) mark = m[1]; else live.push(l); continue; }
    const end = /^ {0,3}(`{3,}|~{3,})[ \t]*$/.exec(l); if (end && end[1][0] === mark[0] && end[1].length >= mark.length) mark = ''; else boxed.push(l);
  }
  return { live: live.join('\n'), boxed: boxed.join('\n'), open: !!mark };
}
const report = (o: Partial<Report> = {}): Report => ({ kind: 'bug', text: 'x', email: '', token: 't', about: null, view: '', tier: '', ...o });
const BY = { known: null, agent: '', version: '', publicUrl: SITE };
const read = (o: object) => parse(JSON.stringify({ ...GOOD, ...o })) as Report;

describe('off by default', () => {
  it('stays off when the city does not ask for it, even with every secret set', async () => {
    const s = await site({ wanted: false }); expect(s.fb.on).toBe(false); expect((await s.post()).status).toBe(404); expect(s.calls).toHaveLength(0);
  });
  it.each(Object.keys(ENV))('stays off when %s is missing, and says which without printing any value', async (k) => {
    const s = await site({ env: { ...ENV, [k]: undefined } }); expect(s.fb.on).toBe(false); expect((await s.post()).status).toBe(404); expect(s.calls).toHaveLength(0);
    expect(s.warned.join()).toContain(k); for (const v of Object.values(ENV)) expect(s.warned.join()).not.toContain(v);
  });
  it('refuses a repository setting that would change the address posted to', () => {
    for (const r of ['reports', 'owner/a/b', 'owner/..', 'owner/x?y', '../user']) expect(readConfig({ ...ENV, FEEDBACK_GITHUB_REPO: r }).missing).toEqual(['FEEDBACK_GITHUB_REPO']);
  });
  it('widens the page policy only while on', () => {
    expect(policy(false)).toEqual({ script: '', frame: '' });
    expect(policy(true)).toEqual({ script: ' https://challenges.cloudflare.com', frame: "; frame-src 'self' https://challenges.cloudflare.com" });
  });
  it('needs a site key in the city file, and leaves cities without the setting alone', () => {
    expect(() => check({ ...CITY, feedback: undefined }, CITY.id)).not.toThrow();
    expect(() => check({ ...CITY, feedback: { turnstile: '1x00000000000000000000AA' } }, CITY.id)).not.toThrow();
    for (const f of [true, {}, { turnstile: '' }, { turnstile: '"><script>' }]) expect(() => check({ ...CITY, feedback: f }, CITY.id)).toThrow(/feedback/);
  });
});

describe('who may post', () => {
  it('delivers a report from our own page, checked by Cloudflare first', async () => {
    const s = await site(), r = await s.post(); expect(r).toEqual({ status: 201, text: '{"ok":true}' });
    expect(s.calls.map((c) => c.url)).toEqual(['https://challenges.cloudflare.com/turnstile/v0/siteverify', 'https://api.github.com/repos/owner/reports/issues']);
    expect(s.calls[0].body).toEqual({ secret: 'ts-test-secret', response: 'tok' });              // and so no visitor address
    expect(s.calls[1].init.headers.authorization).toBe('Bearer gh-test-token');
    for (const c of s.calls) { expect(c.init.signal).toBeInstanceOf(AbortSignal); expect(c.init.redirect).toBe('error'); }
  });
  it('refuses another site, a page with no origin, and a form post that skips the browser check', async () => {
    const s = await site();
    for (const origin of ['https://evil.example', 'https://city.example.evil.example', 'http://city.example', 'null', '']) expect((await s.post(GOOD, { origin })).status).toBe(403);
    for (const t of ['text/plain', 'application/x-www-form-urlencoded', 'application/jsonx']) expect((await s.post(GOOD, { 'content-type': t })).status).toBe(415);
    expect(s.calls).toHaveLength(0);
  });
  it('with no public address set, takes only a page on the same host', async () => {
    const s = await site({ publicUrl: '', turnstile: () => json({ success: true, hostname: '127.0.0.1' }) });
    expect((await s.post(GOOD, { origin: `http://127.0.0.1:${s.port}` })).status).toBe(201); expect((await s.post(GOOD, { origin: SITE })).status).toBe(403);
  });
  it('never reaches GitHub when Turnstile says no, is for another site, or cannot be asked', async () => {
    for (const [turnstile, status] of [[() => json({ success: false, 'error-codes': ['timeout-or-duplicate'] }), 403], [() => json({ success: true, hostname: 'evil.example' }), 403], [() => json({ success: 'true' }), 403], [() => json({ success: false, 'error-codes': ['invalid-input-secret'] }), 502], [() => { throw new Error('down'); }, 502], [() => new Response('<html>', { status: 503 }), 502]] as [() => Response, number][]) {
      const s = await site({ turnstile }); expect((await s.post()).status).toBe(status); expect(s.github()).toHaveLength(0);
    }
  });
  it('stops reading a body over the limit, announced or not', async () => {
    const s = await site(), big = JSON.stringify({ ...GOOD, pad: 'x'.repeat(BODY_MAX) });
    expect((await s.post(big, { 'content-length': String(big.length) })).status).toBe(413); expect((await s.post(big, { 'transfer-encoding': 'chunked' })).status).toBe(413); expect(s.calls).toHaveLength(0);
  });
  it('takes three from one visitor and then asks them to wait, without stopping anyone else', async () => {
    const s = await site(), codes: number[] = []; for (let i = 0; i < 4; i++) codes.push((await s.post()).status);
    expect(codes).toEqual([201, 201, 201, 429]); expect((await s.post(GOOD, { 'x-visitor': '198.51.100.1' })).status).toBe(201); expect(s.github()).toHaveLength(4);
  });
  it('takes thirty an hour from everyone together', async () => {
    const s = await site(); let ok = 0; for (let i = 0; i < 34; i++) if ((await s.post(GOOD, { 'x-visitor': 'v' + i })).status === 201) ok++;
    expect(ok).toBe(30); expect(s.github()).toHaveLength(30);
  });
  it('a slow bucket is not refilled by being forgotten after two quiet minutes', () => {
    for (const [idle, again] of [[3600e3, false], [120e3, true]] as const) { const l = new RateLimiter(100, idle); l.take('v', 1 / 600, 1, 0); l.prune(200e3); expect(l.take('v', 1 / 600, 1, 200e3)).toBe(again); }
  });
});

describe('what comes back and what is kept', () => {
  it("shows none of GitHub's answer, and logs only its status", async () => {
    for (const status of [401, 403, 404, 422, 500]) {
      const s = await site({ github: () => json({ message: 'MARKER Bad credentials for owner/reports' }, status) }), r = await s.post();
      expect(r.status).toBe(502); expect(r.text).not.toMatch(/MARKER|credential|owner|github/i); expect(s.warned).toEqual([`feedback: GitHub answered ${status}`]);
    }
  });
  it('answers plainly when GitHub cannot be reached, without the reason or the token', async () => {
    const s = await site({ github: () => { throw new Error('MARKER gh-test-token'); } }), r = await s.post(); expect(r.status).toBe(502); expect(r.text + s.warned.join()).not.toMatch(/MARKER|gh-test-token/);
  });
  it('never puts the visitor address in the issue, the log or the answer', async () => {
    const ip = '203.0.113.77', s = await site({ github: () => json({}, 500) }), r = await s.post(GOOD, { 'x-visitor': ip, 'x-forwarded-for': ip, 'cf-connecting-ip': ip });
    expect(s.github()).toHaveLength(1); expect(JSON.stringify(s.calls) + s.warned.join() + r.text).not.toContain(ip); expect([...(s.fb as any).sent.m.keys()]).toHaveLength(1); expect([...(s.fb as any).sent.m.keys()].join()).not.toContain('203.0');
  });
});

describe('hostile words', () => {
  const NASTY = ['@owner please look', 'closes #1, GH-2, owner/repo#3', '<img src=https://track.example/p.gif>', '![p](https://track.example/p.gif)', '[click](https://track.example)', '```', '@one', '````', '#4', '~~~', '~~~~~', '<!-- x', '</code></pre><b>bold</b>', '`'.repeat(40), 'last @two'];
  it.each([['\n'], ['\r'], ['\r\n'], ['\u2028']])('stay inside their box whatever ends their lines (%j)', (eol) => {
    const { live, boxed, open } = split(issue(read({ text: NASTY.join(eol) }), BY).body);
    expect(open).toBe(false); for (const w of NASTY) expect(boxed).toContain(w);
    expect(live).not.toMatch(/[@#<>`~!]|track|owner/);
  });
  it('the box check itself notices words that get out', () => { expect(split('```text\n```\n@out\n```').live).toContain('@out'); expect(fence('a\n`````\nb').startsWith('``````text\n')).toBe(true); });
  it('are boxed in every other field a browser or a feed controls', () => {
    const bad = 'x\n```\n@evil #9 <img src=//t.example> ![](//t.example)', r = read({ email: 'a@b.example', about: { t: 'building', id: bad, name: bad } });
    for (const known of [null, { source: bad, name: bad }]) { const { live, boxed } = split(issue(r, { ...BY, known, agent: bad }).body); expect(live).not.toMatch(/[@#<>!`]/); expect(live.match(/https?:[^?)]*/g)).toEqual(['https://city.example/']); expect(boxed).toContain('@evil'); expect(boxed).toContain('Reply to: a@b.example'); }
  });
  it('cannot steer the title, the labels or the link', () => {
    const r = read({ labels: ['priority:p0'], title: '@evil', about: { t: 'entity', id: ')](https://evil.example) @x #1', name: '@evil' }, view: '1,2,3,4,5)](https://evil.example' }), i = issue(r, { ...BY, known: { source: 's', name: 'n' } });
    expect(i.title).toBe('Wrong data from the map, about an item'); expect(i.labels).toEqual(['from:app', 'status:triage', 'type:data', 'area:data']);
    expect(split(i.body).live).toMatch(/\[Open this on the map\]\(https:\/\/city\.example\/\?item=[A-Za-z0-9%.-]+\)$/); expect(r.view).toBe('');
  });
  it('lose the characters that hide or reorder text, and keep the ones languages need', () => { expect(read({ text: 'a\u202eb\u0000c\u200bd \u{1F469}\u200d\u{1F467} \u00e9\t\u0437' }).text).toBe('abcd \u{1F469}\u200d\u{1F467} \u00e9\t\u0437'); });
});

describe('what a report must hold', () => {
  it('labels by rule from the kind and the item', () => {
    const l = (o: Partial<Report>) => issue(report(o), BY).labels.slice(2), at = (t: any) => ({ t, id: '1', name: 'n' });
    expect(l({ kind: 'bug' })).toEqual(['type:bug', 'area:ui']); expect(l({ kind: 'suggestion' })).toEqual(['type:feature']); expect(l({ kind: 'other' })).toEqual([]);
    expect(l({ kind: 'data', about: at('event') })).toEqual(['type:data', 'area:data']); expect(l({ kind: 'bug', about: at('building') })).toEqual(['type:bug', 'area:render']);
  });
  it("takes the item's name and source from the server, not the browser, when the server knows it", async () => {
    const s = await site(); await s.post(); const b = s.github()[0].body.body as string;
    expect(b).toContain('Item: Server name'); expect(b).toContain('Source: kc-signs'); expect(b).not.toContain('browser name'); expect(b).toContain('https://city.example/?item=kc%3A1&v=-30,1200,900,15,40');
  });
  it('accepts exactly the limit and refuses one more', () => {
    expect(typeof read({ text: '\u00e9'.repeat(TEXT_MAX) })).toBe('object'); expect(read({ text: '\u00e9'.repeat(TEXT_MAX + 1) })).toMatch(/2,000/);
    expect(Buffer.byteLength(JSON.stringify({ ...GOOD, text: '\u0001'.repeat(TEXT_MAX), token: 'x'.repeat(2048) }))).toBeLessThan(BODY_MAX);
  });
  it.each([['no text', { text: ' \n\u200b ' }], ['an unknown kind', { kind: 'constructor' }], ['a bad email', { email: 'a@b' }], ['an email with a line break', { email: 'a@b.example\n@x' }], ['no token', { token: '' }]])('refuses %s', (_n, o) => { expect(typeof read(o)).toBe('string'); });
  it('refuses a body that is not an object', () => { for (const b of ['null', '[]', '"x"', '{', '']) expect(typeof parse(b)).toBe('string'); });
});

describe('author links', () => {
  it('are pairs of a label and an https address, with an optional footer', () => {
    const by = (o: object) => () => check({ ...CITY, by: { name: 'A', ...o } }, CITY.id);
    expect(by({ links: [['GitHub', 'https://github.com/a']], footer: true })).not.toThrow(); expect(by({})).not.toThrow();
    for (const l of [['GitHub', 'https://github.com/a'], [['GitHub', 'http://github.com/a']], [['x', 'javascript:alert(1)']], [['', 'https://a.example']], [['x']], 'x']) expect(by({ links: l })).toThrow(/by\.links/);
    expect(by({ footer: 'yes' })).toThrow(/by\.footer/);
  });
});
