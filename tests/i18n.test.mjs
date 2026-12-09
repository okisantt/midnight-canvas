import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveLang } from '../assets/js/i18n.js';
import en from '../assets/js/i18n/en.js';
import pt from '../assets/js/i18n/pt-BR.js';

test('resolveLang defaults to English', () => assert.equal(resolveLang('', null), 'en'));
test('resolveLang accepts ?lang=pt', () => assert.equal(resolveLang('?lang=pt', null), 'pt-BR'));
test('resolveLang lets the URL beat the saved choice', () => {
  assert.equal(resolveLang('?lang=pt-BR', 'en'), 'pt-BR');
  assert.equal(resolveLang('?lang=en', 'pt-BR'), 'en');
});
test('resolveLang uses the saved choice', () => assert.equal(resolveLang('', 'pt-BR'), 'pt-BR'));
test('resolveLang ignores unknown values', () => {
  assert.equal(resolveLang('?lang=xx', 'zz'), 'en');
  assert.equal(resolveLang('?lang=', null), 'en');
  assert.equal(resolveLang('?other=pt', null), 'en');
});

test('dictionaries have identical keys', () => {
  assert.deepEqual(Object.keys(pt).sort(), Object.keys(en).sort());
});
test('dictionaries have no empty values', () => {
  for (const [name, d] of [['en', en], ['pt-BR', pt]])
    for (const [k, v] of Object.entries(d)) assert.ok(typeof v === 'string' && v.trim().length > 0, `${name}.${k} is empty`);
});
test('dictionaries are not empty', () => assert.ok(Object.keys(en).length > 0));
