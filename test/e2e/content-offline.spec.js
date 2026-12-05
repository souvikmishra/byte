// content.js against a fake YouTube page, offline: https://www.youtube.com/ is
// answered by page.route with a minimal page, `chrome` is stubbed, and
// lib/core.js + content.js are added as init scripts (document_start, like the
// manifest). SPA navigations are simulated the way YouTube does them (checked
// live): the URL change, yt-navigate-start, the old page hidden, yt-navigate-finish.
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

// The bar's position: the page-subtype of the ytd-browse holding it, and
// whether it sits right before that page's grid #contents.
const barPlace = page => page.evaluate(() => {
  const bar = document.getElementById('byte-insight');
  if (!bar) return null;
  return { page: bar.closest('ytd-browse')?.getAttribute('page-subtype'), beforeGrid: bar.nextElementSibling?.id === 'contents' };
});

test('the channel bar moves to the grid of the page being shown', async ({ page }) => {
  const errors = await open(page, 'https://www.youtube.com/feed/subscriptions');
  await page.evaluate(() => {
    document.querySelector('ytd-page-manager').append(window.__page('subscriptions', window.__cards(['a', 'a', 'b'])));
  });
  await expect.poll(() => barPlace(page)).toEqual({ page: 'subscriptions', beforeGrid: true });
  // The logo: Home is a new ytd-browse; the Subscriptions one stays, hidden.
  await page.evaluate(() => window.__navigate('/', window.__page('home', window.__cards(['c', 'c', 'd']))));
  await expect.poll(() => barPlace(page)).toEqual({ page: 'home', beforeGrid: true });
  await expect(page.locator('#byte-insight .byte-ib-summary')).toContainText('2 channels');
  // And back again.
  await page.evaluate(() => window.__navigate('/feed/subscriptions', document.querySelector('ytd-browse[page-subtype="subscriptions"]')));
  await expect.poll(() => barPlace(page)).toEqual({ page: 'subscriptions', beforeGrid: true });
  expect(errors).toEqual([]);
});

test('feed memory: the first ticks before the grid renders do not hold back the first write', async ({ page }) => {
  const errors = await open(page);
  // An empty home page first (YouTube renders the grid later): ticks find no cards.
  await page.evaluate(() => document.querySelector('ytd-page-manager').append(window.__page('home', '')));
  await tick(page);
  expect(await page.evaluate(() => window.__memories().length)).toBe(0);
  await page.evaluate(() => { document.querySelector('#contents').innerHTML = window.__cards(['a', 'a', 'b']); });
  await expect.poll(() => page.evaluate(() => window.__memories().map(m => m.total))).toEqual([3]);
  expect(errors).toEqual([]);
});

test('feed memory: leaving the feed writes what it last showed, without waiting for the throttle', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => document.querySelector('ytd-page-manager').append(window.__page('home', window.__cards(['a', 'a', 'b']))));
  await expect.poll(() => page.evaluate(() => window.__memories().map(m => m.total))).toEqual([3]);
  // More of the feed loads within the throttle window, then the user leaves.
  await page.evaluate(() => { document.querySelector('#contents').insertAdjacentHTML('beforeend', window.__cards(['c', 'd'])); });
  await tick(page);
  expect(await page.evaluate(() => window.__memories().length)).toBe(1);
  await page.evaluate(() => window.__navigate('/@a', window.__page('channel', '')));
  const memories = await page.evaluate(() => window.__memories());
  expect(memories.map(m => [m.source, m.total])).toEqual([['home', 3], ['home', 5]]);
  expect(memories[1].counts).toEqual({ '/@a': 2, '/@b': 1, '/@c': 1, '/@d': 1 });
  // Leaving a page that is not a feed writes nothing.
  await page.evaluate(() => window.__navigate('/results?search_query=x', window.__page('search', '')));
  expect(await page.evaluate(() => window.__memories().length)).toBe(2);
  expect(errors).toEqual([]);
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

test('no rich grid: the tick never walks the channels', async ({ page }) => {
  const errors = await open(page, 'https://www.youtube.com/results?search_query=cat');
  await page.evaluate(() => {
    const el = document.createElement('ytd-search');
    el.innerHTML = '<ytd-rich-item-renderer><a href="/@a">a</a></ytd-rich-item-renderer>';
    document.querySelector('ytd-page-manager').append(el);
    // Count the walks: collectChannelData is the only reader of this selector.
    window.__walks = 0;
    const qsa = Element.prototype.querySelectorAll;
    Element.prototype.querySelectorAll = function (sel) {
      if (sel === 'ytd-rich-item-renderer') window.__walks++;
      return qsa.call(this, sel);
    };
  });
  await tick(page);
  expect(await page.evaluate(() => window.__walks)).toBe(0);
  await expect(page.locator('#byte-insight')).toHaveCount(0);
  expect(errors).toEqual([]);
});
