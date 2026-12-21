// Consent behaviour on the live site, in fresh headless browser profiles. Run: node cities/kansas-city/tests/consent.e2e.mjs [url]
// Not part of npm test (it needs the network and a browser). Each scenario gets a new profile, so no stored choice carries over.
import { chromium } from 'playwright';
const URL_ = process.argv[2] ?? 'https://livingkc.org/';
const google = (u) => /googletagmanager\.com|google-analytics\.com|analytics\.google\.com/.test(u);
const results = [], fail = [];
const check = (name, ok, detail) => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) fail.push(name); };

async function profile(opts = {}) {
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...(opts.gpc ? { extraHTTPHeaders: { 'Sec-GPC': '1' } } : {}) });
  // headless browsers render in software, and the engine then shows a film instead of the live map; lb.force starts the map anyway
  await ctx.addInitScript(() => sessionStorage.setItem('lb.force', '1'));
  if (opts.gpc) await ctx.addInitScript(() => Object.defineProperty(Navigator.prototype, 'globalPrivacyControl', { get: () => true }));
  const page = await ctx.newPage(), reqs = [];
  page.on('request', (r) => reqs.push(r.url()));
  await page.goto(URL_, { waitUntil: 'domcontentloaded' });
  // the card is shown shortly after the opening flight starts, which waits for the first tiles; software rendering is slow
  if (opts.waitCard !== false) await page.waitForSelector('.consent', { timeout: 45000 }).catch(() => {});
  await page.waitForTimeout(3000);
  return { browser, page, reqs };
}

{ // 1. no choice yet
  const { browser, page, reqs } = await profile();
  check('no choice: no request to Google', !reqs.some(google), reqs.filter(google).join(' '));
  check('no choice: consent card shown with Accept and Reject', await page.locator('.consent button.pri').count() === 1 && await page.locator('.consent button:not(.pri)').count() === 1);
  check('no choice: Umami counted the visit', reqs.some((u) => /analytics\.oakenai\.tech\/(api\/send|oak\/c)/.test(u)));
  const before = reqs.filter((u) => /analytics\.oakenai\.tech\/(api\/send|oak\/c)/.test(u)).length;
  await page.evaluate(() => { for (let i = 0; i < 5; i++) history.replaceState(null, '', `#${i},${i},30000,15,12`); });
  await page.evaluate(() => { location.hash = '#1,2,30000,15,12'; });
  await page.waitForTimeout(2500);
  const after = reqs.filter((u) => /analytics\.oakenai\.tech\/(api\/send|oak\/c)/.test(u)).length;
  check('camera moves (URL hash changes) do not add Umami pageviews', after === before, `${before} -> ${after} sends`);
  // 2. accept
  await page.locator('.consent button.pri').click();
  await page.waitForTimeout(6000);
  check('accept: gtag.js loaded', reqs.some((u) => /googletagmanager\.com\/gtag\/js/.test(u)));
  check('accept: a GA4 collect request was sent', reqs.some((u) => /\/g\/collect/.test(u)), reqs.filter(google).length + ' google requests');
  check('accept: choice stored', await page.evaluate(() => localStorage.getItem('lb.consent')) === 'granted');
  await browser.close();
}
{ // 3. reject
  const { browser, page, reqs } = await profile();
  await page.locator('.consent button:not(.pri)').click();
  await page.waitForTimeout(5000);
  check('reject: no request to Google', !reqs.some(google), reqs.filter(google).join(' '));
  check('reject: choice stored and card gone', await page.evaluate(() => localStorage.getItem('lb.consent')) === 'denied' && await page.locator('.consent').count() === 0);
  await browser.close();
}
{ // 4. Global Privacy Control
  const { browser, page, reqs } = await profile({ gpc: true, waitCard: false });
  await page.waitForTimeout(25000);
  check('GPC: no request to Google', !reqs.some(google), reqs.filter(google).join(' '));
  check('GPC: no Accept button offered', await page.locator('.consent button.pri').count() === 0);
  await browser.close();
}
process.on('exit', () => {});
console.log(results.join('\n'));
console.log(fail.length ? `\n${fail.length} FAILED` : '\nall passed');
process.exit(fail.length ? 1 : 0);
