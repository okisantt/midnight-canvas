import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatPrice, parseRate, getUsdBrl } from '../assets/js/price.js';

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); } };
}
const ok = (json) => ({ ok: true, json: async () => json });
const HOUR = 60 * 60 * 1000;

test('formatPrice en shows whole dollars', () => assert.equal(formatPrice('en', 8, 5.68), '$8'));
test('formatPrice pt-BR shows reais with comma decimals', () =>
  assert.match(formatPrice('pt-BR', 8, 5.68), /^R\$\s45,44$/));

test('parseRate reads awesomeapi bid', () => assert.equal(parseRate('awesome', { USDBRL: { bid: '5.6774' } }), 5.6774));
test('parseRate reads frankfurter', () => assert.equal(parseRate('frankfurter', { rates: { BRL: 5.6887 } }), 5.6887));
test('parseRate reads er-api', () => assert.equal(parseRate('erapi', { result: 'success', rates: { BRL: 5.7 } }), 5.7));
test('parseRate rejects garbage and out-of-range values', () => {
  for (const j of [null, {}, 'x', { USDBRL: { bid: 'abc' } }, { rates: { BRL: 0 } }, { rates: { BRL: -3 } }, { rates: { BRL: 900 } }, { rates: { BRL: NaN } }]) {
    assert.equal(parseRate('awesome', j), null);
    assert.equal(parseRate('frankfurter', j), null);
    assert.equal(parseRate('erapi', j), null);
  }
});

test('getUsdBrl falls back when every service fails', async () => {
  const r = await getUsdBrl({ fetchFn: async () => { throw new Error('down'); }, storage: memStorage(), now: () => 0 });
  assert.deepEqual(r, { rate: 5.68, source: 'fallback' });
});

test('getUsdBrl falls back on HTTP errors', async () => {
  const r = await getUsdBrl({ fetchFn: async () => ({ ok: false, json: async () => ({}) }), storage: memStorage(), now: () => 0 });
  assert.deepEqual(r, { rate: 5.68, source: 'fallback' });
});

test('getUsdBrl uses the second service when the first returns garbage', async () => {
  const fetchFn = async (url) => (url.includes('awesomeapi') ? ok({}) : ok({ rates: { BRL: 5.6887 } }));
  const r = await getUsdBrl({ fetchFn, storage: memStorage(), now: () => 0 });
  assert.deepEqual(r, { rate: 5.6887, source: 'frankfurter' });
});

test('getUsdBrl serves the cache inside the TTL and refetches after it', async () => {
  let calls = 0;
  const fetchFn = async () => { calls++; return ok({ USDBRL: { bid: '5.5' } }); };
  const storage = memStorage();
  let t = 0;
  const deps = { fetchFn, storage, now: () => t };
  assert.equal((await getUsdBrl(deps)).rate, 5.5);
  assert.equal(calls, 1);
  t = 1 * HOUR;
  const cached = await getUsdBrl(deps);
  assert.equal(calls, 1);
  assert.deepEqual(cached, { rate: 5.5, source: 'cache' });
  t = 7 * HOUR;
  await getUsdBrl(deps);
  assert.equal(calls, 2);
});

test('getUsdBrl never caches the fallback', async () => {
  let calls = 0;
  const storage = memStorage();
  const deps = { fetchFn: async () => { calls++; throw new Error('down'); }, storage, now: () => 0 };
  await getUsdBrl(deps);
  await getUsdBrl(deps);
  assert.equal(calls, 6);
});

test('getUsdBrl ignores a corrupt cache entry', async () => {
  const storage = memStorage();
  storage.setItem('mc.rate', '{not json');
  const r = await getUsdBrl({ fetchFn: async () => ok({ USDBRL: { bid: '5.61' } }), storage, now: () => 0 });
  assert.deepEqual(r, { rate: 5.61, source: 'awesome' });
});

test('getUsdBrl survives storage that throws', async () => {
  const storage = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
  const r = await getUsdBrl({ fetchFn: async () => ok({ USDBRL: { bid: '5.61' } }), storage, now: () => 0 });
  assert.deepEqual(r, { rate: 5.61, source: 'awesome' });
});

test('getUsdBrl gives up on a service that never answers', async () => {
  const fetchFn = () => new Promise(() => {});
  const started = Date.now();
  const r = await getUsdBrl({ fetchFn, storage: memStorage(), now: () => 0, timeoutMs: 30 });
  assert.deepEqual(r, { rate: 5.68, source: 'fallback' });
  assert.ok(Date.now() - started < 2000);
});
