// KIV-7, offline: the Tools menu and the feed's map. Harness: ./offline.js.
const { test, expect } = require('@playwright/test');
const { open } = require('./offline');

test.use({ viewport: { width: 1280, height: 800 } });
const LONG = 'I spent 30 days living in the smallest apartment in Tokyo and this is what nobody tells you about it';

// 60 cards as YouTube marks them up today; `more`: there is still feed to load.
async function home(page, { more = false, plain = false } = {}) {
  await page.route('https://i.ytimg.com/**', r => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
  const errors = await open(page, 'https://www.youtube.com/', {});
  await page.evaluate(({ more, plain, LONG }) => {
    const M = 'ytContentMetadataViewModelMetadataText';
    const facts = i => (plain ? '' : `<span class="${M}">${i === 9 ? '312' : '12K'} views</span><span class="${M}">${i === 20 ? '14 years' : '2 weeks'} ago</span><div class="ytBadgeShapeText">${i % 10 === 3 ? '2:30' : '12:30'}</div>`);
    const card = i => `<ytd-rich-item-renderer data-n="${i}"><div style="height:150px"></div><h3 title="${i === 4 ? LONG : `Video ${i}`}">Video</h3><a href="/watch?v=abcdefgh${100 + i}">v</a><a href="/@ch${i % 7}">Channel ${i % 7}</a>${facts(i)}</ytd-rich-item-renderer>`;
    const el = window.__page('home', Array.from({ length: 60 }, (_, i) => card(i)).join('') + (more ? '<ytd-continuation-item-renderer style="display:block;height:200px"></ytd-continuation-item-renderer>' : ''));
    const m = document.querySelector('ytd-page-manager');
    m.style.cssText = 'display:block;margin-top:56px';
    m.append(el);
  }, { more, plain, LONG });
  await expect(button(page)).toHaveAttribute('aria-label', 'Tools');
  return errors;
}
const button = page => page.locator('#byte-insight .byte-ib-load');
const menu = page => page.locator('.byte-tools');
const say = page => page.locator('.byte-map-say');
const way = (page, name) => page.locator('.byte-map-ways button', { hasText: name });

test('with the whole feed there, Tools shows its map, and pointing changes it at once', async ({ page }) => {
  const errors = await home(page);
  await button(page).click();
  await expect(page.locator('.byte-tool')).toContainText('Feed analyzed');
  await expect(page.locator('.byte-tool')).toContainText('Everything is loaded.');
  await expect(page.locator('.byte-map-cells i')).toHaveCount(60);
  await expect(say(page)).toContainText('out of sight');
  const size = () => menu(page).evaluate(m => [m.offsetWidth, m.offsetHeight]), before = await size();
  await way(page, 'Hidden').hover();
  await expect(say(page)).toHaveText('One has 312 views. Be number 313.');
  await way(page, 'Oldest').hover();
  await expect(say(page)).toHaveText('One has waited 14 years for you.');
  await way(page, 'Short ones').hover();
  await expect(say(page)).toHaveText('All 6 fit into 15 minutes.');
  await expect(way(page, 'Half-watched'), 'no card has a watched line').toHaveCount(0);
  expect(await size(), 'nothing resizes').toEqual(before);
  expect(errors).toEqual([]);
});

test('a block shows its whole title and goes to its video', async ({ page }) => {
  const errors = await home(page);
  await button(page).click();
  const foot = page.locator('.byte-map-foot');
  await page.locator('.byte-map-cells i').nth(4).hover();
  await expect(foot).toContainText(LONG);
  expect(await foot.locator('b').evaluate(b => b.getBoundingClientRect().bottom <= b.parentNode.getBoundingClientRect().bottom + 0.5), 'not cut').toBe(true);
  await page.locator('.byte-map-cells i').nth(50).click();
  await expect(menu(page)).toHaveCount(0);
  await expect(page.locator('[data-n="50"]')).toBeInViewport();
  expect(errors).toEqual([]);
});

test('facts the cards do not give are not there', async ({ page }) => {
  await home(page, { plain: true });
  await button(page).click();
  await expect(way(page, 'First look')).toHaveCount(1);
  for (const name of ['Hidden', 'Huge hits', 'Oldest', 'Short ones', 'Half-watched']) await expect(way(page, name)).toHaveCount(0);
});

test('before the feed is loaded it shows how Analyze works', async ({ page }) => {
  const errors = await home(page, { more: true });
  await button(page).click();
  await expect(page.locator('.byte-tool')).toContainText('Analyze feed');
  await expect(page.locator('.byte-pic svg rect')).toHaveCount(32);
  await expect(page.locator('.byte-map')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('Escape, a click outside and a page change close it', async ({ page }) => {
  const errors = await home(page);
  await button(page).click();
  await expect(button(page)).toHaveAttribute('aria-expanded', 'true');
  await page.keyboard.press('Escape');
  await expect(menu(page)).toHaveCount(0);
  await expect(button(page)).toBeFocused();
  await expect(button(page)).toHaveAttribute('aria-expanded', 'false');
  await button(page).click();
  await page.mouse.click(300, 700);
  await expect(menu(page)).toHaveCount(0);
  await button(page).click();
  await button(page).click();
  await expect(menu(page), 'the button closes it too').toHaveCount(0);
  await button(page).click();
  await page.evaluate(() => window.__navigate('/feed/subscriptions', window.__page('subscriptions', window.__cards(['a', 'a', 'b']))));
  await expect(menu(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the bar and Tools are one height, and answer the pointer at once', async ({ page }) => {
  await home(page);
  const toggle = page.locator('.byte-ib-toggle');
  const [a, b] = [await toggle.boundingBox(), await button(page).boundingBox()];
  expect([a.y, a.height]).toEqual([b.y, b.height]);
  for (const x of [toggle, button(page)]) {
    await x.hover();
    expect(await x.evaluate(n => [getComputedStyle(n).transitionDuration, getComputedStyle(n).borderRadius])).toEqual(['0s', '8px']);
  }
  const gap = await page.evaluate(() => document.querySelector('.byte-ib-toggle .byte-chv').getBoundingClientRect().left - document.querySelector('.byte-ib-callout').getBoundingClientRect().right);
  expect(gap, 'the words sit by the chevron').toBeLessThan(20);
});

test('a narrow bar puts the map under the list, inside the screen', async ({ page }) => {
  await page.setViewportSize({ width: 620, height: 900 });
  await home(page);
  await button(page).click();
  const [list, see] = [await page.locator('.byte-tools-list').boundingBox(), await page.locator('.byte-see').boundingBox()];
  expect(see.y).toBeGreaterThan(list.y + list.height);
  expect(see.x).toBeGreaterThanOrEqual(0);
});
