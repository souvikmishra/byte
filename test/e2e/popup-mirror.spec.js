// The popup's mirror chart and copy, with no YouTube involved: popup.html is
// loaded on its own with a stubbed `chrome` whose active tab reports a Home feed.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect } = require('@playwright/test');

const POPUP = pathToFileURL(path.resolve(__dirname, '..', '..', 'popup', 'popup.html')).href;

function installChrome(counts) {
  const port = () => ({ postMessage() {}, disconnect() {}, onMessage: { addListener() {} }, onDisconnect: { addListener() {} } });
  window.chrome = {
    runtime: { lastError: undefined },
    storage: {
      local: { get(keys, cb) { cb({}); }, set(values, cb) { if (cb) cb(); } },
      onChanged: { addListener() {} },
    },
    tabs: {
      getCurrent(cb) { cb(undefined); },
      query(q, cb) { cb([{ id: 1, url: 'https://www.youtube.com/' }]); },
      connect: port,
      sendMessage(id, msg, cb) { setTimeout(() => cb({ sessionBlocked: 3, page: 'home', channelCounts: counts }), 10); },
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
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(2);
  await expect(page.locator('#mirror-bars .bars-more')).toHaveText('+122 more');
  await expect(page.locator('#mirror-bars i.top')).toHaveCount(0);
});

test('a loop feed names the repeat channels and marks them', async ({ page }) => {
  await page.addInitScript(installChrome, LOOP);
  await page.goto(POPUP);
  await expect(page.locator('#mirror-headline')).toHaveText('4 channels');
  await expect(page.locator('#mirror-bars i.top')).toHaveCount(4);
});
