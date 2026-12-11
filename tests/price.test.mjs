import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as price from '../assets/js/price.js';
import { CONFIG } from '../assets/js/config.js';

const source = readFileSync(new URL('../assets/js/price.js', import.meta.url), 'utf8');

test('the two prices are the ones the checkout charges', () => {
  assert.equal(CONFIG.priceUsd, 8);
  assert.equal(CONFIG.priceBrl, 46);
});

test('formatPrice en shows whole dollars', () => assert.equal(price.formatPrice('en'), '$8'));

test('formatPrice pt-BR shows the fixed price in reais with comma decimals', () =>
  assert.match(price.formatPrice('pt-BR'), /^R\$\s46,00$/));

test('formatPrice follows the prices it is given', () => {
  assert.equal(price.formatPrice('en', { priceUsd: 9.5, priceBrl: 50 }), '$9.50');
  assert.match(price.formatPrice('pt-BR', { priceUsd: 9.5, priceBrl: 49.9 }), /^R\$\s49,90$/);
});

test('an unknown language gets the dollar price', () => assert.equal(price.formatPrice('fr'), '$8'));

test('the price needs no exchange-rate service', () => {
  assert.deepEqual(Object.keys(price), ['formatPrice']);
  assert.doesNotMatch(source, /fetch|https?:\/\/|localStorage/);
  assert.ok(!('fallbackUsdBrl' in CONFIG) && !('rateTtlMs' in CONFIG), 'exchange-rate settings left in CONFIG');
});
