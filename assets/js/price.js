// Live USD→BRL price. Never throws and never blocks the page: every failure
// ends in the reserve rate from CONFIG.
import { CONFIG } from './config.js';

const SERVICES = [
  { source: 'awesome', url: 'https://economia.awesomeapi.com.br/json/last/USD-BRL' },
  { source: 'frankfurter', url: 'https://api.frankfurter.dev/v1/latest?base=USD&symbols=BRL' },
  { source: 'erapi', url: 'https://open.er-api.com/v6/latest/USD' },
];
const CACHE_KEY = 'mc.rate';
const MIN_RATE = 1;
const MAX_RATE = 50;

function validRate(n) {
  return typeof n === 'number' && Number.isFinite(n) && n >= MIN_RATE && n <= MAX_RATE ? n : null;
}

export function parseRate(source, json) {
  if (!json || typeof json !== 'object') return null;
  let raw;
  if (source === 'awesome') raw = json.USDBRL?.bid;
  else if (source === 'frankfurter' || source === 'erapi') raw = json.rates?.BRL;
  else return null;
  return validRate(typeof raw === 'string' ? Number(raw) : raw);
}

function defaultStorage() {
  try { return globalThis.localStorage ?? null; } catch { return null; }
}

function readCache(storage, now) {
  try {
    const entry = JSON.parse(storage.getItem(CACHE_KEY));
    const rate = validRate(entry?.rate);
    const age = now - entry?.at;
    return rate !== null && age >= 0 && age < CONFIG.rateTtlMs ? rate : null;
  } catch { return null; }
}

function writeCache(storage, entry) {
  try { storage.setItem(CACHE_KEY, JSON.stringify(entry)); } catch { /* private mode, quota */ }
}

async function ask(fetchFn, service, timeoutMs) {
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  let timer;
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => { ctrl?.abort(); resolve(null); }, timeoutMs);
  });
  const request = (async () => {
    try {
      const res = await fetchFn(service.url, { signal: ctrl?.signal, cache: 'no-store' });
      if (!res || !res.ok) return null;
      return parseRate(service.source, await res.json());
    } catch { return null; }
  })();
  try { return await Promise.race([request, timeout]); } finally { clearTimeout(timer); }
}

export async function getUsdBrl(deps = {}) {
  const fetchFn = deps.fetchFn ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
  const storage = deps.storage ?? defaultStorage();
  const now = deps.now ?? Date.now;
  const timeoutMs = deps.timeoutMs ?? 4000;

  const cached = storage ? readCache(storage, now()) : null;
  if (cached !== null) return { rate: cached, source: 'cache' };

  if (fetchFn) {
    for (const service of SERVICES) {
      const rate = await ask(fetchFn, service, timeoutMs);
      if (rate !== null) {
        if (storage) writeCache(storage, { rate, source: service.source, at: now() });
        return { rate, source: service.source };
      }
    }
  }
  return { rate: CONFIG.fallbackUsdBrl, source: 'fallback' };
}

const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function formatPrice(lang, usd, rate) {
  if (lang === 'pt-BR') return brl.format(usd * rate);
  return '$' + (Number.isInteger(usd) ? usd : usd.toFixed(2));
}
