// Page boot: language, price, and (when allowed) motion.
import { CONFIG } from './config.js';
import { applyLang, currentLang, onLangChange, readStoredLang, resolveLang } from './i18n.js';
import { formatPrice, getUsdBrl } from './price.js';

const root = document.documentElement;
const base = root.dataset.root ?? '';
let rate = CONFIG.fallbackUsdBrl;
let rateRequested = false;
let roll = null; // set by motion: (el, text) => void

function renderPrice(lang) {
  const text = formatPrice(lang, CONFIG.priceUsd, rate);
  for (const el of document.querySelectorAll('[data-price]')) {
    if (el.textContent === text) continue;
    if (roll && el.hasAttribute('data-price-roll')) roll(el, text); else el.textContent = text;
  }
  for (const el of document.querySelectorAll('[data-approx]')) el.hidden = lang !== 'pt-BR';
}

function renderLinks(lang) {
  for (const a of document.querySelectorAll('[data-sample]')) a.setAttribute('href', base + CONFIG.sample[lang]);
  if (CONFIG.stripeUrl) for (const a of document.querySelectorAll('[data-buy]')) a.setAttribute('href', CONFIG.stripeUrl);
}

onLangChange((lang) => {
  renderPrice(lang);
  renderLinks(lang);
  // The exchange rate is only requested when someone actually reads in Portuguese.
  if (lang === 'pt-BR' && !rateRequested) {
    rateRequested = true;
    getUsdBrl().then((r) => { rate = r.rate; renderPrice(currentLang()); });
  }
});

for (const btn of document.querySelectorAll('[data-lang]')) {
  btn.addEventListener('click', () => applyLang(btn.dataset.lang));
}
applyLang(resolveLang(location.search, readStoredLang()));

export function setPriceRoll(fn) { roll = fn; }
