// Rolls a price from one text to another, character by character, like a counter.
// Screen readers get the new price as plain text the whole time.

const DURATION_MS = 720;
const STAGGER_MS = 40;
const timers = new WeakMap();
const shown = new WeakMap();

const glyph = (ch) => (/\s/.test(ch) ? ' ' : ch);

function span(className, text) {
  const el = document.createElement('span');
  el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}

/** @param {Element} el @param {string} text */
export function rollTo(el, text) {
  const from = [...(shown.get(el) ?? el.textContent)];
  const to = [...text];
  clearTimeout(timers.get(el));
  shown.set(el, text);

  const view = span('roll');
  view.setAttribute('aria-hidden', 'true');
  const columns = Math.max(from.length, to.length);
  for (let i = 0; i < columns; i += 1) {
    // Old and new characters share a column, counted from the left edge where the price starts.
    const next = to[i];
    const old = from[i];
    const col = span('roll__col');
    col.style.setProperty('--i', String(i));
    if (next !== undefined && old !== undefined && glyph(next) === glyph(old)) {
      col.append(span('roll__keep', glyph(next)));
    } else {
      if (next !== undefined) col.append(span('roll__in', glyph(next)));
      // A leftover old character keeps its place in the line while it leaves.
      if (old !== undefined) col.append(span(next !== undefined ? 'roll__out' : 'roll__out roll__out--flow', glyph(old)));
    }
    view.append(col);
  }
  el.replaceChildren(span('sr-only', text), view);

  timers.set(el, setTimeout(() => { el.textContent = text; shown.delete(el); }, DURATION_MS + STAGGER_MS * columns + 160));
}
