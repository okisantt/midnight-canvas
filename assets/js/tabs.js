// Accessible tabs: click, arrow keys, Home and End. The text cross-fades and the
// matching picture wipes in over the previous one (both done in CSS).

const LEAVE_MS = 1200;

/** @param {Element} tablist @param {{media?: Element|null, label?: Element|null}} [opts] @returns {() => void} */
export function init(tablist, { media = null, label = null } = {}) {
  const tabs = [...tablist.querySelectorAll('[role="tab"]')];
  if (!tabs.length) return () => {};
  const images = media ? [...media.querySelectorAll('[data-tab-img]')] : [];
  const panelOf = (tab) => document.getElementById(tab.getAttribute('aria-controls'));
  let leaveTimer = 0;

  function select(tab, { focus = false } = {}) {
    for (const other of tabs) {
      const on = other === tab;
      other.setAttribute('aria-selected', String(on));
      other.tabIndex = on ? 0 : -1;
      panelOf(other)?.classList.toggle('is-active', on);
    }
    const panel = panelOf(tab);
    const next = images.find((img) => img.dataset.tabImg === panel?.dataset.key);
    const current = images.find((img) => img.classList.contains('is-active'));
    if (next && next !== current) {
      clearTimeout(leaveTimer);
      for (const img of images) img.classList.remove('is-leaving');
      // The outgoing picture stays put underneath while the new one wipes in.
      current?.classList.add('is-leaving');
      current?.classList.remove('is-active');
      next.classList.add('is-active');
      leaveTimer = setTimeout(() => current?.classList.remove('is-leaving'), LEAVE_MS);
    }
    if (label && panel?.dataset.jp) label.textContent = panel.dataset.jp;
    if (focus) tab.focus();
  }

  function onClick(e) {
    const tab = e.target instanceof Element ? e.target.closest('[role="tab"]') : null;
    if (tab && tabs.includes(tab)) select(tab);
  }

  function onKey(e) {
    const at = tabs.indexOf(document.activeElement);
    if (at < 0) return;
    let to = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') to = (at + 1) % tabs.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') to = (at - 1 + tabs.length) % tabs.length;
    else if (e.key === 'Home') to = 0;
    else if (e.key === 'End') to = tabs.length - 1;
    if (to === null) return;
    e.preventDefault();
    select(tabs[to], { focus: true });
  }

  // The hidden pictures are lazy and clipped away, so the browser would never fetch
  // them on its own. Fetch them shortly before the section comes into view.
  let near = null;
  if (images.length && 'IntersectionObserver' in window) {
    near = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      near.disconnect();
      for (const img of images) {
        img.loading = 'eager';
        img.decode?.().catch(() => {});
      }
    }, { rootMargin: '900px 0px' });
    near.observe(media);
  }

  tablist.addEventListener('click', onClick);
  tablist.addEventListener('keydown', onKey);

  return () => {
    clearTimeout(leaveTimer);
    near?.disconnect();
    tablist.removeEventListener('click', onClick);
    tablist.removeEventListener('keydown', onKey);
  };
}
