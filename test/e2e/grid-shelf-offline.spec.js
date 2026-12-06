// Videos per row and the "Most relevant" shelf on Subscriptions, offline
// (harness: ./offline.js). YouTube's shelf (ytd-rich-shelf-renderer, read in
// its script 2026-12) works out its own count from the window width, writes
// --ytd-rich-grid-items-per-row on itself and reflects it as
// elements-per-row; while collapsed it stamps only that many cards. The
// markup below follows its current template: #contents-container > #contents,
// then the Show more and Show less button containers (`hidden` on the one not
// offered).
const { test, expect } = require('@playwright/test');
const { open } = require('./offline');

const SUBS = 'https://www.youtube.com/feed/subscriptions';
const QUIET = { byte_channel_bar: false, byte_sub_headers: false };

// buttons: which of Show more / Show less YouTube offers ('more' while collapsed
// with picks left, 'less' while expanded, 'none' when every pick fits).
function shelf({ perRow, cards, buttons = 'more', shorts = false }) {
  const items = Array.from({ length: cards }, (_, i) =>
    `<ytd-rich-item-renderer><a href="/watch?v=pick${i}">pick ${i}</a></ytd-rich-item-renderer>`).join('');
  return `<ytd-rich-section-renderer><div id="content">
    <ytd-rich-shelf-renderer elements-per-row="${perRow}"${shorts ? ' is-shorts' : ''}
      style="--ytd-rich-grid-items-per-row: ${perRow}; --ytd-rich-grid-item-margin: 16px;">
      <div id="dismissible">
        <div id="rich-shelf-header-container"><div id="rich-shelf-header"><h2><span id="title">Most relevant</span></h2></div></div>
        <div id="contents-container"><div id="contents">${items}</div></div>
        <div class="button-container"${buttons === 'more' ? '' : ' hidden'}><ytd-button-renderer class="expand-collapse-button">Show more</ytd-button-renderer></div>
        <div class="button-container"${buttons === 'less' ? '' : ' hidden'}><ytd-button-renderer class="expand-collapse-button">Show less</ytd-button-renderer></div>
      </div>
    </ytd-rich-shelf-renderer>
  </div></ytd-rich-section-renderer>`;
}

const FEED = Array.from({ length: 12 }, (_, i) => `ch${i}`);

// Shows a page of `subtype` with the shelf, then twelve feed cards.
const show = (page, subtype, shelfHTML) => page.evaluate(([s, h, feed]) => {
  document.querySelector('ytd-page-manager').append(window.__page(s, h + window.__cards(feed)));
}, [subtype, shelfHTML, FEED]);

// Laid-out shelf cards (width, rounded) and the width of a feed card.
const layout = page => page.evaluate(() => {
  const w = el => Math.round(el.getBoundingClientRect().width);
  const shelfCards = [...document.querySelectorAll('ytd-rich-shelf-renderer #contents > ytd-rich-item-renderer')];
  const feedCard = document.querySelector('ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer');
  const shown = shelfCards.filter(c => c.offsetWidth > 0);
  return { shown: shown.length, shelfWidths: [...new Set(shown.map(w))], feedWidth: w(feedCard) };
});

test('more per row than YouTube’s: the shelf’s cards take the grid’s width (empty slots, no new cards)', async ({ page }) => {
  const errors = await open(page, SUBS, { ...QUIET, byte_grid_columns: 5 });
  await show(page, 'subscriptions', shelf({ perRow: 3, cards: 3 }));
  await expect.poll(() => layout(page)).toEqual({ shown: 3, shelfWidths: [expect.any(Number)], feedWidth: expect.any(Number) });
  const l = await layout(page);
  expect(l.shelfWidths[0]).toBe(l.feedWidth);
  expect(errors).toEqual([]);
});

test('fewer per row than YouTube’s: collapsed, the shelf shows one row of the grid’s count', async ({ page }) => {
  const errors = await open(page, SUBS, { ...QUIET, byte_grid_columns: 3 });
  await show(page, 'subscriptions', shelf({ perRow: 4, cards: 4 }));
  await expect.poll(async () => (await layout(page)).shown).toBe(3);
  const l = await layout(page);
  expect(l.shelfWidths).toEqual([l.feedWidth]);
  expect(errors).toEqual([]);
});

test('expanded (Show less offered), every pick shows, in the grid’s columns', async ({ page }) => {
  const errors = await open(page, SUBS, { ...QUIET, byte_grid_columns: 3 });
  await show(page, 'subscriptions', shelf({ perRow: 4, cards: 8, buttons: 'less' }));
  await expect.poll(async () => (await layout(page)).shelfWidths).toHaveLength(1);
  const l = await layout(page);
  expect(l.shown).toBe(8);
  expect(l.shelfWidths).toEqual([l.feedWidth]);
  expect(errors).toEqual([]);
});

test('collapsed with no Show more (every pick already stamped): nothing is hidden', async ({ page }) => {
  const errors = await open(page, SUBS, { ...QUIET, byte_grid_columns: 3 });
  await show(page, 'subscriptions', shelf({ perRow: 4, cards: 4, buttons: 'none' }));
  await expect.poll(async () => (await layout(page)).shelfWidths).toHaveLength(1);
  expect((await layout(page)).shown).toBe(4);
  expect(errors).toEqual([]);
});

test('controls: paused, on Home, and a Shorts shelf, the shelf keeps YouTube’s own count', async ({ page }) => {
  // Shorts hiding off, or BYTE hides the Shorts shelf below before it can be measured.
  const errors = await open(page, SUBS, { ...QUIET, byte_hide_shorts: false, byte_grid_columns: 5, byte_paused: true });
  await show(page, 'subscriptions', shelf({ perRow: 3, cards: 3 }));
  await expect.poll(() => layout(page)).toMatchObject({ shown: 3 });
  let l = await layout(page);
  expect(l.shelfWidths[0]).toBeGreaterThan(l.feedWidth); // 1/3 of the width vs YouTube's 1/4 default here

  await page.evaluate(() => window.__change({ byte_paused: false }));
  await expect.poll(async () => { const x = await layout(page); return x.shelfWidths[0] === x.feedWidth; }).toBe(true);

  // Home: a shelf there (posts, games, news) is left as YouTube sizes it.
  await page.evaluate(() => { for (const b of document.querySelectorAll('ytd-browse')) b.remove(); });
  await show(page, 'home', shelf({ perRow: 3, cards: 3 }));
  await expect.poll(() => layout(page)).toMatchObject({ shown: 3 });
  l = await layout(page);
  expect(l.shelfWidths[0]).toBeGreaterThan(l.feedWidth);

  // A Shorts shelf on Subscriptions keeps its own count too.
  await page.evaluate(() => { for (const b of document.querySelectorAll('ytd-browse')) b.remove(); });
  await show(page, 'subscriptions', shelf({ perRow: 3, cards: 3, shorts: true }));
  await expect.poll(() => layout(page)).toMatchObject({ shown: 3 });
  l = await layout(page);
  expect(l.shelfWidths[0]).toBeGreaterThan(l.feedWidth);
  expect(errors).toEqual([]);
});
