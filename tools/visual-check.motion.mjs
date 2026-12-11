// Behaviour checks for motion, language and price. Loaded by visual-check.mjs.
import { formatPrice } from '../assets/js/price.js';

export function register({ withPage, fail, base, settle }) {
  const PRICE_BRL = /^R\$\s\d{2,3},\d{2}$/;
  const priceText = (page) => page.locator('#offer [data-price]').first().evaluate((el) => el.textContent.trim());
  const heroShot = (page) => page.locator('#top').screenshot({ type: 'png' });

  return {
    // "Reduce motion" gets a still page.
    async reduced() {
      const where = 'reduced motion';
      await withPage({ where, context: { reducedMotion: 'reduce' } }, async (page) => {
        await page.goto(`${base}/`);
        await settle(page);
        const state = await page.evaluate(() => ({
          motion: document.documentElement.dataset.motion,
          cursor: document.documentElement.dataset.cursor ?? 'off',
          canvasHidden: document.querySelector('[data-hero-canvas]').hidden,
          rainHidden: document.querySelector('[data-rain]').hidden,
          imgVisible: getComputedStyle(document.querySelector('[data-hero-fallback]')).visibility === 'visible',
          invisible: [...document.querySelectorAll('[data-reveal]')].filter((el) => parseFloat(getComputedStyle(el).opacity) < 0.5).length,
        }));
        if (state.motion !== 'off') fail(where, `motion is "${state.motion}", expected "off"`);
        if (state.cursor === 'on') fail(where, 'custom cursor is on');
        if (!state.canvasHidden) fail(where, 'hero canvas is showing');
        if (!state.rainHidden) fail(where, 'rain is showing');
        if (!state.imgVisible) fail(where, 'still image is not visible');
        if (state.invisible) fail(where, `${state.invisible} elements are invisible`);
        const a = await heroShot(page);
        await page.waitForTimeout(500);
        const b = await heroShot(page);
        if (!a.equals(b)) fail(where, 'the hero changed between two frames');
      });
    },

    // No WebGL: the painted image stays, nothing breaks.
    async nowebgl() {
      const where = 'no WebGL';
      await withPage({ where }, async (page) => {
        await page.addInitScript(() => {
          const original = HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext = function (type, ...rest) {
            return /webgl/i.test(type) ? null : original.call(this, type, ...rest);
          };
        });
        await page.goto(`${base}/`);
        await settle(page);
        const state = await page.evaluate(() => ({
          motion: document.documentElement.dataset.motion,
          canvasHidden: document.querySelector('[data-hero-canvas]').hidden,
          imgVisible: getComputedStyle(document.querySelector('[data-hero-fallback]')).visibility === 'visible',
        }));
        if (state.motion !== 'lite') fail(where, `motion is "${state.motion}", expected "lite"`);
        if (!state.canvasHidden) fail(where, 'hero canvas is showing without WebGL');
        if (!state.imgVisible) fail(where, 'still image is not visible');
      });
    },

    // Desktop with a mouse: everything is on and alive.
    async full() {
      const where = 'full motion';
      await withPage({ where }, async (page) => {
        await page.goto(`${base}/`);
        await page.waitForLoadState('load');
        await page.waitForTimeout(1200);
        const state = await page.evaluate(() => ({
          motion: document.documentElement.dataset.motion,
          cursor: document.documentElement.dataset.cursor,
          canvasHidden: document.querySelector('[data-hero-canvas]').hidden,
          rainHidden: document.querySelector('[data-rain]').hidden,
        }));
        if (state.motion !== 'full') fail(where, `motion is "${state.motion}", expected "full"`);
        if (state.cursor !== 'on') fail(where, 'custom cursor is off on a mouse device');
        if (state.canvasHidden) fail(where, 'hero canvas is hidden');
        if (state.rainHidden) fail(where, 'rain is hidden');
        await page.mouse.move(200, 400);
        await page.waitForTimeout(900);
        const a = await heroShot(page);
        await page.mouse.move(1240, 400);
        await page.waitForTimeout(900);
        const b = await heroShot(page);
        if (a.equals(b)) fail(where, 'the hero did not react');
        // Every reveal ends visible once the page has been scrolled through.
        const before = await page.evaluate(() => document.querySelectorAll('[data-reveal]:not(.is-in)').length);
        if (!before) fail(where, 'nothing waits below the fold to be revealed');
        await settle(page);
        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await page.waitForTimeout(1600);
        const invisible = await page.evaluate(() => [...document.querySelectorAll('[data-reveal]')].filter((el) => !el.classList.contains('is-in')).map((el) => el.className || el.tagName));
        if (invisible.length) fail(where, `never revealed: ${invisible.slice(0, 5).join(', ')}`);
        if (!(await page.evaluate(() => document.querySelector('[data-route]').classList.contains('is-in')))) fail(where, 'the journey line was never drawn');
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.waitForTimeout(600);
        const nav = await page.evaluate(async () => {
          const el = document.querySelector('[data-nav]');
          const top = el.classList.contains('is-stuck');
          document.documentElement.style.scrollBehavior = 'auto';
          document.getElementById('inside').scrollIntoView();
          await new Promise((r) => setTimeout(r, 500));
          const out = { top, down: el.classList.contains('is-stuck'), current: document.querySelector('.nav__links a[aria-current="true"]')?.getAttribute('href') ?? null };
          window.scrollTo(0, 0);
          await new Promise((r) => setTimeout(r, 300));
          return out;
        });
        if (nav.top) fail(where, 'the bar is solid at the top of the page');
        if (!nav.down) fail(where, 'the bar did not turn solid after scrolling');
        if (nav.current !== '#inside') fail(where, `the bar marks ${nav.current} while reading #inside`);
        // A lost graphics context falls back to the still picture.
        await page.evaluate(() => document.querySelector('[data-hero-canvas]').getContext('webgl').getExtension('WEBGL_lose_context').loseContext());
        await page.waitForTimeout(400);
        const lost = await page.evaluate(() => ({ canvasHidden: document.querySelector('[data-hero-canvas]').hidden, imgVisible: getComputedStyle(document.querySelector('[data-hero-fallback]')).visibility === 'visible' }));
        if (!lost.canvasHidden) fail(where, 'the canvas stays up after the graphics context is lost');
        if (!lost.imgVisible) fail(where, 'the still picture is missing after the graphics context is lost');
      });
    },

    // Phones: light motion, no custom cursor.
    async touch() {
      const where = 'touch device';
      await withPage({ where, viewport: [390, 844], context: { hasTouch: true, isMobile: true, deviceScaleFactor: 2 } }, async (page) => {
        await page.goto(`${base}/`);
        await settle(page);
        const state = await page.evaluate(() => ({ motion: document.documentElement.dataset.motion, cursor: document.documentElement.dataset.cursor ?? 'off' }));
        if (state.motion !== 'lite') fail(where, `motion is "${state.motion}", expected "lite"`);
        if (state.cursor === 'on') fail(where, 'custom cursor is on a touch device');
      });
    },

    // Switching language converts the price on the spot and is remembered.
    async language() {
      const where = 'language switch';
      await withPage({ where }, async (page) => {
        await page.goto(`${base}/`);
        await settle(page);
        if ((await priceText(page)) !== '$8') fail(where, `English price is "${await priceText(page)}"`);
        await page.locator('[data-lang="pt-BR"]').first().click();
        await page.waitForTimeout(1500);
        const pt = await priceText(page);
        if (!PRICE_BRL.test(pt)) fail(where, `Portuguese price is "${pt}"`);
        if (pt !== formatPrice('pt-BR')) fail(where, `expected the fixed price ${formatPrice('pt-BR')}, got "${pt}"`);
        const everywhere = await page.evaluate(() => [...document.querySelectorAll('[data-price]')].map((el) => el.textContent));
        if (everywhere.some((t) => t !== pt)) fail(where, `not every price on the page changed: ${everywhere.join(' | ')}`);
        if ((await page.evaluate(() => document.documentElement.lang)) !== 'pt-BR') fail(where, 'html lang did not change');
        if ((await page.locator('h2').nth(0).textContent()) !== 'O que tem dentro') fail(where, 'section title was not translated');
        const sample = await page.locator('[data-sample]').first().getAttribute('href');
        if (!sample.includes('amostra-pt-br')) fail(where, `sample link is ${sample}`);
        await page.reload();
        await settle(page);
        if ((await page.evaluate(() => document.documentElement.lang)) !== 'pt-BR') fail(where, 'language was not remembered');
        if (!PRICE_BRL.test(await priceText(page))) fail(where, 'price was not converted after reload');
        await page.locator('[data-lang="en"]').first().click();
        await page.waitForTimeout(1200);
        if ((await priceText(page)) !== '$8') fail(where, 'price did not return to $8');
      });
    },

    // A page opened straight in Portuguese shows the price in reais at once, with no network.
    async price() {
      const where = 'price in Portuguese';
      await withPage({ where, viewport: [390, 844] }, async (page) => {
        await page.goto(`${base}/?lang=pt`);
        await settle(page);
        const all = await page.evaluate(() => [...document.querySelectorAll('[data-price]')].map((el) => el.textContent));
        if (all.length < 3) fail(where, `only ${all.length} prices on the page`);
        if (all.some((t) => t !== formatPrice('pt-BR'))) fail(where, `expected ${formatPrice('pt-BR')} everywhere, got: ${all.join(' | ')}`);
        const note = await page.locator('[data-i18n="price.note"]').first().textContent();
        if (!note.includes('US$ 8')) fail(where, `the note under the price does not give the dollar price: "${note}"`);
      });
    },

    // Tabs work with the keyboard and show the right panel and picture.
    async tabs() {
      const where = 'tabs';
      await withPage({ where }, async (page) => {
        await page.goto(`${base}/`);
        await settle(page);
        const selected = () => page.evaluate(() => document.querySelector('[role=tab][aria-selected=true]').id);
        const panelShown = (id) => page.evaluate((pid) => { const s = getComputedStyle(document.getElementById(pid)); return s.visibility === 'visible' && s.display !== 'none'; }, id);
        await page.locator('#tab-phone').focus();
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(900);
        if ((await selected()) !== 'tab-pc') fail(where, `ArrowRight selected ${await selected()}`);
        if (!(await panelShown('panel-pc'))) fail(where, 'PC panel is not visible');
        if (await panelShown('panel-phone')) fail(where, 'phone panel is still visible');
        if (!(await page.evaluate(() => document.querySelector('[data-tab-img="pc"]').classList.contains('is-active')))) fail(where, 'PC picture is not active');
        await page.keyboard.press('End');
        await page.waitForTimeout(300);
        if ((await selected()) !== 'tab-tablet') fail(where, 'End did not select the last tab');
        await page.keyboard.press('ArrowRight');
        await page.waitForTimeout(300);
        if ((await selected()) !== 'tab-phone') fail(where, 'ArrowRight did not wrap to the first tab');
        await page.locator('#tab-tablet').click();
        await page.waitForTimeout(900);
        if (!(await panelShown('panel-tablet'))) fail(where, 'click did not show the pen tablet panel');
        const focusable = await page.evaluate(() => [...document.querySelectorAll('[role=tab]')].filter((t) => t.tabIndex === 0).length);
        if (focusable !== 1) fail(where, `${focusable} tabs are in the tab order, expected 1`);
      });
    },
  };
}
