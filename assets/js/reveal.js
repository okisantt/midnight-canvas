// Things rise into place as they scroll into view, the journey line draws itself,
// and pictures marked data-parallax drift a little slower than the page.

const STAGGER_MS = 90;

/** @param {ParentNode} root @param {{parallax?: boolean}} [opts] @returns {() => void} */
export function init(root = document, { parallax = true } = {}) {
  // Anything already scrolled past is shown at once, so jumping around never leaves gaps.
  function show(observer, entries, stagger) {
    let order = 0;
    for (const entry of entries) {
      const passed = entry.boundingClientRect.bottom <= 0;
      if (!entry.isIntersecting && !passed) continue;
      const el = entry.target;
      if (stagger) el.style.setProperty('--d', `${entry.isIntersecting ? Math.min(order++, 5) * STAGGER_MS : 0}ms`);
      el.classList.add('is-in');
      observer.unobserve(el);
    }
  }

  const items = new IntersectionObserver((entries) => show(items, entries, true), { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
  for (const el of root.querySelectorAll('[data-reveal]')) items.observe(el);

  const routes = new IntersectionObserver((entries) => show(routes, entries, false), { threshold: 0.35 });
  for (const el of root.querySelectorAll('[data-route]')) routes.observe(el);

  // Parallax: the picture is 12% taller than its frame and slides inside that slack.
  const layers = parallax ? [...root.querySelectorAll('[data-parallax]')] : [];
  let queued = 0;
  function update() {
    queued = 0;
    const vh = window.innerHeight;
    for (const img of layers) {
      const frame = img.parentElement.getBoundingClientRect();
      if (frame.bottom < -80 || frame.top > vh + 80) continue;
      const factor = Number.parseFloat(img.dataset.parallax) || 0.06;
      const slack = frame.height * 0.06;
      const fromCentre = frame.top + frame.height / 2 - vh / 2;
      const shift = Math.max(-slack, Math.min(slack, -fromCentre * factor));
      img.style.transform = `translate3d(0, ${(shift - slack).toFixed(1)}px, 0)`;
    }
  }
  function request() { if (!queued) queued = requestAnimationFrame(update); }
  if (layers.length) {
    window.addEventListener('scroll', request, { passive: true });
    window.addEventListener('resize', request, { passive: true });
    request();
  }

  return () => {
    items.disconnect();
    routes.disconnect();
    cancelAnimationFrame(queued);
    window.removeEventListener('scroll', request);
    window.removeEventListener('resize', request);
    for (const img of layers) img.style.transform = '';
  };
}
