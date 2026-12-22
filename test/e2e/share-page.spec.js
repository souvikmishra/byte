// The share page (site/index.html), offline: its address and both stores are
// answered by page.route. Laptops must still be forwarded; phones must stay.
const fs = require('node:fs');
const path = require('node:path');
const { test, expect } = require('@playwright/test');

const root = path.resolve(__dirname, '..', '..');
const html = fs.readFileSync(path.join(root, 'site', 'index.html'), 'utf8');
const SHARE = 'https://souvikmishra.github.io/byte/';
const CHROME = 'https://chromewebstore.google.com/detail/jljikojfmdggadlhhbnckfdfkofnhflg';
const FIREFOX = 'https://addons.mozilla.org/firefox/addon/byte-hide-shorts-for-youtube/';

const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/';
const LAPTOPS = {
  'Chrome on Mac': [`${MAC}537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36`, CHROME],
  'Safari on Mac': [`${MAC}605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15`, CHROME],
  'Edge on a touch-screen Windows laptop': ['Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0', CHROME, 10],
  'Chrome on a touch-screen Chromebook': ['Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36', CHROME, 10],
  'Firefox on Windows': ['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:146.0) Gecko/20100101 Firefox/146.0', FIREFOX],
  'Firefox on Mac': ['Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:146.0) Gecko/20100101 Firefox/146.0', FIREFOX],
};
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko)';
const PHONES = {
  'Safari on iPhone': [`${IPHONE} Version/26.0 Mobile/15E148 Safari/604.1`],
  'Instagram on iPhone': [`${IPHONE} Mobile/22H20 Instagram 410.0.0.0 (iPhone16,1; iOS 18_7; en_IN; en; scale=3.00; 1179x2556)`],
  'Chrome on Android': ['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Mobile Safari/537.36'],
  'Instagram on Android': ['Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/BP1A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/143.0.0.0 Mobile Safari/537.36 Instagram 410.0.0.0 Android'],
  'Firefox on Android': ['Mozilla/5.0 (Android 15; Mobile; rv:146.0) Gecko/146.0 Firefox/146.0'],
  'Safari on iPad (says Macintosh)': [`${MAC}605.1.15 (KHTML, like Gecko) Version/26.0 Safari/605.1.15`, 5],
};

async function open(browser, userAgent, { touch = 0, js = true, init, width = 390 } = {}) {
  const context = await browser.newContext({ userAgent, javaScriptEnabled: js, viewport: { width, height: 780 } });
  await context.route('**/*', route => route.fulfill({
    contentType: 'text/html',
    body: route.request().url() === SHARE ? html : '<title>store</title>',
  }));
  const page = await context.newPage();
  await page.addInitScript(n => Object.defineProperty(navigator, 'maxTouchPoints', { get: () => n }), touch);
  if (init) await page.addInitScript(init);
  await page.goto(SHARE).catch(error => {
    // location.replace() during load can interrupt goto.
    if (!/interrupted|ERR_ABORTED/.test(error.message)) throw error;
  });
  return page;
}

for (const [name, [ua, store, touch]] of Object.entries(LAPTOPS)) {
  test(`${name} goes straight to its store`, async ({ browser }) => {
    const page = await open(browser, ua, { touch, width: 1280 });
    await expect(page).toHaveURL(store);
    await page.context().close();
  });
}

for (const [name, [ua, touch]] of Object.entries(PHONES)) {
  test(`${name} stays and sees the laptop page`, async ({ browser }) => {
    const page = await open(browser, ua, { touch });
    await expect(page.getByRole('heading', { name: 'BYTE works on your laptop' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Copy link' })).toBeVisible();
    await expect(page.locator('#stores')).toBeHidden();
    expect(page.url()).toBe(SHARE);
    await page.context().close();
  });
}

const android = PHONES['Instagram on Android'][0];

test('the share button sends the share link', async ({ browser }) => {
  const page = await open(browser, android, { init: () => { navigator.share = async data => { window.__shared = data; }; } });
  await page.getByRole('button', { name: 'Send to my laptop' }).click();
  expect(await page.evaluate(() => window.__shared.url)).toBe(SHARE);
  await page.context().close();
});

test('a share that works clears the error from one that failed', async ({ browser }) => {
  const page = await open(browser, android, { init: () => {
    let tries = 0;
    navigator.share = async () => { if (!tries++) throw new Error('no share sheet'); };
  } });
  const share = page.getByRole('button', { name: 'Send to my laptop' });
  await share.click();
  await expect(page.getByRole('status')).toContainText('Copy the link instead');
  await share.click();
  await expect(page.getByRole('status')).toBeEmpty();
  await page.context().close();
});

test('with no share sheet, only Copy shows, and it copies', async ({ browser }) => {
  const page = await open(browser, android, { init: () => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async text => { window.__copied = text; } } });
  } });
  await expect(page.getByRole('button', { name: 'Send to my laptop' })).toBeHidden();
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByRole('status')).toContainText('Copied');
  expect(await page.evaluate(() => window.__copied)).toBe(SHARE);
  await page.context().close();
});

test('when copying is blocked, it says how to copy by hand', async ({ browser }) => {
  const page = await open(browser, android, { init: () => {
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
    document.execCommand = () => false;
  } });
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByRole('status')).toContainText('Press and hold');
  await page.context().close();
});

test('without JavaScript it shows both store links', async ({ browser }) => {
  const page = await open(browser, LAPTOPS['Chrome on Mac'][0], { js: false });
  await expect(page.locator('#stores a')).toHaveCount(2);
  await expect(page.locator('#stores')).toBeVisible();
  await expect(page.locator('#phone')).toBeHidden();
  await page.context().close();
});

test('the preview card tags are complete and early, and nothing redirects bots', () => {
  for (const tag of ['og:title', 'og:description', 'og:url', 'og:image']) {
    const at = html.indexOf(`property="${tag}"`);
    expect(at, tag).toBeGreaterThan(0);
    expect(at, tag).toBeLessThan(4096);
  }
  expect(html).toContain(`<meta property="og:url" content="${SHARE}">`);
  expect(html).not.toMatch(/http-equiv=["']?refresh/i);
});

test('the logo is the brand file, square for square', () => {
  const logo = fs.readFileSync(path.join(root, 'design', 'brand', 'logo-lime-on-dark.svg'), 'utf8');
  for (const [, attributes, squares] of logo.matchAll(/<g ([^>]*)>(.*?)<\/g>/g)) {
    const d = [...squares.matchAll(/x="(.*?)" y="(.*?)" width="(.*?)" height="(.*?)"/g)]
      .map(([, x, y, w, h]) => `M${x} ${y}h${w}v${h}h-${w}z`).join('');
    expect(html).toContain(`<path ${attributes} d="${d}"/>`);
  }
});
