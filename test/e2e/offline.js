// Offline harness: content.js against a fake YouTube page. https://www.youtube.com/
// is answered by page.route with a minimal page, `chrome` is stubbed, and
// lib/core.js + content.js are added as init scripts (document_start, like the
// manifest). SPA navigations are simulated the way YouTube does them (checked
// live): the URL change, yt-navigate-start, the old page hidden, yt-navigate-finish.
const fs = require('node:fs');
const path = require('node:path');
const { expect } = require('@playwright/test');

const ROOT = path.resolve(__dirname, '..', '..');
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8');

// Init scripts run before <html> exists; a content script at document_start
// runs once it does (with the document still loading). Wait for it.
const atDocumentStart = src => `(run => {
  if (document.documentElement) { run(); return; }
  new MutationObserver((_, o) => { if (document.documentElement) { o.disconnect(); run(); } })
    .observe(document, { childList: true });
})(() => {\n${src}\n});`;

function installChrome(stored) {
  window.__stored = { ...stored };
  window.__sets = [];
  window.chrome = {
    runtime: {
      lastError: undefined,
      onMessage: { addListener(fn) { window.__onMessage = fn; } },
      onConnect: { addListener() {} },
    },
    storage: {
      local: {
        get(keys, cb) { cb({ ...window.__stored }); },
        set(values) { window.__sets.push(values); Object.assign(window.__stored, values); },
      },
      onChanged: { addListener(fn) { window.__onChanged = fn; } },
    },
  };
  // A settings change as the popup makes it: storage, then storage.onChanged.
  window.__change = values => {
    Object.assign(window.__stored, values);
    const changes = Object.fromEntries(Object.entries(values).map(([k, v]) => [k, { newValue: v }]));
    window.__onChanged?.(changes, 'local');
  };
  // Page-building helpers, used from page.evaluate.
  const card = ch => `<ytd-rich-item-renderer><a href="/@${ch}">${ch}</a></ytd-rich-item-renderer>`;
  window.__cards = channels => channels.map(card).join('');
  window.__page = (subtype, inner) => {
    const el = document.createElement('ytd-browse');
    el.setAttribute('page-subtype', subtype);
    el.innerHTML = `<ytd-rich-grid-renderer><div id="contents">${inner}</div></ytd-rich-grid-renderer>`;
    return el;
  };
  // An in-app navigation as seen live: the URL changes, yt-navigate-start fires
  // (the old page still showing), the pages swap, yt-navigate-finish fires.
  window.__navigate = (url, show) => {
    history.pushState({}, '', url);
    document.dispatchEvent(new CustomEvent('yt-navigate-start'));
    const manager = document.querySelector('ytd-page-manager');
    for (const p of manager.children) p.hidden = true;
    if (!show.isConnected) manager.append(show);
    show.hidden = false;
    document.dispatchEvent(new CustomEvent('yt-navigate-finish'));
  };
  window.__status = () => new Promise(r => window.__onMessage({ type: 'GET_STATUS' }, {}, r));
  window.__memories = () => window.__sets.filter(v => 'byte_feed_memory' in v).map(v => v.byte_feed_memory);
}

const PAGE = '<!doctype html><html><head></head><body><ytd-app><ytd-page-manager id="page-manager"></ytd-page-manager></ytd-app></body></html>';

// Opens `url` on the fake page with the extension's content scripts. Returns
// the errors list (page errors and console.error), which tests expect empty.
async function open(page, url = 'https://www.youtube.com/', stored = {}) {
  await page.route('https://www.youtube.com/**', route => route.fulfill({ contentType: 'text/html', body: PAGE }));
  await page.addInitScript(installChrome, { byte_start_subs: false, ...stored });
  await page.addInitScript({ content: atDocumentStart(read('lib/core.js') + '\n' + read('content.js')) });
  const errors = [];
  page.on('pageerror', e => errors.push(e));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(url);
  return errors;
}

// Resolves once the observer's debounced tick has run: it marks a new Shorts shelf as seen.
let ticks = 0;
async function tick(page) {
  const id = `byte-test-tick-${++ticks}`;
  await page.evaluate(i => { const el = document.createElement('ytd-reel-shelf-renderer'); el.id = i; document.body.append(el); }, id);
  await expect(page.locator(`#${id}`)).toHaveAttribute('data-byte-seen', '1');
}

module.exports = { ROOT, read, open, tick };
