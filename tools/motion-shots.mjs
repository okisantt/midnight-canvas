// Takes pictures of the moving parts mid-flight and measures frame pacing, for a human to look at.
//   node tools/motion-shots.mjs [outDir]
import { mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { chromium } from 'playwright-core';
import { startServer } from './serve.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const out = path.resolve(process.argv[2] ?? path.join(HERE, '..', '.shots', 'motion'));
await mkdir(out, { recursive: true });
const server = await startServer({ port: 4174 });
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const shot = (page, name, clip) => page.screenshot({ path: path.join(out, `${name}.jpg`), type: 'jpeg', quality: 82, ...(clip ? { clip } : {}) });

// Average and worst frame time over a stretch, while something is happening.
const pacing = (page, ms, during) => page.evaluate(async ({ ms, during }) => {
  const times = [];
  let last = performance.now();
  let stop = false;
  const tick = (t) => { times.push(t - last); last = t; if (!stop) requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
  if (during === 'scroll') {
    // A steady 1400 px per second, whatever the screen's refresh rate.
    const start = performance.now();
    const from = window.scrollY;
    const step = (t) => { window.scrollTo(0, from + (t - start) * 1.4); if (t - start < ms) requestAnimationFrame(step); };
    document.documentElement.style.scrollBehavior = 'auto';
    requestAnimationFrame(step);
  }
  await new Promise((r) => setTimeout(r, ms));
  stop = true;
  times.shift();
  const sorted = [...times].sort((a, b) => a - b);
  return { frames: times.length, over50ms: times.filter((t) => t > 50).length, average: +(times.reduce((a, b) => a + b, 0) / times.length).toFixed(1), p95: +sorted[Math.floor(sorted.length * 0.95)].toFixed(1), worst: +sorted.at(-1).toFixed(1) };
}, { ms, during });

{
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  await page.goto(`${server.url}/`);
  await page.waitForLoadState('load');
  await page.waitForTimeout(2600);
  console.log('renderer:', await page.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl'); const ext = gl.getExtension('WEBGL_debug_renderer_info'); return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : 'unknown'; }));
  await shot(page, 'hero-idle');
  await page.mouse.move(260, 300, { steps: 12 });
  await page.waitForTimeout(1500);
  await shot(page, 'hero-left');
  await page.mouse.move(1180, 520, { steps: 12 });
  await page.waitForTimeout(1500);
  await shot(page, 'hero-right');
  console.log('hero idle  :', JSON.stringify(await pacing(page, 2000, 'idle')));
  console.log('hero canvas still up:', await page.evaluate(() => !document.querySelector('[data-hero-canvas]').hidden));
  console.log('scrolling  :', JSON.stringify(await pacing(page, 4200, 'scroll')));
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(500);
  console.log('scroll again:', JSON.stringify(await pacing(page, 4200, 'scroll')));

  await page.evaluate(() => { document.documentElement.style.scrollBehavior = 'auto'; document.getElementById('platforms').scrollIntoView(); });
  await page.waitForTimeout(1600);
  await shot(page, 'tabs-phone');
  await page.locator('#tab-pc').click();
  await page.waitForTimeout(480);
  await shot(page, 'tabs-pc-mid');
  await page.waitForTimeout(1500);
  await shot(page, 'tabs-pc-done');

  await page.evaluate(() => document.getElementById('offer').scrollIntoView());
  await page.waitForTimeout(3200);
  await shot(page, 'offer-en');
  await page.locator('[data-lang="pt-BR"]').first().click();
  // Freeze the rolling digits part-way so the picture does not depend on timing.
  await page.waitForSelector('.roll', { state: 'attached', timeout: 5000 });
  await page.evaluate(() => { for (const a of document.getAnimations()) if (String(a.animationName).startsWith('roll-')) { a.pause(); a.currentTime = 300; } });
  await shot(page, 'offer-roll-mid');
  await page.waitForTimeout(1800);
  await shot(page, 'offer-pt');

  await page.evaluate(() => document.getElementById('panels').scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(900);
  const box = await page.locator('.panel--buy').boundingBox();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 8 });
  await page.waitForTimeout(1500);
  await shot(page, 'panels-buy-hover');
  await context.close();
}
{
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await page.goto(`${server.url}/?lang=pt`);
  await page.waitForLoadState('load');
  await page.waitForTimeout(3000);
  await shot(page, 'phone-hero');
  console.log('phone idle :', JSON.stringify(await pacing(page, 2000, 'idle')));
  console.log('phone canvas up:', await page.evaluate(() => !document.querySelector('[data-hero-canvas]').hidden));
  await context.close();
}
await browser.close();
await server.close();
console.log('shots in', out);
