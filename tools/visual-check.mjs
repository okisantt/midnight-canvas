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

const groups = {
  // Nothing leaks sideways or gets cut, at every size, in both languages.
  async layout() {
    for (const viewport of VIEWPORTS) for (const lang of LANGS) {
      const where = `layout ${viewport.join('x')} ${lang}`;
      await withPage({ viewport, where }, async (page) => {
        await page.goto(`${base}/?lang=${lang}`);
        await settle(page);
        const report = await page.evaluate(() => {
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
          if (document.documentElement.lang !== new URLSearchParams(location.search).get('lang')) out.push(`html lang is ${document.documentElement.lang}`);
          return out;
        });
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
