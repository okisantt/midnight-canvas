// The two closing panels: the one under the pointer (or holding focus) grows, the
// other steps back, and the picture drifts a little against the pointer.

/** @param {Element} root the section holding the panels @returns {() => void} */
export function init(root) {
  const panels = [...root.querySelectorAll('.panel')];
  if (panels.length < 2) return () => {};
  let raf = 0, pending = null;

  function activate(panel) {
    for (const p of panels) p.classList.toggle('is-active', p === panel);
    root.classList.toggle('is-engaged', Boolean(panel));
  }

  function drift() {
    raf = 0;
    if (!pending) return;
    const { panel, x, y } = pending;
    const box = panel.getBoundingClientRect();
    panel.style.setProperty('--mx', ((x - box.left) / box.width - 0.5).toFixed(3));
    panel.style.setProperty('--my', ((y - box.top) / box.height - 0.5).toFixed(3));
  }

  const panelAt = (e) => (e.target instanceof Element ? e.target.closest('.panel') : null);
  function onOver(e) { if (e.pointerType !== 'touch') activate(panelAt(e)); }
  function onOut(e) { if (!root.contains(e.relatedTarget)) activate(null); }
  function onMove(e) {
    const panel = panelAt(e);
    if (!panel || e.pointerType === 'touch') return;
    pending = { panel, x: e.clientX, y: e.clientY };
    if (!raf) raf = requestAnimationFrame(drift);
  }
  function onFocusIn(e) { activate(panelAt(e)); }
  function onFocusOut(e) { if (!root.contains(e.relatedTarget)) activate(null); }

  root.addEventListener('pointerover', onOver);
  root.addEventListener('pointerout', onOut);
  root.addEventListener('pointermove', onMove, { passive: true });
  root.addEventListener('focusin', onFocusIn);
  root.addEventListener('focusout', onFocusOut);

  return () => {
    cancelAnimationFrame(raf);
    root.removeEventListener('pointerover', onOver);
    root.removeEventListener('pointerout', onOut);
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('focusin', onFocusIn);
    root.removeEventListener('focusout', onFocusOut);
    activate(null);
  };
}
