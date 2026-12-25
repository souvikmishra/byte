// List view (KIV-68) and Calm titles (KIV-69), offline, on cards copied from
// YouTube's markup. Harness: ./offline.js, feed: ./feed.js.
const { test, expect } = require('@playwright/test');
const { feed, cards, lockup, MORE } = require('./feed');
const Core = require('../../lib/core.js');

const LIST = { byte_list_view: true };
const card = (page, id) => page.locator(`[data-id="${id}"]`);
// The words shown for a title or a length: ours when set, else YouTube's.
const shown = (loc, attr) => loc.evaluate((el, a) => el.getAttribute(a) || el.textContent, attr);
const title = (page, id) => shown(card(page, id).locator('h3 a'), 'data-byte-title');
const length = (page, id) => shown(card(page, id).locator('.ytBadgeShapeText'), 'data-byte-left');
const change = (page, next) => page.evaluate(n => window.__change(n), next);
// The channel bar comes a moment after the rows and moves them down: measure after it.
const settled = page => expect(page.locator('#byte-insight .byte-sort')).toBeVisible();
const columns = async page => new Set((await cards(page)).map(c => c.x)).size;

test('one row per video, 48px, long titles whole, as wide as the page', async ({ page }) => {
  const errors = await feed(page, LIST);
  await expect.poll(() => columns(page)).toBe(1);
  await settled(page);
  const rows = await cards(page);
  expect(rows).toHaveLength(8);
  for (const r of rows.filter(x => x.id !== 'v5')) expect(r.h).toBe(48);
  expect(rows.find(r => r.id === 'v5').h).toBeGreaterThan(48);
  const long = await card(page, 'v5').locator('h3 a').evaluate(a => a.scrollHeight <= a.clientHeight + 1);
  expect(long).toBe(true);
  // The same margin on both sides.
  const grid = await page.locator('ytd-rich-grid-renderer').boundingBox();
  expect(Math.round(grid.x + grid.width - (rows[0].x + rows[0].w))).toBe(Math.round(rows[0].x - grid.x));
  expect(errors).toEqual([]);
});

// Where each row's cells end (or start), as drawn: { title, channel, length, views, age }.
const edges = page => page.evaluate(() => {
  const words = el => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); };
  const box = el => el.getBoundingClientRect();
  return [...document.querySelectorAll('ytd-rich-item-renderer')].map(c => {
    const texts = [...c.querySelectorAll('.ytContentMetadataViewModelMetadataText')].filter(t => !t.querySelector('a'));
    const live = !!c.querySelector('.ytBadgeShapeThumbnailLive');
    return { title: box(c.querySelector('h3 a')).left, channel: words(c.querySelector('.ytAttributedStringLink')).left,
      length: box(c.querySelector('.ytBadgeShapeText')).right, views: box(texts[0]).right, age: live ? null : box(texts[1]).right };
  });
});

for (const width of [1500, 2400, 900, 760]) {
  test(`${width}px: the header names the columns, words start and numbers end under it`, async ({ page }) => {
    await feed(page, LIST, { width });
    await settled(page);
    const names = page.locator('#byte-list-head > div > span');
    await expect(names).toHaveText(['Title', 'Channel', 'Length', 'Views', 'Age']);
    await expect.poll(() => card(page, 'v0').locator('[data-byte-cell]').count()).toBe(1);
    const head = await names.evaluateAll(els => els.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.right]; }));
    for (const r of await edges(page)) {
      expect(Math.abs(r.title - head[0][0])).toBeLessThan(1);
      expect(Math.abs(r.channel - head[1][0])).toBeLessThan(1);
      expect(Math.abs(r.length - head[2][1])).toBeLessThan(1);
      expect(Math.abs(r.views - head[3][1])).toBeLessThan(1);
      if (r.age !== null) expect(Math.abs(r.age - head[4][1])).toBeLessThan(1);
    }
    // The first row starts right under it, and the loading rows keep its columns.
    const first = (await cards(page))[0], line = await page.locator('#byte-list-head').boundingBox();
    expect(Math.abs(first.y - (line.y + line.height))).toBeLessThanOrEqual(1);
    const ghost = await page.locator('.byte-ghosts-list > div').first().locator('i').evaluateAll(els => els.map(e => { const b = e.getBoundingClientRect(); return [b.left, b.right]; }));
    expect(Math.abs(ghost[1][0] - head[1][0])).toBeLessThan(1);
    for (const i of [2, 3, 4]) expect(Math.abs(ghost[i][1] - head[i][1])).toBeLessThan(1);
  });
}

test('views and age are short, and the header goes with the list', async ({ page }) => {
  await feed(page, LIST);
  const cells = id => card(page, id).locator('.ytContentMetadataViewModelMetadataText:not(:has(a))').evaluateAll(els => els.map(e => e.getAttribute('data-byte-cell') || e.textContent));
  await expect.poll(() => cells('v0')).toEqual(['4.1M', '2d']);
  expect(await cells('v7')).toEqual(['640K', '4mo']);
  expect(await cells('v4')).toEqual(['1.2K']);
  await change(page, { byte_list_view: false });
  await expect(page.locator('#byte-list-head, [data-byte-cell]')).toHaveCount(0);
  await expect(card(page, 'v0').getByText('2d ago')).toBeVisible();
});

test('a channel’s own page: no channel column', async ({ page }) => {
  await feed(page, LIST);
  await settled(page);
  await expect(page.locator('#byte-list-head')).toBeVisible();
  await page.evaluate(() => document.querySelector('ytd-browse:has(ytd-rich-grid-renderer)').setAttribute('page-subtype', 'channels'));
  await expect(page.locator('#byte-list-head').getByText('Channel')).toBeHidden();
  const head = await page.locator('#byte-list-head > div > span').evaluateAll(els => els.map(e => e.getBoundingClientRect().right));
  for (const r of await edges(page)) { expect(Math.abs(r.length - head[2])).toBeLessThan(1); expect(Math.abs(r.views - head[3])).toBeLessThan(1); }
});

test('YouTube’s own loading page: full rows in the same columns, no picture cards', async ({ page }) => {
  await page.setViewportSize({ width: 1500, height: 900 });
  const one = '<div class="rich-grid-media-skeleton"><div class="video-details"><div class="rich-thumbnail skeleton-bg-color"></div><div class="details"><div class="channel-avatar skeleton-bg-color"></div><div class="details-text-shell text-shell"><div class="rich-video-title text-shell skeleton-bg-color"></div><div class="rich-video-meta text-shell skeleton-bg-color"></div></div></div></div></div>';
  // YouTube's own rules for it, 25 Dec 2026.
  await page.setContent(`<style>body{margin:0} #home-container-skeleton{container-type:inline-size} #home-container-media{margin:18px auto 0;padding:0 16px;display:grid;grid-template-columns:repeat(3,1fr)}
    #home-page-skeleton .rich-grid-media-skeleton{margin:0 8px;max-width:700px} #home-page-skeleton .rich-thumbnail:before{display:block;content:"";padding-top:56.25%} #home-page-skeleton .channel-avatar{height:36px;width:36px;border-radius:50%}
    #home-page-skeleton .rich-video-title{width:90%;height:20px;margin:10px 0}</style><div id="home-page-skeleton"><div id="home-container-skeleton"><div id="home-container-media">${one.repeat(6)}</div></div></div><style>${Core.buildListCSS()}</style>`);
  const rows = await page.locator('.rich-grid-media-skeleton').evaluateAll(els => els.map(r => {
    const b = r.getBoundingClientRect(), at = s => r.querySelector(s).getBoundingClientRect();
    const cells = ['.rich-video-title', '.rich-video-meta', '.rich-thumbnail', '.channel-avatar'].map(at);
    return { h: b.height, left: b.left, right: innerWidth - b.right, heights: cells.map(c => c.height), inside: cells.every(c => c.top >= b.top && c.bottom <= b.bottom), ordered: cells.every((c, i) => !i || c.left > cells[i - 1].right) };
  }));
  expect(rows).toHaveLength(6);
  for (const r of rows) expect(r).toEqual({ h: 48, left: 12, right: 12, heights: [12, 12, 12, 12], inside: true, ordered: true });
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
  await settled(page);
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
  await settled(page);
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
