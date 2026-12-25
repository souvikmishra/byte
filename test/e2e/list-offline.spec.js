// List view (KIV-68) and Calm titles (KIV-69), offline, on cards copied from
// YouTube's markup. Harness: ./offline.js, feed: ./feed.js.
const { test, expect } = require('@playwright/test');
const { feed, cards, lockup, MORE } = require('./feed');

const LIST = { byte_list_view: true };
const card = (page, id) => page.locator(`[data-id="${id}"]`);
// The words shown for a title or a length: ours when set, else YouTube's.
const shown = (loc, attr) => loc.evaluate((el, a) => el.getAttribute(a) || el.textContent, attr);
const title = (page, id) => shown(card(page, id).locator('h3 a'), 'data-byte-title');
const length = (page, id) => shown(card(page, id).locator('.ytBadgeShapeText'), 'data-byte-left');
const change = (page, next) => page.evaluate(n => window.__change(n), next);
const columns = async page => new Set((await cards(page)).map(c => c.x)).size;

test('one row per video: title, channel, length and age, 48px, long titles whole', async ({ page }) => {
  const errors = await feed(page, LIST);
  await expect.poll(() => columns(page)).toBe(1);
  const rows = await cards(page);
  expect(rows).toHaveLength(8);
  for (const r of rows.filter(x => x.id !== 'v5')) expect(r.h).toBe(48);
  expect(rows.find(r => r.id === 'v5').h).toBeGreaterThan(48);
  const long = await card(page, 'v5').locator('h3 a').evaluate(a => a.scrollHeight <= a.clientHeight + 1);
  expect(long).toBe(true);
  // Every row's columns start at the same place.
  const lefts = await page.evaluate(() => ['h3 a', '.ytAttributedStringLink', '.ytBadgeShapeText'].map(s =>
    new Set([...document.querySelectorAll(`ytd-rich-item-renderer ${s}`)].map(e => Math.round(e.getBoundingClientRect().left))).size));
  expect(lefts).toEqual([1, 1, 1]);
  await expect(card(page, 'v0').getByText('2d ago')).toBeVisible();
  await expect(card(page, 'v0').getByText('4.1M', { exact: true })).toBeHidden();
  expect(errors).toEqual([]);
});

test('the length column says what is left; watched to the end says so', async ({ page }) => {
  await feed(page, LIST);
  await expect.poll(() => length(page, 'v1')).toBe('9m left');
  expect(await length(page, 'v3')).toBe('Watched');
  expect(await length(page, 'v0')).toBe('18:04');
  expect(await length(page, 'v4')).toBe('LIVE');
  // Off again: YouTube's own lengths.
  await change(page, { byte_list_view: false });
  await expect.poll(() => length(page, 'v1')).toBe('24:51');
  await expect(page.locator('[data-byte-left], [data-byte-done]')).toHaveCount(0);
});

test('the picture shows inside the row you point at or tab to, and nothing moves', async ({ page }) => {
  await feed(page, LIST);
  await expect.poll(() => columns(page)).toBe(1);
  const pic = card(page, 'v2').locator('.ytThumbnailViewModelImage');
  await page.mouse.move(5, 900);
  await expect(pic).toBeHidden();
  const before = await cards(page);
  await card(page, 'v2').hover();
  await expect(pic).toBeVisible();
  const [p, r] = [await pic.boundingBox(), await card(page, 'v2').boundingBox()];
  expect(p.y).toBeGreaterThanOrEqual(r.y);
  expect(p.y + p.height).toBeLessThanOrEqual(r.y + r.height);
  expect(await cards(page)).toEqual(before);
  await page.mouse.move(5, 900);
  await expect(pic).toBeHidden();
  await page.keyboard.press('Tab'); // so the next focus counts as keyboard focus
  await card(page, 'v2').locator('h3 a').focus();
  await expect(pic).toBeVisible();
});

test('a click anywhere on the row opens the video; the channel link still wins', async ({ page }) => {
  await feed(page, LIST);
  await expect.poll(() => columns(page)).toBe(1);
  const at = await page.evaluate(() => {
    const c = document.querySelector('[data-id="v0"]'), b = c.getBoundingClientRect(), l = c.querySelector('.ytAttributedStringLink').getBoundingClientRect();
    const hit = (x, y) => document.elementFromPoint(x, y).closest('a')?.getAttribute('href');
    return [hit(b.left + 560, b.top + 24), hit(l.left + 5, l.top + 5)];
  });
  expect(at).toEqual(['/watch?v=v0', '/@DeskTheory']);
});

test('Videos per row waits: the saved number is back when the list goes', async ({ page }) => {
  await feed(page, { ...LIST, byte_grid_columns: 4 });
  await expect.poll(() => columns(page)).toBe(1);
  await change(page, { byte_list_view: false });
  await expect.poll(() => columns(page)).toBe(4);
  await change(page, { byte_list_view: true });
  await expect.poll(() => columns(page)).toBe(1);
});

test('Hide thumbnails from before the update is List view now', async ({ page }) => {
  await feed(page, { byte_hide_thumbs: true });
  await expect.poll(() => columns(page)).toBe(1);
});

test('loading rows, not picture skeletons', async ({ page }) => {
  await feed(page, LIST);
  const ghosts = page.locator('.byte-ghosts-list > div');
  await expect(ghosts).toHaveCount(12);
  expect((await ghosts.first().boundingBox()).height).toBe(48);
});

test('pause puts YouTube back, with nothing of ours left', async ({ page }) => {
  await feed(page, { ...LIST, byte_calm_titles: true });
  await expect.poll(() => columns(page)).toBe(1);
  await change(page, { byte_paused: true });
  await expect.poll(() => columns(page)).toBeGreaterThan(1);
  await expect(page.locator('[data-byte-left], [data-byte-done], [data-byte-title], #byte-list-style, #byte-titles-style')).toHaveCount(0);
});

test('Calm titles: clickbait calmed, the rest untouched, YouTube’s own text still there', async ({ page }) => {
  await feed(page, { byte_calm_titles: true });
  await expect.poll(() => title(page, 'v0')).toBe('This Changed Everything!');
  expect(await title(page, 'v2')).toBe('I tried living on $1 a day and it was insane');
  expect(await title(page, 'v6')).toBe('Building a tiny game in 48 hours');
  await expect(card(page, 'v6').locator('h3 a')).not.toHaveAttribute('data-byte-title', /.*/);
  await expect(card(page, 'v0').locator('h3')).toHaveAttribute('title', 'THIS CHANGED EVERYTHING!!! 😱🔥');
  expect(await card(page, 'v0').locator('h3 a').textContent()).toBe('THIS CHANGED EVERYTHING!!! 😱🔥');
  await change(page, { byte_calm_titles: false });
  await expect.poll(() => title(page, 'v0')).toBe('THIS CHANGED EVERYTHING!!! 😱🔥');
});

test('a card YouTube reuses never shows the last video’s title or time, not for one frame', async ({ page }) => {
  await feed(page, { ...LIST, byte_calm_titles: true });
  await expect.poll(() => length(page, 'v1')).toBe('9m left');
  const seen = await page.evaluate(() => new Promise(done => {
    const c = document.querySelector('[data-id="v1"]'), a = c.querySelector('h3 a'), badge = c.querySelector('.ytBadgeShapeText');
    a.firstChild.firstChild.data = 'NOBODY EXPECTED THIS!!!';
    badge.firstChild.data = '10:00';
    c.querySelector('.ytThumbnailOverlayProgressBarHostWatchedProgressBarSegment').remove();
    const frames = [];
    // After this frame's own callbacks: what is about to be painted.
    requestAnimationFrame(() => new ResizeObserver((_, o) => {
      frames.push([a.getAttribute('data-byte-title'), badge.getAttribute('data-byte-left')]);
      o.disconnect(); done(frames);
    }).observe(c));
  }));
  expect(seen).toEqual([['Nobody Expected This!', null]]);
});

test('if YouTube changes and the rows fail, its layout comes back with the pictures still hidden', async ({ page }) => {
  await feed(page, LIST);
  await expect.poll(() => columns(page)).toBe(1);
  await page.addStyleTag({ content: 'html body ytd-rich-grid-renderer > #contents#contents#contents { flex-flow: row wrap !important; } html body #contents#contents#contents > ytd-rich-item-renderer { width: 30% !important; }' });
  await page.evaluate(() => window.__more('<p></p>'));
  await expect(page.locator('[data-byte-notice]')).toBeVisible({ timeout: 15000 });
  await expect(page.locator('#byte-list-style')).toHaveCount(0);
  await expect(card(page, 'v0').locator('.ytThumbnailViewModelImage')).toBeHidden();
});

test('new videos arrive as rows', async ({ page }) => {
  await feed(page, LIST);
  await page.evaluate(h => window.__more(h), MORE.map(lockup).join(''));
  await expect.poll(async () => (await cards(page)).map(c => c.h).filter(h => h === 48).length).toBe(9);
});
