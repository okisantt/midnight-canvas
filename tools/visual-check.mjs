// Opens the site in a real browser (installed Edge) and checks layout and behaviour.
//   node tools/visual-check.mjs                 all checks against a local server
//   node tools/visual-check.mjs --base <url>    against a deployed site
//   node tools/visual-check.mjs --only layout   run one group
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SHOTS = path.join(HERE, '..', '.shots');
const argv = process.argv.slice(2);
const arg = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : null; };
const only = arg('--only');

export const VIEWPORTS = [[320, 640], [390, 844], [768, 1024], [1440, 900], [2560, 1440]];
export const LANGS = ['en', 'pt-BR'];
const RATE_URLS = ['**/economia.awesomeapi.com.br/**', '**/api.frankfurter.dev/**', '**/open.er-api.com/**'];

const failures = [];
const fail = (where, what) => { failures.push(`${where}: ${what}`); };

let server = null;
let base = arg('--base');
if (!base) { server = await startServer({ port: 4173 }); base = server.url; }
base = base.replace(/\/$/, '');
const browser = await chromium.launch({ channel: 'msedge', headless: true, args: argv.includes('--no-gpu') ? ['--disable-gpu'] : [] });
await mkdir(SHOTS, { recursive: true });

// Opens a page with deterministic exchange-rate answers and collects console errors.
export async function withPage(opts, fn) {
  const { viewport = [1440, 900], rate = 'ok', context: ctxOpts = {}, where = 'page' } = opts;
  const context = await browser.newContext({ viewport: { width: viewport[0], height: viewport[1] }, ...ctxOpts });
  const page = await context.newPage();
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  for (const pattern of RATE_URLS) {
    await context.route(pattern, (route) => {
      if (rate === 'blocked') return route.abort();
      if (rate === 'garbage') return route.fulfill({ contentType: 'application/json', body: '{"oops":true}' });
      return route.fulfill({ contentType: 'application/json', body: JSON.stringify({ USDBRL: { bid: '5.50' }, rates: { BRL: 5.5 } }) });
    });
  }
  try { await fn(page, context); } catch (err) { fail(where, `threw ${err.message.split('\n')[0]}`); }
  const real = errors.filter((e) => !/ERR_FAILED|ERR_ABORTED|net::|Failed to load resource/.test(e) || rate !== 'blocked');
  for (const e of real) fail(where, `console error: ${e}`);
  await context.close();
}

// Waits for fonts, then walks the page once so lazy images load and reveals fire.
async function settle(page) {
  await page.waitForLoadState('load');
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(async () => {
    const step = Math.max(200, Math.round(window.innerHeight * 0.6));
    const html = document.documentElement;
    const previous = html.style.scrollBehavior;
    html.style.scrollBehavior = 'auto';
    for (let y = 0; y < html.scrollHeight; y += step) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 40)); }
    // Images that are clipped out of view never load while lazy, so the wait is capped.
    const loaded = Promise.all([...document.images].map((img) => (img.complete ? null : new Promise((r) => { img.addEventListener('load', r); img.addEventListener('error', r); }))));
    await Promise.race([loaded, new Promise((r) => setTimeout(r, 2500))]);
    window.scrollTo(0, 0);
    html.style.scrollBehavior = previous;
  });
  await page.waitForTimeout(400);
}

// Runs inside the page: lists anything that leaks sideways or gets cut.
function spills() {
  const out = [];
  const vw = window.innerWidth;
  if (document.documentElement.scrollWidth > vw + 1) out.push(`page is ${document.documentElement.scrollWidth}px wide in a ${vw}px window`);
  const visible = (el) => { const s = getComputedStyle(el); return s.display !== 'none' && s.visibility !== 'hidden' && el.getClientRects().length > 0; };
  for (const el of document.querySelectorAll('h1,h2,h3,p,li,a,button,summary,dt,dd,[role=tab]')) {
    if (!visible(el) || el.closest('[data-allow-bleed]')) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0) continue;
    if (r.left < -1 || r.right > vw + 1) out.push(`<${el.tagName.toLowerCase()}> "${el.textContent.trim().slice(0, 30)}" spills outside (${Math.round(r.left)}..${Math.round(r.right)})`);
  }
  for (const el of document.querySelectorAll('nav a, nav button, .btn, [role=tab]')) {
    if (!visible(el)) continue;
    if (el.scrollWidth > el.clientWidth + 1) out.push(`<${el.tagName.toLowerCase()}> "${el.textContent.trim().slice(0, 30)}" is clipped`);
  }
  return out;
}

const groups = {
  // Nothing leaks sideways or gets cut, at every size, in both languages.
  async layout() {
    for (const viewport of VIEWPORTS) for (const lang of LANGS) {
      const where = `layout ${viewport.join('x')} ${lang}`;
      await withPage({ viewport, where }, async (page) => {
        await page.goto(`${base}/?lang=${lang}`);
        await settle(page);
        const report = await page.evaluate(spills);
        if ((await page.evaluate(() => document.documentElement.lang)) !== lang) report.push('html lang did not follow ?lang=');
        for (const r of report) fail(where, r);
        if (!only || argv.includes('--shots')) await page.screenshot({ path: path.join(SHOTS, `page-${viewport[0]}-${lang}.jpg`), fullPage: true, type: 'jpeg', quality: 70 });
      });
    }
  },

  // The page still sells with JavaScript switched off.
  async nojs() {
    const where = 'no JavaScript';
    await withPage({ viewport: [390, 844], where, context: { javaScriptEnabled: false } }, async (page) => {
      await page.goto(`${base}/`);
      await page.waitForLoadState('load');
      if (!(await page.locator('h1').first().isVisible())) fail(where, 'title is not visible');
      const price = page.locator('[data-price]').first();
      if ((await price.textContent())?.trim() !== '$8') fail(where, 'price is not $8');
      const buy = page.locator('a[data-buy]').first();
      if (!(await buy.isVisible())) fail(where, 'buy link is not visible');
      if (!(await buy.getAttribute('href'))) fail(where, 'buy link has no destination');
      const hidden = await page.evaluate(() => [...document.querySelectorAll('main section')].filter((s) => getComputedStyle(s).opacity === '0' || getComputedStyle(s).visibility === 'hidden').length);
      if (hidden) fail(where, `${hidden} sections are invisible without JavaScript`);
    });
  },

  // The page a buyer lands on after paying: download links only for well-formed file ids.
  async thanks() {
    const ID_EN = '1AbC_dEf-GhIjKlMnOpQrStUvWxYz0123';
    const ID_PT = '1ZyX_wVu-TsRqPoNmLkJiHgFeDcBa9876';
    const state = (page) => page.evaluate(() => {
      const shown = (el) => Boolean(el) && !el.closest('[hidden]') && el.getClientRects().length > 0;
      return {
        links: [...document.querySelectorAll('a[data-download]')].filter(shown).map((a) => a.href),
        ready: shown(document.querySelector('[data-thanks="ready"]')),
        missing: shown(document.querySelector('[data-thanks="missing"]')),
        partial: shown(document.querySelector('[data-thanks="partial"]')),
        support: [...document.querySelectorAll('a[href^="https://br.pinterest.com/ookitasann"]')].some(shown),
        robots: document.querySelector('meta[name=robots]')?.content ?? '',
        drive: [...document.querySelectorAll('a[href*="drive.google.com"]')].length,
      };
    });
    for (const viewport of [[390, 844], [1440, 900]]) for (const lang of LANGS) {
      const where = `thanks ${viewport[0]} ${lang}`;
      await withPage({ viewport, where }, async (page) => {
        await page.goto(`${base}/thanks/?en=${ID_EN}&pt=${ID_PT}&lang=${lang}`);
        await settle(page);
        const s = await state(page);
        const want = [`https://drive.google.com/uc?export=download&id=${ID_EN}`, `https://drive.google.com/uc?export=download&id=${ID_PT}`];
        if (s.links.join(' ') !== want.join(' ')) fail(where, `download links are ${JSON.stringify(s.links)}`);
        if (!s.ready || s.missing || s.partial) fail(where, `wrong blocks on screen: ${JSON.stringify(s)}`);
        if (!s.support) fail(where, 'no support link');
        if (!/noindex/.test(s.robots)) fail(where, 'page is not marked noindex');
        if ((await page.evaluate(() => document.documentElement.lang)) !== lang) fail(where, 'language did not follow ?lang=');
        for (const r of await page.evaluate(spills)) fail(where, r);
        await page.screenshot({ path: path.join(SHOTS, `thanks-${viewport[0]}-${lang}.jpg`), fullPage: true, type: 'jpeg', quality: 70 });
      });
    }
    const cases = [
      ['no ids', '', { links: 0, missing: true, partial: false }],
      ['hostile id', `?en=${encodeURIComponent('"><img src=x onerror=alert(1)>')}&pt=${encodeURIComponent('javascript:alert(1)')}`, { links: 0, missing: true, partial: false }],
      ['short id', '?en=abc&pt=123', { links: 0, missing: true, partial: false }],
      ['one id', `?pt=${ID_PT}`, { links: 1, missing: false, partial: true }],
    ];
    for (const [name, query, want] of cases) {
      const where = `thanks, ${name}`;
      await withPage({ viewport: [390, 844], where }, async (page) => {
        let dialog = false;
        page.on('dialog', (d) => { dialog = true; d.dismiss(); });
        await page.goto(`${base}/thanks/${query}`);
        await settle(page);
        const s = await state(page);
        if (s.links.length !== want.links) fail(where, `${s.links.length} download links on screen, expected ${want.links}`);
        if (s.drive !== want.links) fail(where, `${s.drive} Drive links exist in the page, expected ${want.links}`);
        if (s.missing !== want.missing) fail(where, `"incomplete link" message ${s.missing ? 'shown' : 'not shown'}`);
        if (s.partial !== want.partial) fail(where, `"one edition missing" note ${s.partial ? 'shown' : 'not shown'}`);
        if (!s.support) fail(where, 'no support link');
        if (dialog) fail(where, 'a script from the address ran');
        if (await page.evaluate(() => document.querySelectorAll('img[src="x"]').length)) fail(where, 'markup from the address was inserted');
        for (const r of await page.evaluate(spills)) fail(where, r);
        if (name === 'no ids') await page.screenshot({ path: path.join(SHOTS, 'thanks-390-missing.jpg'), fullPage: true, type: 'jpeg', quality: 70 });
      });
    }
  },
};

export { groups, fail, base, settle, SHOTS };

const extra = await import('./visual-check.motion.mjs').catch((e) => (e.code === 'ERR_MODULE_NOT_FOUND' ? null : Promise.reject(e)));
if (extra) Object.assign(groups, extra.register({ withPage, fail, base, settle }));

for (const [name, run] of Object.entries(groups)) {
  if (only && only !== name) continue;
  await run();
  console.log(`· ${name} done`);
}
await browser.close();
if (server) await server.close();
if (failures.length) { console.error(`VISUAL CHECK FAILED (${failures.length})\n- ` + failures.join('\n- ')); process.exit(1); }
console.log('VISUAL CHECK OK');
