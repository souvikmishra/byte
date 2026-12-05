// The popup's mirror chart and copy, with no YouTube involved: popup.html is
// loaded on its own with a stubbed `chrome` whose active tab reports a Home feed.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect } = require('@playwright/test');

const POPUP = pathToFileURL(path.resolve(__dirname, '..', '..', 'popup', 'popup.html')).href;

function installChrome(arg) {
  const { status, data } = Array.isArray(arg) ? { status: { page: 'home', channelCounts: arg }, data: {} } : arg;
  const port = () => ({ postMessage() {}, disconnect() {}, onMessage: { addListener() {} }, onDisconnect: { addListener() {} } });
  window.chrome = {
    runtime: { lastError: undefined },
    storage: {
      local: { get(keys, cb) { cb({ ...data }); }, set(values, cb) { if (cb) cb(); } },
      onChanged: { addListener() {} },
    },
    tabs: {
      getCurrent(cb) { cb(undefined); },
      query(q, cb) { cb([{ id: 1, url: 'https://www.youtube.com/' }]); },
      connect: port,
      sendMessage(id, msg, cb) { setTimeout(() => cb({ sessionBlocked: 3, page: 'other', channelCounts: [], hidden: { shorts: 0, promos: 0 }, channel: null, ...status }), 10); },
      get(id, cb) { cb({ id, url: 'https://www.youtube.com/' }); },
      onActivated: { addListener() {} },
    },
  };
}

// 146 channels, 208 videos: the shape of a varied real feed.
const VARIED = [6, 5, 4, 4, 3, 3, 3, 3, ...Array(39).fill(2), ...Array(99).fill(1)];
const LOOP = [9, 8, 6, 5, 4, 4, 3, 2, 2, 1, 1, 1, 1, 1];

test('a varied feed keeps a visible chart and honest copy', async ({ page }) => {
  await page.addInitScript(installChrome, VARIED);
  await page.goto(POPUP);
  await expect(page.locator('#mirror-headline')).toHaveText('Varied feed');
  await expect(page.locator('#mirror-sub')).toHaveText('146 channels across 208 videos; your top 10 fill 16%');
  const bars = page.locator('#mirror-bars i');
  await expect(bars).toHaveCount(24);
  const widths = await bars.evaluateAll(els => els.map(e => e.offsetWidth));
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(4);
  await expect(page.locator('#mirror-bars .bars-more')).toHaveText('+122 more');
  await expect(page.locator('#mirror-bars i.top')).toHaveCount(0);
});

test('a loop feed names the repeat channels and marks them', async ({ page }) => {
  await page.addInitScript(installChrome, LOOP);
  await page.goto(POPUP);
  await expect(page.locator('#mirror-headline')).toHaveText('4 channels');
  await expect(page.locator('#mirror-bars i.top')).toHaveCount(4);
});

const open = async (page, status, data = {}) => {
  await page.addInitScript(installChrome, { status, data });
  await page.goto(POPUP);
};
const headline = page => page.locator('#mirror-headline');
const sub = page => page.locator('#mirror-sub');
const where = page => page.locator('#where');

test('subscriptions: mirror with the subscriptions feed wording', async ({ page }) => {
  await open(page, { page: 'subscriptions', channelCounts: LOOP });
  await expect(headline(page)).toHaveText('4 channels');
  await expect(sub(page)).toContainText('subscriptions feed');
  await expect(page.locator('#mirror-bars i.top')).toHaveCount(4);
  await expect(where(page)).toHaveText('your subscriptions feed');
  await expect(page.locator('#compare')).toBeEnabled();
});

test('home: header says your home feed', async ({ page }) => {
  await open(page, { page: 'home', channelCounts: LOOP });
  await expect(where(page)).toHaveText('your home feed');
});

test('channel in feed memory shows its share', async ({ page }) => {
  const memory = { source: 'home', at: Date.now() - 5 * 60000, total: 40, counts: { '/@kurzgesagt': 6, '/@other': 2 } };
  await open(page, { page: 'channel', channel: '/@kurzgesagt' }, { byte_feed_memory: memory });
  await expect(headline(page)).toHaveText('6 of 40');
  await expect(sub(page)).toHaveText('videos on your home feed came from this channel (5 min ago)');
  await expect(page.locator('#mirror-share')).toBeVisible();
  await expect(page.locator('#mirror-share-pct')).toHaveText('15%');
  await expect(page.locator('#window')).toHaveClass(/big/);
  await expect(page.locator('#mirror-bars')).toBeHidden();
  await expect(where(page)).toBeHidden();
});

test('channel not in feed memory', async ({ page }) => {
  const memory = { source: 'subscriptions', at: Date.now(), total: 40, counts: { '/@other': 2 } };
  await open(page, { page: 'channel', channel: '/@kurzgesagt' }, { byte_feed_memory: memory });
  await expect(headline(page)).toHaveText('Not in your feed lately');
  await expect(page.locator('#mirror-share')).toBeHidden();
  await expect(page.locator('#window')).not.toHaveClass(/big/);
  await expect(sub(page)).toHaveText('None of the 40 videos on your subscriptions feed last time came from this channel.');
});

test('watch page hints at Keep playing', async ({ page }) => {
  await open(page, { page: 'watch' });
  await expect(headline(page)).toHaveText('Keep playing is on');
  await expect(sub(page)).toHaveText('Search or browse; this video keeps playing in the corner.');
  await expect(page.locator('#compare')).toBeEnabled();
});

test('search shows what BYTE hid', async ({ page }) => {
  await open(page, { page: 'search', hidden: { shorts: 14, promos: 2 } });
  await expect(headline(page)).toHaveText('BYTE hid 14 Shorts here');
  await expect(sub(page)).toHaveText('and 2 promo shelves');
  await expect(where(page)).toBeHidden();
});

test('nothing hidden says so', async ({ page }) => {
  await open(page, { page: 'other' });
  await expect(headline(page)).toHaveText('Nothing to hide here');
  await expect(sub(page)).toHaveText('BYTE is on and keeps watching as the page loads.');
});
