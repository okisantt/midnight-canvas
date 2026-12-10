// Rain over the hero: three layers of slanted streaks on a 2D canvas.

const SLANT = 0.14;   // sideways travel per unit of fall
const LAYERS = [
  { share: 0.5, length: 16, speed: 560, alpha: 0.16, width: 0.7 },   // far
  { share: 0.33, length: 30, speed: 900, alpha: 0.26, width: 1 },
  { share: 0.17, length: 54, speed: 1380, alpha: 0.4, width: 1.4 },  // near
];

/** @param {Element} hero @param {{count?: number}} [opts] @returns {() => void} */
export function init(hero, { count = 170 } = {}) {
  const canvas = hero.querySelector('[data-rain]');
  const ctx = canvas?.getContext('2d');
  if (!ctx) return () => {};

  let w = 0, h = 0, running = false, raf = 0, last = 0, onScreen = true;
  let layers = [];

  function place(drop, layer, anywhere) {
    drop.x = Math.random() * (w + h * SLANT);
    drop.y = anywhere ? Math.random() * (h + layer.length) : -Math.random() * h * 0.35;
    drop.k = 0.8 + Math.random() * 0.4;   // each streak falls at its own pace
  }

  function resize() {
    const box = hero.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    w = Math.max(1, Math.round(box.width));
    h = Math.max(1, Math.round(box.height));
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineCap = 'round';
    // Bigger windows get more streaks, within reason.
    const total = Math.round(count * Math.min(1.6, Math.max(0.5, (w * h) / (1440 * 900))));
    layers = LAYERS.map((layer) => {
      const drops = Array.from({ length: Math.max(4, Math.round(total * layer.share)) }, () => ({ x: 0, y: 0, k: 1 }));
      for (const drop of drops) place(drop, layer, true);
      return { ...layer, drops };
    });
  }

  function frame(time) {
    raf = 0;
    if (!running) return;
    const dt = Math.min(0.05, (time - last) / 1000);
    last = time;
    ctx.clearRect(0, 0, w, h);
    for (const layer of layers) {
      ctx.beginPath();
      for (const drop of layer.drops) {
        const fall = layer.speed * drop.k * dt;
        drop.y += fall;
        drop.x -= fall * SLANT;
        if (drop.y - layer.length > h) place(drop, layer, false);
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x + layer.length * SLANT, drop.y - layer.length);
      }
      ctx.strokeStyle = `rgba(216, 204, 255, ${layer.alpha})`;
      ctx.lineWidth = layer.width;
      ctx.stroke();
    }
    raf = requestAnimationFrame(frame);
  }

  function sync() {
    const should = onScreen && !document.hidden;
    if (should && !running) {
      running = true;
      last = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!should && running) {
      running = false;
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }

  canvas.hidden = false;
  resize();
  const seen = new IntersectionObserver(([entry]) => { onScreen = entry.isIntersecting; sync(); });
  seen.observe(hero);
  const sized = new ResizeObserver(resize);
  sized.observe(hero);
  document.addEventListener('visibilitychange', sync);
  requestAnimationFrame(() => canvas.classList.add('is-ready'));
  sync();

  return () => {
    onScreen = false;
    sync();
    seen.disconnect();
    sized.disconnect();
    document.removeEventListener('visibilitychange', sync);
    canvas.classList.remove('is-ready');
    canvas.hidden = true;
  };
}
