// Subscriptions headers (B3), offline: the real lib/core.js + content.js on a
// stored Subscriptions page (fragments/subscriptions.html, built from the
// owner's pasted shelf markup). Harness: ./offline.js.
const { test, expect } = require('@playwright/test');
const { open, read, tick } = require('./offline');

const FRAGMENT = read('test/e2e/fragments/subscriptions.html');
const SUBS = 'https://www.youtube.com/feed/subscriptions';
// The channel bar sits next to the grid; off here so the page's markup can be
// compared whole.
const QUIET = { byte_channel_bar: false };

// Adds the fragment as the shown page and returns its markup before BYTE sees it.
function addPage(page, html = FRAGMENT) {
  return page.evaluate(h => {
    const tpl = document.createElement('template');
    tpl.innerHTML = h;
    const browse = tpl.content.querySelector('ytd-browse');
    const before = browse.outerHTML;
    document.querySelector('ytd-page-manager').append(browse);
    return before;
  }, html);
}

const browseHTML = page => page.evaluate(() => document.querySelector('ytd-browse[page-subtype="subscriptions"]').outerHTML);

// Where BYTE's nodes are, read from the DOM.
const placement = page => page.evaluate(() => {
  const top = document.querySelector('.byte-sub-top');
  const lower = document.querySelector('.byte-sub-lower');
  const grid = document.querySelector('ytd-rich-grid-renderer > #contents');
  const section = grid && grid.querySelector(':scope > ytd-rich-section-renderer');
  const firstItem = grid && grid.querySelector(':scope > ytd-rich-item-renderer');
  return {
    top: top && {
      text: top.textContent,
      label: top.getAttribute('aria-label'),
      role: top.getAttribute('role'),
      inHeader: top.parentElement?.id === 'rich-shelf-header',
      beforeTitle: top.nextElementSibling?.tagName === 'H2',
    },
    lower: lower && {
      text: lower.textContent,
      label: lower.getAttribute('aria-label'),
      afterShelf: lower.previousElementSibling === section,
      beforeFirstItem: lower.nextElementSibling === firstItem,
    },
    marked: !!document.querySelector('ytd-rich-shelf-renderer[data-byte-headers]'),
    count: document.querySelectorAll('.byte-sub-head').length,
  };
});

const PLACED = {
  top: { text: 'Most relevant·picked by YouTube', label: 'Most relevant, picked by YouTube', role: 'heading', inHeader: true, beforeTitle: true },
  lower: { text: 'Latest·newest first', label: 'Latest, newest first', afterShelf: true, beforeFirstItem: true },
  marked: true,
  count: 2,
};

test('both headers are placed; YouTube’s title is hidden, its buttons and Show more are not', async ({ page }) => {
  const errors = await open(page, SUBS, QUIET);
  await addPage(page);
  await expect.poll(() => placement(page)).toEqual(PLACED);
  await expect(page.locator('.byte-sub-top')).toBeVisible();
  await expect(page.locator('.byte-sub-lower')).toBeVisible();
  await expect(page.locator('#rich-shelf-header h2')).toBeHidden();
  await expect(page.locator('#byte-test-menu')).toBeVisible();
  await expect(page.locator('#byte-test-show-more')).toBeVisible();
  // The lower header is a full row of the grid, so the feed starts on a new line.
  const [grid, lower, first] = await Promise.all([
    page.locator('ytd-rich-grid-renderer > #contents').boundingBox(),
    page.locator('.byte-sub-lower').boundingBox(),
    page.locator('ytd-rich-grid-renderer > #contents > ytd-rich-item-renderer').first().boundingBox(),
  ]);
  expect(lower.width).toBeCloseTo(grid.width, 0);
  expect(first.y).toBeGreaterThanOrEqual(lower.y + lower.height);
  expect(errors).toEqual([]);
});

test('YouTube’s title is hidden only after BYTE’s header is in place', async ({ page }) => {
  const errors = await open(page, SUBS, QUIET);
  await page.evaluate(() => {
    window.__order = [];
    new MutationObserver(records => {
      for (const r of records) {
        if (r.type === 'attributes') window.__order.push(`attr:${r.target.hasAttribute('data-byte-headers')}`);
        for (const n of r.addedNodes) if (n.classList?.contains('byte-sub-top')) window.__order.push('top');
      }
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-byte-headers'] });
  });
  await addPage(page);
  await expect.poll(() => placement(page)).toEqual(PLACED);
  expect(await page.evaluate(() => window.__order)).toEqual(['top', 'attr:true']);
  expect(errors).toEqual([]);
});

test('turning the setting off restores YouTube’s page exactly; on again places them again', async ({ page }) => {
  const errors = await open(page, SUBS, QUIET);
  const before = await addPage(page);
  await expect.poll(() => placement(page)).toEqual(PLACED);
  expect(await browseHTML(page)).not.toBe(before);

  await page.evaluate(() => window.__change({ byte_sub_headers: false }));
  await expect.poll(() => browseHTML(page)).toBe(before);
  await expect(page.locator('#rich-shelf-header h2')).toBeVisible();
  await tick(page); // and the observer does not bring them back
  expect(await browseHTML(page)).toBe(before);

  await page.evaluate(() => window.__change({ byte_sub_headers: true }));
  await expect.poll(() => placement(page)).toEqual(PLACED);
  expect(errors).toEqual([]);
});

test('paused: everything is removed and YouTube’s page is back as it was', async ({ page }) => {
  const errors = await open(page, SUBS, QUIET);
  const before = await addPage(page);
  await expect.poll(() => placement(page)).toEqual(PLACED);
  await page.evaluate(() => window.__change({ byte_paused: true }));
  await expect.poll(() => browseHTML(page)).toBe(before);
  await page.evaluate(() => window.__change({ byte_paused: false }));
  await expect.poll(() => placement(page)).toEqual(PLACED);
  expect(errors).toEqual([]);
});

test('off Subscriptions: removed from the page left behind, placed again on return', async ({ page }) => {
  const errors = await open(page, SUBS, QUIET);
  const before = await addPage(page);
  await expect.poll(() => placement(page)).toEqual(PLACED);
  await page.evaluate(() => window.__navigate('/', window.__page('home', window.__cards(['a', 'b']))));
  await expect.poll(() => browseHTML(page)).toBe(before.replace('role="main"', 'role="main" hidden=""'));
  await page.evaluate(() => window.__navigate('/feed/subscriptions', document.querySelector('ytd-browse[page-subtype="subscriptions"]')));
  await expect.poll(() => placement(page)).toEqual(PLACED);
  expect(errors).toEqual([]);
});

test('the same shelf on another page gets nothing', async ({ page }) => {
  const errors = await open(page, 'https://www.youtube.com/', QUIET);
  const before = await addPage(page, FRAGMENT.replace('page-subtype="subscriptions"', 'page-subtype="home"'));
  await tick(page);
  expect(await page.evaluate(() => document.querySelector('ytd-browse').outerHTML)).toBe(before);
  expect(errors).toEqual([]);
});

test('placed headers cost no writes on later ticks', async ({ page }) => {
  const errors = await open(page, SUBS, QUIET);
  await addPage(page);
  await expect.poll(() => placement(page)).toEqual(PLACED);
  await tick(page);
  await page.evaluate(() => {
    window.__writes = 0;
    new MutationObserver(rs => { window.__writes += rs.length; })
      .observe(document.querySelector('ytd-browse'), { subtree: true, childList: true, attributes: true, characterData: true });
  });
  await tick(page);
  await tick(page);
  expect(await page.evaluate(() => window.__writes)).toBe(0);
  expect(errors).toEqual([]);
});

test('YouTube re-renders: a new title is followed; a lost header is placed again', async ({ page }) => {
  const errors = await open(page, SUBS, QUIET);
  await addPage(page);
  await expect.poll(() => placement(page)).toEqual(PLACED);
  // Another language, as YouTube would render it.
  await page.evaluate(() => { document.querySelector('#rich-shelf-header #title').textContent = 'Les plus pertinentes'; });
  await expect(page.locator('.byte-sub-top')).toHaveAttribute('aria-label', 'Les plus pertinentes, picked by YouTube');
  await expect(page.locator('.byte-sub-top')).toHaveText('Les plus pertinentes·picked by YouTube');
  // The shelf header is stamped again from scratch (BYTE's header goes with it).
  await page.evaluate(() => {
    const header = document.querySelector('#rich-shelf-header');
    header.replaceWith(header.cloneNode(true));
    document.querySelector('.byte-sub-top').remove();
  });
  await expect.poll(() => placement(page)).toEqual({ ...PLACED, top: { ...PLACED.top, text: 'Les plus pertinentes·picked by YouTube', label: 'Les plus pertinentes, picked by YouTube' } });
  expect(errors).toEqual([]);
});

test('fail safe: the shelf below the first new videos, or with no title, gets nothing', async ({ page }) => {
  const errors = await open(page, SUBS, QUIET);
  const before = await addPage(page);
  await expect.poll(() => placement(page)).toEqual(PLACED);
  // YouTube moves the shelf below the first video: BYTE steps back.
  await page.evaluate(() => {
    const grid = document.querySelector('ytd-rich-grid-renderer > #contents');
    const first = grid.querySelector(':scope > ytd-rich-item-renderer');
    grid.insertBefore(first, grid.querySelector(':scope > ytd-rich-section-renderer'));
  });
  await expect.poll(() => placement(page)).toEqual({ top: null, lower: null, marked: false, count: 0 });
  await expect(page.locator('#rich-shelf-header h2')).toBeVisible();
  // Back in place: the page is YouTube's own again, then BYTE places its headers.
  await page.evaluate(() => {
    const grid = document.querySelector('ytd-rich-grid-renderer > #contents');
    grid.querySelector(':scope > ytd-rich-section-renderer').after(grid.querySelector(':scope > ytd-rich-item-renderer'));
  });
  await expect.poll(() => placement(page)).toEqual(PLACED);
  // The title goes empty: BYTE steps back again and the page is as YouTube left it.
  await page.evaluate(() => { document.querySelector('#rich-shelf-header #title').textContent = ' '; });
  await expect.poll(() => placement(page)).toEqual({ top: null, lower: null, marked: false, count: 0 });
  await expect(page.locator('#rich-shelf-header h2')).not.toHaveCSS('display', 'none'); // blank, so no size
  // (The moves above shifted whitespace between tags; BYTE's own writes leave none.)
  const tags = html => html.replace(/>\s+</g, '><');
  expect(tags(await browseHTML(page))).toBe(tags(before.replace('>Most relevant</span>', '> </span>')));
  expect(errors).toEqual([]);
});

test('YouTube keeps dropping the “Latest” header: BYTE gives up for this visit, YouTube’s header stays', async ({ page }) => {
  const errors = await open(page, SUBS, QUIET);
  // In a hidden tab the health checks judge nothing, so only the cap can stop it.
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  // YouTube's grid, as it might misbehave: every "Latest" row BYTE adds is removed again.
  await page.evaluate(() => {
    window.__dropped = 0;
    new MutationObserver(records => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n.classList?.contains('byte-sub-lower')) { window.__dropped++; n.remove(); }
        }
      }
    }).observe(document.body, { subtree: true, childList: true });
  });
  await addPage(page);
  // BYTE stops trying: none of its nodes or its attribute are left, YouTube's title shows.
  await expect.poll(() => page.evaluate(() => window.__dropped), { timeout: 15_000 }).toBeGreaterThan(5);
  await expect.poll(() => placement(page), { timeout: 15_000 }).toEqual({ top: null, lower: null, marked: false, count: 0 });
  await expect(page.locator('#rich-shelf-header h2')).toBeVisible();
  const dropped = await page.evaluate(() => window.__dropped);
  expect(dropped).toBeLessThanOrEqual(21); // the first placement + at most 20 re-insertions
  // Later ticks try no more.
  await tick(page);
  await tick(page);
  expect(await page.evaluate(() => window.__dropped)).toBe(dropped);
  expect(await placement(page)).toEqual({ top: null, lower: null, marked: false, count: 0 });
  // A new visit tries again.
  await page.evaluate(() => {
    const subs = document.querySelector('ytd-browse[page-subtype="subscriptions"]');
    window.__navigate('/', window.__page('home', window.__cards(['a', 'b'])));
    window.__navigate('/feed/subscriptions', subs);
  });
  await expect.poll(() => page.evaluate(() => window.__dropped)).toBeGreaterThan(dropped);
  expect(errors).toEqual([]);
});
