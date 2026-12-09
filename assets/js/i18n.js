// English is baked into the HTML; this swaps text in place for pt-BR and back.
import en from './i18n/en.js';
import ptBR from './i18n/pt-BR.js';

export const LANGS = ['en', 'pt-BR'];
const DICTS = { en, 'pt-BR': ptBR };
const STORE_KEY = 'mc.lang';
const listeners = new Set();
let current = 'en';

function normalise(value) {
  if (typeof value !== 'string') return null;
  const v = value.trim().toLowerCase();
  if (v === 'en') return 'en';
  if (v === 'pt' || v === 'pt-br' || v === 'pt_br') return 'pt-BR';
  return null;
}

export function resolveLang(search, stored) {
  let fromUrl = null;
  try { fromUrl = normalise(new URLSearchParams(search || '').get('lang')); } catch { /* malformed query */ }
  return fromUrl ?? normalise(stored) ?? 'en';
}

export function readStoredLang() {
  try { return localStorage.getItem(STORE_KEY); } catch { return null; }
}

export function currentLang() { return current; }

export function t(key, lang = current) {
  return DICTS[lang]?.[key] ?? DICTS.en[key] ?? '';
}

export function onLangChange(cb) { listeners.add(cb); }

export function applyLang(lang, root = document) {
  const next = DICTS[lang] ? lang : 'en';
  const dict = DICTS[next];
  current = next;

  for (const el of root.querySelectorAll('[data-i18n]')) {
    const v = dict[el.dataset.i18n];
    if (v != null) el.textContent = v;
  }
  // Strings with inline markup; every value comes from our own dictionaries.
  for (const el of root.querySelectorAll('[data-i18n-html]')) {
    const v = dict[el.dataset.i18nHtml];
    if (v != null) el.innerHTML = v;
  }
  for (const el of root.querySelectorAll('[data-i18n-attr]')) {
    for (const pair of el.dataset.i18nAttr.split(';')) {
      const [attr, key] = pair.split(':').map((s) => s.trim());
      if (attr && key && dict[key] != null) el.setAttribute(attr, dict[key]);
    }
  }
  for (const btn of root.querySelectorAll('[data-lang]')) {
    btn.setAttribute('aria-pressed', String(btn.dataset.lang === next));
  }
  (root.ownerDocument ?? root).documentElement.lang = next;
  try { localStorage.setItem(STORE_KEY, next); } catch { /* private mode */ }
  for (const cb of listeners) cb(next);
}
