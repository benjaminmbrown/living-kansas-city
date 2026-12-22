// Names on the map in a real browser: a click opens a card, a drag or wheel that starts on a name moves the map instead.
// Run against a built server: node cities/kansas-city/tests/names.e2e.mjs [url] [folder for screenshots]
// Not part of npm test (it needs a browser). CHROMIUM names another browser to use.
import { chromium } from 'playwright';
const URL_ = process.argv[2] ?? 'http://localhost:8080/', SHOTS = process.argv[3];
const results = []; let failed = 0;
const check = (name, ok, detail) => { results.push(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  (' + detail + ')' : ''}`); if (!ok) failed++; };
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

// each kind of name: where to look from, and the lettering's class
const CASES = [['neighborhood', 'sub', '#-2014,5043,2600,0,50', 'Volker'], ['subdivision', 'subd', process.env.SUBD ?? '#-7462,-11405,2500,0,50', ''], ['complex', 'cplx', process.env.CPLX ?? '#-4273,-15409,900,0,50', '']];
for (const [size, viewport, touch] of [['desktop', { width: 1280, height: 800 }, false], ['phone', { width: 390, height: 780 }, true]]) {
  const ctx = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch });
  await ctx.addInitScript(() => { sessionStorage.setItem('lb.force', '1'); localStorage.setItem('lb.consent', 'denied'); localStorage.setItem('lb.met', 'true'); });
  for (const [kind, cls, hash, want] of CASES) {
    const page = await ctx.newPage(), errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(URL_ + hash, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.getElementById('boot') && window.lb, null, { timeout: 120000 });
    // the welcome card would cover the names
    await page.waitForTimeout(7000); await page.keyboard.press('Escape');
    const find = () => page.evaluate(([cls, want]) => {
      const free = (x, y) => document.elementFromPoint(x, y)?.id === 'city';
      for (const e of document.querySelectorAll(`.lb.${cls}.in`)) { const r = e.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2; if ((!want || e.textContent === want) && x > 40 && y > 90 && x < innerWidth - 40 && y < innerHeight * 0.6 && free(x, y)) return { x, y, n: e.textContent }; }
      return null;
    }, [cls, want]);
    await page.waitForFunction((cls) => document.querySelector(`.lb.${cls}.in`), cls, { timeout: 60000 }).catch(() => {});
    // software rendering draws slowly: wait until the name has stopped moving before pointing at it
    const still = async () => { let was = null; for (let i = 0; i < 20; i++) { const now = await find(); if (now && was && now.n === was.n && Math.hypot(now.x - was.x, now.y - was.y) < 1) return now; was = now; await page.waitForTimeout(1000); } return was; };
    let at = await still();
    if (!at) { check(`${size} ${kind}: a name is showing`, false); await page.close(); continue; }
    const pose = () => page.evaluate(() => ({ ...window.lb.e.rig.goal }));
    if (!touch) {
      await page.mouse.move(at.x, at.y); await page.waitForTimeout(800);
      check(`${size} ${kind}: hover marks the name`, await page.locator('.lb.hov').count() === 1);
      await page.mouse.click(at.x, at.y);
    } else await page.touchscreen.tap(at.x, at.y);
    await page.locator('.panel h2').filter({ hasText: at.n }).waitFor({ timeout: 20000 }).catch(() => {});
    await page.waitForTimeout(4000);
    const card = await page.evaluate(() => ({ title: document.querySelector('.panel h2')?.textContent, text: document.querySelector('.panel')?.innerText ?? '', empty: [...document.querySelectorAll('.panel .row dd')].filter((e) => !e.textContent.trim()).length }));
    check(`${size} ${kind}: ${at.n} opens its own card`, card.title === at.n, card.text.replace(/\n+/g, ' | ').slice(0, 200));
    check(`${size} ${kind}: no empty rows`, card.empty === 0);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/${size}-${kind}.png`, timeout: 120000 });
    if (!touch) {
      // close the card, then start a drag on the same name
      await page.locator('.panel .x').click(); await page.waitForTimeout(3000); at = await still() ?? at;
      await page.mouse.click(at.x, at.y + 22); await page.waitForTimeout(2000);
      check(`${size} ${kind}: a click just below the name is left to what is there`, await page.evaluate((n) => document.querySelector('.panel:not([hidden]) h2')?.textContent !== n, at.n));
      if (await page.locator('.panel:visible').count()) { await page.locator('.panel .x').click(); await page.waitForTimeout(1500); at = await still() ?? at; }
      const before = await pose();
      await page.mouse.move(at.x, at.y); await page.mouse.down(); await page.mouse.move(at.x + 90, at.y + 60, { steps: 6 }); await page.mouse.up();
      await page.waitForTimeout(1500);
      const after = await pose();
      check(`${size} ${kind}: a drag from a name moves the map and opens nothing`, Math.hypot(after.x - before.x, after.z - before.z) > 20 && await page.locator('.panel:visible').count() === 0);
      await page.waitForTimeout(3000); at = await still() ?? at;
      const d0 = (await pose()).dist; await page.mouse.move(at.x, at.y); await page.mouse.wheel(0, 60); await page.waitForTimeout(800);
      check(`${size} ${kind}: the wheel zooms with the pointer on a name`, (await pose()).dist !== d0);
    }
    check(`${size} ${kind}: no page errors`, !errors.length, errors.join('; '));
    await page.close();
  }
  if (!touch) { // by keyboard, through search
    const page = await ctx.newPage(); await page.goto(URL_, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !document.getElementById('boot') && window.lb, null, { timeout: 120000 }); await page.waitForTimeout(2000);
    await page.keyboard.press('/'); await page.keyboard.type(process.env.SEARCH ?? 'Riss Lake'); await page.waitForTimeout(4000); await page.keyboard.press('Enter'); await page.waitForTimeout(5000);
    const title = await page.evaluate(() => document.querySelector('.panel h2')?.textContent);
    check('keyboard: search opens a subdivision card', title === (process.env.SEARCH ?? 'Riss Lake'), title);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/desktop-search.png`, timeout: 120000 });
    await page.close();
  }
  await ctx.close();
}
await browser.close();
console.log(results.join('\n'));
console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
