// Page boot: language and price first (they must always work), then motion.
import { CONFIG } from './config.js';
import { applyLang, onLangChange, readStoredLang, resolveLang } from './i18n.js';
import { formatPrice } from './price.js';
import { rollTo } from './price-roll.js';
import * as tabs from './tabs.js';
import * as reveal from './reveal.js';
import * as rain from './rain.js';
import * as heroDepth from './hero-depth.js';
import * as cursor from './cursor.js';
import * as panels from './panels.js';

const root = document.documentElement;
const base = root.dataset.root ?? '';

// ── Language and price ───────────────────────────────────────────
let shownPrice = null;
let rolling = false;         // switched on with motion

function renderPrice(lang) {
  const text = formatPrice(lang);
  if (text === shownPrice) return;
  for (const el of document.querySelectorAll('[data-price]')) {
    if (rolling && el.hasAttribute('data-price-roll')) rollTo(el, text); else el.textContent = text;
  }
  shownPrice = text;
}

function renderLinks(lang) {
  for (const a of document.querySelectorAll('[data-sample]')) a.setAttribute('href', base + CONFIG.sample[lang]);
  if (CONFIG.stripeUrl) for (const a of document.querySelectorAll('[data-buy]')) a.setAttribute('href', CONFIG.stripeUrl);
}

onLangChange((lang) => {
  renderLinks(lang);
  renderPrice(lang);
});

for (const btn of document.querySelectorAll('[data-lang]')) {
  btn.addEventListener('click', () => applyLang(btn.dataset.lang));
}
shownPrice = document.querySelector('[data-price]')?.textContent ?? null;
applyLang(resolveLang(location.search, readStoredLang()));

// ── Top bar: solid once the page moves, and it marks the section being read ──
function initNav() {
  const nav = document.querySelector('[data-nav]');
  if (!nav) return;
  let queued = 0;
  const update = () => { queued = 0; nav.classList.toggle('is-stuck', window.scrollY > 40); };
  window.addEventListener('scroll', () => { if (!queued) queued = requestAnimationFrame(update); }, { passive: true });
  update();

  const links = new Map();
  for (const a of nav.querySelectorAll('.nav__links a[href^="#"]')) {
    const section = document.getElementById(a.getAttribute('href').slice(1));
    if (section) links.set(section, a);
  }
  if (!links.size || !('IntersectionObserver' in window)) return;
  const inView = new Set();
  // A section counts as "being read" while it crosses the middle of the window.
  const watcher = new IntersectionObserver((entries) => {
    for (const entry of entries) { if (entry.isIntersecting) inView.add(entry.target); else inView.delete(entry.target); }
    for (const [section, a] of links) {
      if (inView.has(section)) a.setAttribute('aria-current', 'true'); else a.removeAttribute('aria-current');
    }
  }, { rootMargin: '-50% 0px -50% 0px' });
  for (const section of links.keys()) watcher.observe(section);
}

// ── Motion ───────────────────────────────────────────────────────
function hasWebGL() {
  try {
    const gl = document.createElement('canvas').getContext('webgl');
    if (!gl) return false;
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch { return false; }
}

// off: the visitor asked for less motion. lite: phones, modest hardware, no WebGL. full: everything.
function motionMode() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return 'off';
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const modest = typeof navigator.deviceMemory === 'number' && navigator.deviceMemory <= 4;
  return coarse || modest || !hasWebGL() ? 'lite' : 'full';
}

function startMotion(mode) {
  const hero = document.querySelector('[data-hero]');
  reveal.init(document, { parallax: mode === 'full' });
  if (hero) {
    rain.init(hero, { count: mode === 'full' ? 170 : 80 });
    heroDepth.init(hero, { mode });
  }
  cursor.init(root);
  const closing = document.querySelector('[data-panels]');
  if (closing) panels.init(closing);
  rolling = true;
}

initNav();
const tablist = document.querySelector('[data-tabs]');
if (tablist) tabs.init(tablist, { media: document.querySelector('[data-tab-media]'), label: document.querySelector('[data-tab-jp]') });

const mode = motionMode();
root.dataset.motion = mode;
if (mode !== 'off') {
  // If motion fails for any reason, the page falls back to its complete, still form.
  try { startMotion(mode); } catch { root.dataset.motion = 'off'; }
}
