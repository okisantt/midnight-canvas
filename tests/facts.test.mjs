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
