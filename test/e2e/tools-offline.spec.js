// KIV-7, offline: the Tools menu and the feed's map. Harness: ./offline.js.
const { test, expect } = require('@playwright/test');
const { open } = require('./offline');
const Core = require('../../lib/core.js');

test.use({ viewport: { width: 1280, height: 800 } });
const LONG = 'I spent 30 days living in the smallest apartment in Tokyo and this is what nobody tells you about it';

// 60 cards as YouTube marks them up today (seen live 25 Dec 2026: "6.4M" and "4y ago"
// on screen, the whole words in aria-label); `more`: there is still feed to load.
async function home(page, { more = false, plain = false } = {}) {
  await page.route('https://i.ytimg.com/**', r => r.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg"/>' }));
  const errors = await open(page, 'https://www.youtube.com/', {});
  await page.evaluate(({ more, plain, LONG }) => {
    const M = 'ytContentMetadataViewModelMetadataText';
    const facts = i => (plain ? '' : `<span class="${M}" aria-label="${i === 9 ? '312' : i === 30 ? '6.4 million' : '12 thousand'} views">${i === 9 ? '312' : i === 30 ? '6.4M' : '12K'}</span><span class="${M}" aria-label="${i === 20 ? '14 years' : '2 weeks'} ago">${i === 20 ? '14y' : '2w'} ago</span><div class="ytBadgeShapeText">${i % 10 === 3 ? '2:30' : '12:30'}</div>`);
    const card = i => `<ytd-rich-item-renderer data-n="${i}"><div style="height:150px"></div><h3 title="${i === 4 ? LONG : `Video ${i}`}">Video</h3><a href="/watch?v=abcdefgh${100 + i}">v</a><a href="/@ch${i % 7}">Channel ${i % 7}</a>${facts(i)}</ytd-rich-item-renderer>`;
    const el = window.__page('home', Array.from({ length: 60 }, (_, i) => card(i)).join('') + (more ? '<ytd-continuation-item-renderer style="display:block;height:200px"></ytd-continuation-item-renderer>' : ''));
    const m = document.querySelector('ytd-page-manager');
    m.style.cssText = 'display:block;margin-top:56px';
    m.append(el);
  }, { more, plain, LONG });
  await expect(button(page)).toHaveText('Tools');
  return errors;
}
const button = page => page.locator('#byte-insight .byte-ib-load');
const menu = page => page.locator('.byte-tools');
const say = page => page.locator('.byte-map-say');
const way = (page, name) => page.locator('.byte-map-ways button', { hasText: name });
// Playwright scrolls the page when it retries on something that moves.
const still = page => page.waitForFunction(() => !document.getAnimations().some(a => a.id === 'byte-motion' && a.playState === 'running' && a.effect.getTiming().iterations !== Infinity));

test('with the whole feed there, Tools shows its map, and pointing changes it at once', async ({ page }) => {
  const errors = await home(page);
  await button(page).click();
  await still(page);
  await expect(page.locator('#byte-tool-analyze')).toContainText('Feed analyzed');
  await expect(page.locator('#byte-tool-analyze')).toContainText('Everything is loaded.');
  await expect(page.locator('.byte-map-cells i')).toHaveCount(60);
  await expect(say(page)).toContainText('out of sight');
  const size = () => menu(page).evaluate(m => [m.offsetWidth, m.offsetHeight]), before = await size();
  await way(page, 'Hidden').hover();
  await expect(say(page)).toHaveText('One has 312 views. Be number 313.');
  await way(page, 'Oldest').hover();
  await expect(say(page)).toHaveText('One has waited 14 years for you.');
  await way(page, 'Huge hits').hover();
  await expect(say(page)).toHaveText('1 video, 6.4 million views.');
  await way(page, 'Short ones').hover();
  await expect(say(page)).toHaveText('All 6 fit into 15 minutes.');
  await expect(way(page, 'Half-watched'), 'no card has a watched line').toHaveCount(0);
  expect(await size(), 'nothing resizes').toEqual(before);
  expect(errors).toEqual([]);
});

test('older cards, with the whole words on screen, read the same', async ({ page }) => {
  await home(page);
  await page.evaluate(() => document.querySelectorAll('.ytContentMetadataViewModelMetadataText').forEach(s => { s.textContent = s.getAttribute('aria-label'); s.removeAttribute('aria-label'); }));
  await button(page).click();
  for (const name of ['Hidden', 'Huge hits', 'Oldest']) await expect(way(page, name)).toHaveCount(1);
});

test('the menu covers the open channel list', async ({ page }) => {
  await home(page);
  await page.locator('.byte-ib-toggle').click();
  await expect(page.locator('#byte-insight-rest')).toBeVisible();
  await button(page).click();
  await expect.poll(() => page.evaluate(() => document.querySelector('.byte-tools').getAnimations().length)).toBe(0);
  const through = await page.evaluate(() => [...document.querySelectorAll('.byte-tools > div')].flatMap(box => {
    const r = box.getBoundingClientRect(), out = [];
    for (let x = r.left + 8; x < r.right - 8; x += 12) for (let y = r.top + 8; y < r.bottom - 8; y += 6) {
      const hit = document.elementFromPoint(x, y);
      if (y < innerHeight && !box.contains(hit)) out.push(hit?.className);
    }
    return out;
  }));
  expect(through).toEqual([]);
});

test('a click on a choice stays: looking at others, at the map or coming back later doesn’t lose it', async ({ page }) => {
  const errors = await home(page);
  await button(page).click();
  await still(page);
  const pick = page.locator('.byte-map-pick'), HIDDEN = 'One has 312 views. Be number 313.', lit = () => page.locator('.byte-map-cells i').evaluateAll(b => b.map((c, i) => (c.classList.contains('b1') || c.classList.contains('b2') ? i : -1)).filter(i => i >= 0));
  await expect(way(page, 'First look')).toHaveAttribute('aria-pressed', 'true');
  const first = await pick.textContent();
  // Only looking: the map shows it, the button stays with the chosen one.
  await way(page, 'Hidden').hover();
  await expect(say(page)).toHaveText(HIDDEN);
  await expect(pick).toHaveText(first);
  await expect(pick).toHaveCSS('opacity', '0.45');
  await pick.hover();
  await expect(say(page)).toContainText('out of sight');
  await expect(pick).toHaveCSS('opacity', '1');
  // Clicked: it stays.
  await way(page, 'Hidden').click();
  await expect(way(page, 'Hidden')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.byte-map-ways [aria-pressed="true"]')).toHaveCount(1);
  await expect(pick).toHaveText('See hidden gem');
  await expect(page.locator('.byte-map-curate')).toBeVisible();
  await way(page, 'Oldest').hover();
  await expect(say(page)).toHaveText('One has waited 14 years for you.');
  await page.locator('.byte-map-cells i').nth(9).hover();
  await expect(say(page)).toHaveText(HIDDEN);
  expect(await lit()).toEqual([9]);
  await page.locator('.byte-map-cells i').nth(9).click(); // away, to its video
  await expect(menu(page)).toHaveCount(0);
  await button(page).click();
  await still(page);
  await expect(way(page, 'Hidden')).toHaveAttribute('aria-pressed', 'true');
  await expect(say(page)).toHaveText(HIDDEN);
  expect(errors).toEqual([]);
});

test('a block shows its whole title and goes to its video', async ({ page }) => {
  const errors = await home(page);
  await button(page).click();
  await still(page);
  const foot = page.locator('.byte-map-foot');
  await page.locator('.byte-map-cells i').nth(4).hover();
  await expect(foot).toContainText(LONG);
  await expect(page.locator('.byte-map-ways'), 'in the place of the choices').toHaveCSS('opacity', '0');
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
  await expect(page.locator('#byte-tool-analyze')).toContainText('Analyze feed');
  await expect.poll(() => page.locator('.byte-pre canvas').evaluate(c => c.getContext('2d').getImageData(0, 0, c.width, c.height).data.some(x => x > 0)), 'the picture is drawn').toBe(true);
  await expect(page.getByRole('button', { name: 'Analyze feed' })).toBeVisible();
  await expect(page.locator('.byte-map-ways')).toHaveCount(0);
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

test('all of it works from the keyboard', async ({ page }) => {
  const errors = await home(page);
  const focused = sel => expect(page.locator(sel)).toBeFocused();
  await button(page).focus();
  await page.keyboard.press('Enter');
  await expect(button(page)).toHaveAttribute('aria-controls', 'byte-tools');
  await page.keyboard.press('Tab');
  await focused('#byte-tool-analyze'); // the list first, then the map
  await page.keyboard.press('Tab');
  await focused('.byte-map-cells');
  await expect(page.locator('.byte-map-foot')).toContainText('Video 0');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.byte-map-cells')).toHaveAttribute('aria-activedescendant', 'byte-map-25');
  await expect(page.getByRole('option', { selected: true })).toHaveAccessibleName(/^Video 25, Channel 4/);
  await page.keyboard.press('Tab');
  await expect(way(page, 'First look')).toBeFocused();
  await expect(page.locator('.byte-map-ways')).toHaveCSS('opacity', '1');
  await page.keyboard.press('Tab'); // a look
  await expect(way(page, 'Short ones')).toBeFocused();
  await expect(say(page)).toHaveText('All 6 fit into 15 minutes.');
  await expect(way(page, 'Short ones')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('Enter'); // and it stays
  await expect(way(page, 'Short ones')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('.byte-map-pick').focus();
  await expect(say(page)).toHaveText('All 6 fit into 15 minutes.');
  await expect(page.locator('.byte-map-pick')).toHaveText('Jump to first match');
  await expect(page.locator('.byte-map-curate')).toHaveText('Curate\u2026');
  await page.locator('.byte-map-ways button').first().focus();
  await page.keyboard.press('Shift+Tab');
  await focused('.byte-map-cells');
  await page.keyboard.press('End');
  await page.keyboard.press('Enter');
  await expect(menu(page)).toHaveCount(0);
  await focused('[data-n="59"] a[href*="watch"]');
  await expect(page.locator('[data-n="59"]')).toBeInViewport();
  expect(errors).toEqual([]);
});

test('tabbing out closes the menu', async ({ page }) => {
  const errors = await home(page, { more: true });
  await button(page).focus();
  await page.keyboard.press('Enter');
  for (let i = 0; i < 3; i++) await page.keyboard.press('Tab');
  await expect(menu(page)).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the highlighted words are readable in every colour, light and dark', async ({ page }) => {
  await home(page);
  await button(page).click();
  for (const dark of [true, false]) {
    for (const p of Core.PALETTES) {
      const ratio = await page.evaluate(([dark, accent]) => {
        document.documentElement.toggleAttribute('dark', dark);
        const bar = document.querySelector('#byte-insight'), set = (k, v) => bar.style.setProperty(k, v);
        set('--byte-accent', accent);
        set('--yt-sys-color-baseline--text-primary', dark ? '#f1f1f1' : '#0f0f0f');
        const g = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
        const lum = css => {
          g.fillStyle = css;
          g.fillRect(0, 0, 1, 1);
          const [r, gr, b] = [...g.getImageData(0, 0, 1, 1).data].map(v => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
          return 0.2126 * r + 0.7152 * gr + 0.0722 * b;
        };
        const [a, z] = [getComputedStyle(document.querySelector('.byte-map-say b')).color, getComputedStyle(document.querySelector('.byte-tools-list')).backgroundColor].map(lum).sort((x, y) => y - x);
        return (a + 0.05) / (z + 0.05);
      }, [dark, p.accent]);
      expect(ratio, `${p.id}, ${dark ? 'dark' : 'light'}`).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('each tool is one name and one line, and no taller than that (KIV-119)', async ({ page }) => {
  await home(page);
  await page.locator('.byte-ib-load').click();
  for (const id of ['analyze', 'curate']) {
    const tab = page.locator(`#byte-tool-${id}`);
    expect(await tab.locator('small').evaluate(n => { const r = document.createRange(); r.selectNodeContents(n); return r.getClientRects().length; })).toBe(1);
    expect((await tab.boundingBox()).height).toBeLessThan(62);
  }
});
