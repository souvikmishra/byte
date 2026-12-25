// The old share link (site/index.html), offline: its address and BYTE's page are
// answered by page.route. Every device must be forwarded; preview bots, which
// don't run scripts, must still find the card.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

const html = fs.readFileSync(path.resolve(__dirname, '..', '..', 'site', 'index.html'), 'utf8');
const OLD = 'https://souvikmishra.github.io/byte/';
const PAGE = 'https://byte.avgweb.dev/';

const DEVICES = {
  'Chrome on Mac': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36',
  'Firefox on Windows': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0',
  'Safari on iPhone': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1',
  'Instagram on Android': 'Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/BP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 410.0.0.0 Android',
};

async function open(browser, { userAgent, js = true, url = OLD } = {}) {
  const context = await browser.newContext({ userAgent, javaScriptEnabled: js });
  await context.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: route.request().url().startsWith(OLD) ? html : '<title>new page</title>',
  }));
  const page = await context.newPage();
  await page.goto(url).catch(error => {
    // location.replace() during load can interrupt goto.
    if (!/interrupted|ERR_ABORTED/.test(error.message)) throw error;
  });
  return page;
}

for (const [name, userAgent] of Object.entries(DEVICES)) {
  test(`${name} goes to BYTE's page`, async ({ browser }) => {
    const page = await open(browser, { userAgent });
    await expect(page).toHaveURL(PAGE);
    await page.context().close();
  });
}

test('the query and hash go along', async ({ browser }) => {
  const page = await open(browser, { url: `${OLD}?utm_source=x#top` });
  await expect(page).toHaveURL(`${PAGE}?utm_source=x#top`);
  await page.context().close();
});

test('without JavaScript it shows a link to the page', async ({ browser }) => {
  const page = await open(browser, { js: false });
  await expect(page.getByRole('link', { name: "Go to BYTE's page" })).toHaveAttribute('href', PAGE);
  await page.context().close();
});

test('the preview card tags are early, and nothing redirects bots', () => {
  for (const tag of ['og:title', 'og:description', 'og:url', 'og:image']) {
    const at = html.indexOf(`property="${tag}"`);
    expect(at, tag).toBeGreaterThan(0);
    expect(at, tag).toBeLessThan(4096);
  }
  expect(html).not.toMatch(/http-equiv=["']?refresh/i);
});
