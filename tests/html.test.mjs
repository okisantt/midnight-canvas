import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import en from '../assets/js/i18n/en.js';
import pt from '../assets/js/i18n/pt-BR.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const PAGES = ['index.html', 'legal/index.html', 'thanks/index.html', '404.html'].filter((p) => existsSync(path.join(ROOT, p)));

function i18nKeys(html) {
  const keys = new Set();
  for (const m of html.matchAll(/data-i18n(?:-html)?="([^"]+)"/g)) keys.add(m[1]);
  for (const m of html.matchAll(/data-i18n-attr="([^"]+)"/g))
    for (const pair of m[1].split(';')) { const key = pair.split(':')[1]?.trim(); if (key) keys.add(key); }
  return keys;
}
function tags(html, name) { return [...html.matchAll(new RegExp(`<${name}\\b[^>]*>`, 'g'))].map((m) => m[0]); }

test('the main page exists', () => assert.ok(PAGES.includes('index.html')));

for (const page of PAGES) {
  test(`${page}: every translation key exists in both dictionaries`, () => {
    const keys = i18nKeys(read(page));
    assert.ok(page === '404.html' || keys.size > 0, 'page has no translatable text');
    for (const k of keys) {
      assert.ok(k in en, `en is missing "${k}"`);
      assert.ok(k in pt, `pt-BR is missing "${k}"`);
    }
  });
  test(`${page}: every image has alt, width and height`, () => {
    for (const tag of tags(read(page), 'img')) {
      assert.match(tag, /\salt="[^"]*"/, `no alt: ${tag}`);
      assert.match(tag, /\swidth="\d+"/, `no width: ${tag}`);
      assert.match(tag, /\sheight="\d+"/, `no height: ${tag}`);
    }
  });
  test(`${page}: every local file it references exists`, () => {
    const html = read(page);
    const dir = path.dirname(path.join(ROOT, page));
    for (const m of html.matchAll(/(?:src|href)="([^"#?]+)(?:[#?][^"]*)?"/g)) {
      const ref = m[1];
      if (/^(https?:|mailto:|data:)/.test(ref)) continue;
      // Absolute paths point at the GitHub Pages project root.
      const file = ref.startsWith('/midnight-canvas/') ? path.join(ROOT, ref.slice('/midnight-canvas/'.length)) : path.join(dir, ref);
      const target = existsSync(file) && statSync(file).isDirectory() ? path.join(file, 'index.html') : file;
      assert.ok(existsSync(target), `${page} points to a missing file: ${ref}`);
    }
  });
}

test('every buy link has a destination without JavaScript', () => {
  const links = tags(read('index.html'), 'a').filter((t) => /\bdata-buy\b/.test(t));
  assert.ok(links.length >= 3, 'expected several buy links');
  for (const tag of links) assert.match(tag, /\shref="[^"]+"/, `buy link without href: ${tag}`);
});

test('every buy link opens the Stripe checkout, the same one the script uses', async () => {
  const { CONFIG } = await import('../assets/js/config.js');
  assert.match(CONFIG.stripeUrl, /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9]+$/, 'CONFIG.stripeUrl is not a Stripe payment link');
  const links = tags(read('index.html'), 'a').filter((t) => /\bdata-buy\b/.test(t));
  assert.equal(links.length, 4, 'expected the four buy links');
  for (const tag of links) {
    const href = tag.match(/\shref="([^"]+)"/)?.[1];
    assert.equal(href, CONFIG.stripeUrl, `buy link does not open the checkout: ${tag}`);
  }
});

test('the page has a share image that exists', () => {
  const m = read('index.html').match(/property="og:image"\s+content="([^"]+)"/);
  assert.ok(m, 'og:image missing');
  const file = m[1].replace(/^https?:\/\/[^/]+\//, '');
  assert.ok(existsSync(path.join(ROOT, file)), `share image missing: ${file}`);
});

test('the page ships in English with the real price', () => {
  const html = read('index.html');
  assert.match(html, /<html[^>]*\slang="en"/);
  assert.match(html, /data-price[^>]*>\$8</);
});

test('legal page states the refund rule in both languages', () => {
  const html = read('legal/index.html');
  assert.match(html, /except where required by law/);
  assert.match(html, /exceto quando a lei exigir/);
});

test('nothing private is in the public site', () => {
  const TEXT = /\.(html|css|js|mjs|json|xml|txt|svg|md)$/;
  const SKIP = new Set(['node_modules', '.git', '.shots', 'tests', 'package-lock.json']);
  const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    SKIP.has(e.name) ? [] : e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]);
  for (const file of walk(ROOT).filter((f) => TEXT.test(f))) {
    const body = readFileSync(file, 'utf8');
    assert.doesNotMatch(body, /drive\.google\.com\/file/, `${file} contains a Drive file link`);
    assert.doesNotMatch(body, /@gmail\.com/, `${file} contains an e-mail address`);
  }
  const full = walk(ROOT).filter((f) => /Midnight-Canvas-(EN|PT-BR)\.pdf$/.test(f));
  assert.deepEqual(full, [], 'the full e-book must never be inside site/');
});
