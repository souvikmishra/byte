// content.js against a fake YouTube page, offline: https://www.youtube.com/ is
// answered by page.route with a minimal page, `chrome` is stubbed, and
// lib/core.js + content.js are added as init scripts (document_start, like the
// manifest). SPA navigations are simulated the way YouTube does them: a
// yt-navigate-start, the URL change, the old page hidden, a yt-navigate-finish.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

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
      onChanged: { addListener() {} },
    },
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
  // An in-app navigation: start (old page still showing), URL, swap pages, finish.
  window.__navigate = (url, show) => {
    document.dispatchEvent(new CustomEvent('yt-navigate-start'));
    history.pushState({}, '', url);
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

// The bar's position: the page-subtype of the ytd-browse holding it, and
// whether it sits right before that page's grid #contents.
const barPlace = page => page.evaluate(() => {
  const bar = document.getElementById('byte-insight');
  if (!bar) return null;
  return { page: bar.closest('ytd-browse')?.getAttribute('page-subtype'), beforeGrid: bar.nextElementSibling?.id === 'contents' };
});

test('receipt counts distinct Shorts videos; the Shorts chip is not one', async ({ page }) => {
  const errors = await open(page, 'https://www.youtube.com/results?search_query=cat');
  await page.evaluate(() => {
    const el = document.createElement('ytd-search');
    const shorts = ['s1', 's2', 's3'].map(id => `<ytm-shorts-lockup-view-model><a href="/shorts/${id}"></a><a href="/shorts/${id}">t</a></ytm-shorts-lockup-view-model>`).join('');
    el.innerHTML = '<yt-chip-cloud-chip-renderer><span title="Shorts">Shorts</span></yt-chip-cloud-chip-renderer>'
      + `<grid-shelf-view-model>${shorts}</grid-shelf-view-model>`
      + '<ytd-video-renderer><a href="/shorts/s4"></a></ytd-video-renderer>'
      + '<ytd-video-renderer><a href="/watch?v=w1"></a></ytd-video-renderer>';
    document.querySelector('ytd-page-manager').append(el);
  });
  await expect.poll(() => page.evaluate(() => window.__status().then(s => s.hidden.shorts))).toBe(4);
  expect(errors).toEqual([]);
});
