import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { parseDelivery, driveDownloadUrl } from '../assets/js/thanks.js';

const ID = '1AbC_dEf-GhIjKlMnOpQrStUvWxYz0123';

test('both ids', () => assert.deepEqual(parseDelivery(`?en=${ID}&pt=${ID}`), { en: ID, pt: ID }));
test('missing', () => assert.deepEqual(parseDelivery(''), { en: null, pt: null }));
test('one valid', () => assert.deepEqual(parseDelivery(`?en=${ID}`), { en: ID, pt: null }));
test('rejects injection and short ids', () => {
  for (const bad of ['abc', '<script>', 'javascript:alert(1)', ID + '&x=<b>', 'https://evil.example/x'])
    assert.equal(parseDelivery('?en=' + encodeURIComponent(bad)).en, null);
});
test('rejects ids that are too long, empty or repeated with a bad first value', () => {
  assert.equal(parseDelivery('?en=' + 'a'.repeat(61)).en, null);
  assert.equal(parseDelivery('?en=').en, null);
  assert.equal(parseDelivery(`?en=bad&en=${ID}`).en, null);
});
test('survives a malformed query string', () => {
  assert.deepEqual(parseDelivery('?en=%E0%A4%A'), { en: null, pt: null });
  assert.deepEqual(parseDelivery(undefined), { en: null, pt: null });
});
test('download url', () => assert.equal(driveDownloadUrl(ID), `https://drive.google.com/uc?export=download&id=${ID}`));

test('the download page is hidden from search engines and leaks no referrer', () => {
  const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'thanks', 'index.html'), 'utf8');
  assert.match(html, /<meta name="robots" content="noindex[^"]*">/);
  assert.match(html, /<meta name="referrer" content="no-referrer">/);
  assert.doesNotMatch(html, /drive\.google\.com\/[^"']*id=[A-Za-z0-9_-]{25,}/, 'no file id may be written into the page');
});
