import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import en from '../assets/js/i18n/en.js';
import pt from '../assets/js/i18n/pt-BR.js';
import { CONFIG } from '../assets/js/config.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(path.join(ROOT, rel), 'utf8');
const PAGES = ['index.html', 'legal/index.html', 'thanks/index.html', '404.html'].filter((p) => existsSync(path.join(ROOT, p)));

// What the built book really contains (the page counts are printed by the e-book build).
const BOOK = { chapters: 28, exercises: 93, pagesEn: 203, pagesPt: 216 };

const unescape = (s) => s.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&nbsp;/g, ' ');

test('both free samples are in the site and are real PDFs', () => {
  for (const lang of ['en', 'pt-BR']) {
    const file = path.join(ROOT, CONFIG.sample[lang]);
    assert.ok(existsSync(file), `missing sample: ${CONFIG.sample[lang]}`);
    assert.equal(readFileSync(file).subarray(0, 5).toString('latin1'), '%PDF-', `${CONFIG.sample[lang]} is not a PDF`);
    assert.ok(statSync(file).size < 3 * 1024 * 1024, `${CONFIG.sample[lang]} is too heavy for a sample`);
  }
});

test('the site states the real size of the book', () => {
  assert.match(en['fact.format.v'], new RegExp(`\\b${BOOK.pagesEn} pages\\b`));
  assert.match(pt['fact.format.v'], new RegExp(`\\b${BOOK.pagesPt} páginas`));
  assert.match(en['inside.body'], /twenty-eight chapters/);
  assert.match(pt['inside.body'], /vinte e oito capítulos/);
  assert.match(en['inside.body'], new RegExp(`\\b${BOOK.exercises} exercises\\b`));
  assert.match(pt['inside.body'], new RegExp(`\\b${BOOK.exercises} exercícios`));
  assert.match(read('index.html'), new RegExp(`data-stat="chapters">${BOOK.chapters}<`));
});

test('the English baked into the pages is the English of the dictionary', () => {
  for (const page of PAGES) {
    for (const m of read(page).matchAll(/<(\w+)\b[^>]*\sdata-i18n="([^"]+)"[^>]*>([^<]*)<\/\1>/g)) {
      const [, , key, text] = m;
      assert.equal(unescape(text).trim(), en[key], `${page}: the text of "${key}" differs from en.js`);
    }
  }
});

test('English text uses American spelling', () => {
  const BRITISH = /\b(colour\w*|licence\w*|favourite\w*|grey\w*|centre\w*|programme\w*|catalogue\w*|metre\w*|theatre\w*|(?:organis|recognis|customis|stylis|specialis)(?:e[ds]?|ing|ation)|(?:travell|modell|labell)\w+|cancell(?:ed|ing))\b/i;
  for (const [key, value] of Object.entries(en)) assert.doesNotMatch(value, BRITISH, `en.${key}: ${value}`);
  for (const page of PAGES) {
    // Only the English half of a page is checked: Portuguese blocks are marked with lang="pt-BR".
    const english = read(page).replace(/<(\w+)\b[^>]*\slang="pt-BR"[^>]*>[\s\S]*?<\/\1>/g, '');
    // What a person reads: the text between tags and the attributes that are shown or spoken.
    const spoken = [...english.matchAll(/\s(?:alt|title|aria-label|content|placeholder)="([^"]*)"/g)].map((m) => m[1]);
    const visible = [english.replace(/<(script|style)\b[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' '), ...spoken].join(' ');
    const hit = visible.match(BRITISH);
    assert.equal(hit, null, `${page}: British spelling "${hit?.[0]}"`);
  }
});

// The address the site is published at. Every absolute link to the site itself uses it.
const SITE = 'https://oki-artisti-digital.web.app/';

test('every absolute address of the site is the published one', () => {
  const html = read('index.html');
  assert.ok(html.includes(`<link rel="canonical" href="${SITE}">`), 'canonical');
  assert.ok(html.includes(`hreflang="pt-BR" href="${SITE}?lang=pt"`), 'hreflang pt-BR');
  assert.ok(html.includes(`property="og:url" content="${SITE}"`), 'og:url');
  assert.ok(html.includes(`property="og:image" content="${SITE}assets/img/og.jpg"`), 'og:image');
  assert.ok(read('legal/index.html').includes(`<link rel="canonical" href="${SITE}legal/">`), 'legal canonical');
  assert.ok(read('robots.txt').includes(`Sitemap: ${SITE}sitemap.xml`), 'robots.txt');
  const sitemap = read('sitemap.xml');
  assert.ok(sitemap.includes(`<loc>${SITE}</loc>`) && sitemap.includes(`<loc>${SITE}legal/</loc>`), 'sitemap.xml');
  assert.ok(read('README.md').includes(SITE), 'README.md');
  for (const file of [...PAGES, 'robots.txt', 'sitemap.xml', 'README.md']) {
    assert.doesNotMatch(read(file), /github\.io/, `${file} still gives the old address`);
  }
});

test('the price shown is the price charged, with no estimate', () => {
  assert.doesNotMatch(read('index.html'), /data-approx|≈/, 'the "approximately" mark is still in the page');
  assert.ok(en['price.note'].includes(`R$ ${CONFIG.priceBrl.toFixed(2)}`), `en price.note: ${en['price.note']}`);
  assert.ok(pt['price.note'].includes(`US$ ${CONFIG.priceUsd}`), `pt price.note: ${pt['price.note']}`);
  for (const page of PAGES) {
    assert.doesNotMatch(read(page), /exchange rate|cotação|câmbio|AwesomeAPI|Frankfurter|ExchangeRate/i, `${page} still talks about an exchange rate`);
  }
  assert.doesNotMatch(read('README.md'), /exchange rate/i, 'README.md still talks about an exchange rate');
});

test('the hosting setup publishes the pages and nothing else', () => {
  const hosting = JSON.parse(read('firebase.json')).hosting;
  assert.equal(hosting.public, '.');
  // '**/.*' leaves out hidden files; '**/.*/**' leaves out what is inside hidden folders (.git, .shots).
  for (const skip of ['**/node_modules/**', 'tests/**', 'tools/**', '**/.*', '**/.*/**', 'package.json', 'package-lock.json', 'README.md']) {
    assert.ok(hosting.ignore.includes(skip), `firebase.json does not leave out ${skip}`);
  }
  assert.equal(`https://${JSON.parse(read('.firebaserc')).projects.default}.web.app/`, SITE);
});
