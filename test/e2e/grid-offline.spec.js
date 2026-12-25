// KIV-81, offline: at any number of videos per row, every row starts and ends
// in the same place. YouTube zeroes the left margin of the cards that start a
// row, counting with its own row length (3 here), so at 4 or 5 per row the
// marked cards land mid-row. It marks them with classes now and with
// attributes on older pages; both stylesheets are still served (checked live
// on a channel's Videos tab, 25 Dec 2026). Harness: ./offline.js.
const { test, expect } = require('@playwright/test');
const { open, read } = require('./offline');

const YOUTUBE_PER_ROW = 3;
// YouTube's own card rules, copied from its stylesheets.
const RULES = `
  .ytdRichItemRendererHost, ytd-rich-item-renderer { display: flex; position: relative; margin-left: calc(var(--ytd-rich-grid-item-margin)/2); margin-right: calc(var(--ytd-rich-grid-item-margin)/2); margin-bottom: var(--ytd-rich-grid-row-margin); width: calc(100%/var(--ytd-rich-grid-items-per-row) - var(--ytd-rich-grid-item-margin)); }
  .ytdRichItemRendererIsShortsGrid { margin-left: calc(var(--ytd-rich-grid-shorts-item-margin)/2); margin-right: calc(var(--ytd-rich-grid-shorts-item-margin)/2); }
  .ytdRichItemRendererNoFirstColumnMargin { margin-left: 0px; }
  .ytdRichItemRendererNoGutterMargins:first-of-type { margin-left: 0px; }
  .ytdRichItemRendererNoGutterMargins:last-of-type { margin-right: 0px; }
  .ytdRichItemRendererIsCompactGrid { margin-left: calc(var(--ytd-rich-grid-compact-item-margin)/2); margin-right: calc(var(--ytd-rich-grid-compact-item-margin)/2); }
  ytd-rich-item-renderer[no-gutter-margins]:first-of-type, ytd-rich-item-renderer[no-gutter-margins][rendered-from-rich-grid][is-in-first-column] { margin-left: 0px; }
  ytd-rich-item-renderer[no-gutter-margins]:last-of-type { margin-right: 0px; }
  ytd-rich-grid-renderer { --ytd-rich-grid-items-per-row: ${YOUTUBE_PER_ROW}; --ytd-rich-grid-shorts-item-margin: 4px; --ytd-rich-grid-compact-item-margin: 12px; }`;

// The home fragment's grid and load-more element, with YouTube's real card
// rules in place of the fragment's simplified one, as a channel's Videos tab.
const PAGE = read('test/e2e/fragments/home-continuation.html')
  .replace(/ytd-browse\[page-subtype="home"\] #contents > ytd-rich-item-renderer\.ytd-rich-grid-renderer \{[^}]*\}/, RULES)
  .replaceAll('page-subtype="home"', 'page-subtype="channels"');

const MARKS = {
  classes: first => `class="ytdRichItemRendererHost ytdRichItemRendererNoGutterMargins${first ? ' ytdRichItemRendererNoFirstColumnMargin' : ''}"`,
  attributes: first => `class="style-scope ytd-rich-grid-renderer" rendered-from-rich-grid no-gutter-margins${first ? ' is-in-first-column' : ''}`,
  'first-column class only': first => `class="ytdRichItemRendererHost${first ? ' ytdRichItemRendererNoFirstColumnMargin' : ''}"`,
};
const card = (i, marks) => `<ytd-rich-item-renderer ${marks(i % YOUTUBE_PER_ROW === 0)}><div style="width:100%"><div class="fx-thumb"></div><div class="fx-text">Video ${i}</div></div></ytd-rich-item-renderer>`;

async function channel(page, marks, stored, count = 13) {
  await page.setViewportSize({ width: 1500, height: 1000 });
  const errors = await open(page, 'https://www.youtube.com/@someone/videos', stored);
  await page.evaluate(h => {
    document.getElementById('yt-emulation').remove(); // the harness's simplified cards
    const tpl = document.createElement('template');
    tpl.innerHTML = h;
    document.querySelector('ytd-page-manager').append(tpl.content.querySelector('ytd-browse'));
  }, PAGE.replace('<!--CARDS-->', Array.from({ length: count }, (_, i) => card(i, marks)).join('')));
  return errors;
}

// The left edges of each row's cards, as one string per different row shape.
const rowShapes = (page, selector = '#contents > ytd-rich-item-renderer') => page.evaluate(sel => {
  const rows = new Map();
  for (const el of document.querySelectorAll(sel)) {
    const b = el.getBoundingClientRect(), y = Math.round(b.top);
    if (b.height) rows.set(y, [...(rows.get(y) || []), Math.round(b.left)]);
  }
  return [...rows.values()];
}, selector);

for (const [name, marks] of Object.entries(MARKS)) {
  for (const n of [3, 4, 5, 6]) {
    test(`${name}: rows line up at ${n} per row`, async ({ page }) => {
      const errors = await channel(page, marks, { byte_grid_columns: n });
      await expect.poll(async () => (await rowShapes(page))[0].length).toBe(n);
      const rows = await rowShapes(page);
      expect(rows.length).toBeGreaterThan(1);
      for (const row of rows) expect(row).toEqual(rows[0].slice(0, row.length));
      expect(errors).toEqual([]);
    });
  }
}

for (const name of ['classes', 'attributes']) {
  test(`${name}: the loading skeletons line up with the videos`, async ({ page }) => {
    const errors = await channel(page, MARKS[name], { byte_grid_columns: 5 }, 12);
    await expect.poll(async () => (await rowShapes(page, '.byte-ghost-card')).length).toBe(2);
    const [row] = await rowShapes(page);
    for (const ghosts of await rowShapes(page, '.byte-ghost-card')) {
      ghosts.forEach((x, i) => expect(Math.abs(x - row[i])).toBeLessThanOrEqual(1));
    }
    expect(errors).toEqual([]);
  });
}

// YouTube's Home stylesheet has a heavier card rule; BYTE's must win even when
// that rule comes later.
test("BYTE's margins beat YouTube's page-level card rule", async ({ page }) => {
  const errors = await channel(page, MARKS.attributes, { byte_grid_columns: 5 });
  await expect(page.locator('#byte-grid-style')).toBeAttached();
  await page.evaluate(() => {
    const style = document.createElement('style');
    style.textContent = 'ytd-browse[page-subtype] #contents > ytd-rich-item-renderer.ytd-rich-grid-renderer { margin-left: 8px; margin-right: 8px; }';
    document.documentElement.append(style);
  });
  const margins = await page.locator('#contents > ytd-rich-item-renderer').nth(1).evaluate(el => [getComputedStyle(el).marginLeft, getComputedStyle(el).marginRight]);
  expect(margins).toEqual(['0px', '16px']);
  expect(errors).toEqual([]);
});

// Shorts and compact grids have margins of their own, which BYTE leaves alone.
for (const [mark, margin] of [['ytdRichItemRendererIsShortsGrid', '2px'], ['ytdRichItemRendererIsCompactGrid', '6px']]) {
  test(`${mark} keeps YouTube's margins`, async ({ page }) => {
    const errors = await channel(page, () => `class="ytdRichItemRendererHost ytdRichItemRendererNoGutterMargins ${mark}"`, { byte_grid_columns: 5 });
    await expect(page.locator('#byte-grid-style')).toBeAttached();
    const margins = await page.locator('#contents > ytd-rich-item-renderer').nth(3).evaluate(el => [getComputedStyle(el).marginLeft, getComputedStyle(el).marginRight]);
    expect(margins).toEqual([margin, margin]);
    expect(errors).toEqual([]);
  });
}
