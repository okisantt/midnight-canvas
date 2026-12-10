// Post-payment page. The address carries the two file ids (…/thanks/?en=<id>&pt=<id>);
// this turns well-formed ids into download links and shows a clear message otherwise.

const FILE_ID = /^[A-Za-z0-9_-]{25,60}$/;

/** @param {string} search the query string, with or without "?" @returns {{en: string|null, pt: string|null}} */
export function parseDelivery(search) {
  let params;
  try { params = new URLSearchParams(search ?? ''); } catch { return { en: null, pt: null }; }
  const pick = (name) => {
    const value = params.get(name);
    return typeof value === 'string' && FILE_ID.test(value) ? value : null;
  };
  return { en: pick('en'), pt: pick('pt') };
}

/** @param {string} id @returns {string} */
export function driveDownloadUrl(id) {
  if (!FILE_ID.test(id)) throw new TypeError('not a file id');
  return `https://drive.google.com/uc?export=download&id=${id}`;
}

function show(doc, search) {
  const ids = parseDelivery(search);
  let count = 0;
  for (const key of ['en', 'pt']) {
    const link = doc.querySelector(`[data-download="${key}"]`);
    if (!link || !ids[key]) continue;
    link.setAttribute('href', driveDownloadUrl(ids[key]));
    link.closest('li').hidden = false;
    count += 1;
  }
  const set = (name, visible) => { const el = doc.querySelector(`[data-thanks="${name}"]`); if (el) el.hidden = !visible; };
  set('ready', count > 0);
  set('partial', count === 1);
  set('missing', count === 0);
}

if (typeof document !== 'undefined') show(document, window.location.search);
