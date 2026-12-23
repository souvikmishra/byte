// Hide promos, offline: the holiday Premium banner on Home (KIV-64) goes, any
// other statement banner stays, and a changed banner is reported without
// revealing anything. Page: fragments/home-banners.html. Harness: ./offline.js.
const { test, expect } = require('@playwright/test');
const { open, read, tick } = require('./offline');

const FRAGMENT = read('test/e2e/fragments/home-banners.html');
const HOME = 'https://www.youtube.com/';
const FAILED = [{ feature: 'promos', check: 'promo-visible' }];

const addPage = (page, html = FRAGMENT) => page.evaluate(h => {
  const tpl = document.createElement('template');
  tpl.innerHTML = h;
  document.querySelector('ytd-page-manager').append(tpl.content.querySelector('ytd-browse'));
}, html);
const holiday = page => page.locator('[data-test="holiday"]');
const other = page => page.locator('[data-test="other"]');
const notice = page => page.locator('[data-byte-notice="promos"]');
const status = page => page.evaluate(() => window.__status());

// Long enough for a failing check to be confirmed (see health-offline.spec.js).
async function confirmWindow(page) {
  await tick(page);
  const start = await page.evaluate(() => performance.now());
  await expect.poll(() => page.evaluate(() => performance.now())).toBeGreaterThan(start + 2 * 500 + 1500);
}

test('control: with Hide promos off, both banners show and nothing is reported', async ({ page }) => {
  const errors = await open(page, HOME, { byte_hide_promos: false });
  await addPage(page);
  await expect(holiday(page)).toBeVisible();
  await expect(other(page)).toBeVisible();
  await confirmWindow(page);
  expect((await status(page)).health).toEqual([]);
  expect((await status(page)).hidden.promos).toBe(0);
  expect(errors).toEqual([]);
});

test('Hide promos hides the holiday banner only, counts it once, and leaves no gap', async ({ page }) => {
  const errors = await open(page, HOME);
  await addPage(page);
  await expect(holiday(page)).toBeHidden();
  await expect(other(page)).toBeVisible();
  await expect(holiday(page)).toBeAttached(); // YouTube's node is left alone
  expect((await status(page)).hidden.promos).toBe(1);
  // The next video row starts right where the first one ends.
  const [a, b] = await Promise.all([1, 4].map(n => page.locator('ytd-rich-item-renderer').nth(n - 1).boundingBox()));
  expect(b.y).toBeCloseTo(a.y + a.height, 0);
  await confirmWindow(page);
  expect((await status(page)).health).toEqual([]);
  await expect(notice(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the switch brings the banner back and hides it again', async ({ page }) => {
  const errors = await open(page, HOME);
  await addPage(page);
  await expect(holiday(page)).toBeHidden();
  await page.evaluate(() => window.__change({ byte_hide_promos: false }));
  await expect(holiday(page)).toBeVisible();
  await page.evaluate(() => window.__change({ byte_hide_promos: true }));
  await expect(holiday(page)).toBeHidden();
  await expect(other(page)).toBeVisible();
  expect(errors).toEqual([]);
});

for (const [what, change] of [
  ['picture', h => h.replace(/(id="tile-container") aria-label="[^"]*"/g, '$1')],
  ['heading', h => h.replace(/(<h3 id="dynamic-title"><div) aria-label="[^"]*"/g, '$1')],
]) {
  test(`the banner still goes when only the ${what} loses its label`, async ({ page }) => {
    const changed = change(FRAGMENT);
    expect(changed).not.toBe(FRAGMENT);
    const errors = await open(page, HOME);
    await addPage(page, changed);
    await expect(holiday(page)).toBeHidden();
    await expect(other(page)).toBeVisible();
    expect(errors).toEqual([]);
  });
}

test('YouTube drops the labels: the banner shows, BYTE says so once, and Hide promos stays on', async ({ page }) => {
  const errors = await open(page, HOME);
  await addPage(page, FRAGMENT.replace(/ aria-label="[^"]*"/g, ''));
  await expect(notice(page)).toBeVisible();
  await expect(notice(page).locator('.byte-note-msg')).toHaveText('A promo got through on this page. YouTube may have changed it.');
  await expect(notice(page).locator('[data-byte-act="off"]')).toBeHidden(); // nothing to turn off
  await expect(notice(page).getByRole('link', { name: 'Report' })).toBeVisible();
  await expect(page.locator('#byte-promo-style')).toHaveCount(1); // keeps hiding what it can
  expect((await status(page)).health).toEqual(FAILED);
  await tick(page);
  await expect(notice(page)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('a banner whose title only contains the listed one is left alone, and not reported', async ({ page }) => {
  const errors = await open(page, HOME);
  await addPage(page, FRAGMENT.replaceAll('2 months of ad-free holiday videos', 'Get 2 months of ad-free holiday videos'));
  await expect(holiday(page)).toBeVisible();
  await confirmWindow(page);
  expect((await status(page)).health).toEqual([]);
  await expect(notice(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});
