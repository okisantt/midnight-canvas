// A small dot that replaces the pointer on mouse devices: it grows over links
// and stretches into a vertical pill while the page scrolls.

const INTERACTIVE = 'a, button, summary, [role="tab"], label';

/** @param {HTMLElement} root the <html> element @returns {() => void} */
export function init(root = document.documentElement) {
  const el = document.querySelector('[data-cursor]');
  if (!el || !window.matchMedia('(hover: hover) and (pointer: fine)').matches) return () => {};

  let x = 0, y = 0, cx = 0, cy = 0, raf = 0, live = false, scrollTimer = 0, last = 0;
  let lastScroll = window.scrollY;

  function tick(time) {
    raf = 0;
    const k = 1 - Math.exp(-Math.min(50, time - last || 16) * 0.024);
    last = time;
    cx += (x - cx) * k;
    cy += (y - cy) * k;
    el.style.transform = `translate3d(${cx.toFixed(1)}px, ${cy.toFixed(1)}px, 0)`;
    if (Math.abs(x - cx) > 0.1 || Math.abs(y - cy) > 0.1) raf = requestAnimationFrame(tick);
  }

  function onMove(e) {
    if (e.pointerType === 'touch') return;
    x = e.clientX;
    y = e.clientY;
    if (!live) { live = true; cx = x; cy = y; el.classList.add('is-live'); }
    el.classList.toggle('is-link', Boolean(e.target instanceof Element && e.target.closest(INTERACTIVE)));
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function onLeave() { live = false; el.classList.remove('is-live'); }
  function onDown() { el.classList.add('is-down'); }
  function onUp() { el.classList.remove('is-down'); }
  function onScroll() {
    const delta = window.scrollY - lastScroll;
    lastScroll = window.scrollY;
    if (!delta) return;
    el.style.setProperty('--scroll-shift', delta > 0 ? '9px' : '-9px');
    el.classList.add('is-scroll');
    clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => el.classList.remove('is-scroll'), 180);
  }

  root.dataset.cursor = 'on';
  window.addEventListener('pointermove', onMove, { passive: true });
  window.addEventListener('pointerdown', onDown, { passive: true });
  window.addEventListener('pointerup', onUp, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
  root.addEventListener('mouseleave', onLeave);

  return () => {
    delete root.dataset.cursor;
    cancelAnimationFrame(raf);
    clearTimeout(scrollTimer);
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerdown', onDown);
    window.removeEventListener('pointerup', onUp);
    window.removeEventListener('scroll', onScroll);
    root.removeEventListener('mouseleave', onLeave);
    el.classList.remove('is-live', 'is-link', 'is-scroll', 'is-down');
  };
}
