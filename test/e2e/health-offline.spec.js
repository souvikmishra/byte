// Health checks (round 3), offline: the real lib/core.js + lib/mark.js +
// content.js on the stored Subscriptions page (fragments/subscriptions.html)
// and small fake pages. Failures come from the debug flag
// (localStorage 'byte-debug-break') or from a page changed the way YouTube
// might change it. Harness: ./offline.js.
const { test, expect } = require('@playwright/test');
const { open, read, tick } = require('./offline');

const FRAGMENT = read('test/e2e/fragments/subscriptions.html');
const SUBS = 'https://www.youtube.com/feed/subscriptions';
const HEADERS_FAILED = [{ feature: 'subHeaders', check: 'header-placed' }];

function addPage(page, html = FRAGMENT) {
  return page.evaluate(h => {
    const tpl = document.createElement('template');
    tpl.innerHTML = h;
    const browse = tpl.content.querySelector('ytd-browse');
    document.querySelector('ytd-page-manager').append(browse);
  }, html);
}

const breakFeatures = (page, value) => page.evaluate(v => localStorage.setItem('byte-debug-break', v), value);
const notice = (page, feature = 'subHeaders') => page.locator(`[data-byte-notice="${feature}"]`);
const status = page => page.evaluate(() => window.__status());
const lastSent = page => page.evaluate(() => window.__sent.at(-1) || null);
const headersPlaced = page => page.evaluate(() => document.querySelectorAll('.byte-sub-head').length);
// Long enough for a failing check to be confirmed (two runs plus CONFIRM_MS):
// asserting nothing was reported after it means nothing failed.
async function confirmWindow(page) {
  const start = await page.evaluate(() => performance.now());
  await expect.poll(() => page.evaluate(() => performance.now()), { message: 'a failure would have been confirmed by now' })
    .toBeGreaterThan(start + 2 * 500 + 1500);
}

// Opens Subscriptions with the shelf, waits for BYTE's headers, then breaks `feature`.
async function brokenSubs(page, feature = 'subHeaders', stored = {}) {
  const errors = await open(page, SUBS, stored);
  await addPage(page);
  await expect.poll(() => headersPlaced(page)).toBe(2);
  await breakFeatures(page, feature);
  await tick(page); // a tick schedules the next check
  await expect(notice(page, feature)).toBeVisible();
  return errors;
}

test('a failing check: YouTube’s header is back, one notice above the grid, GET_STATUS and the icon hear it', async ({ page }) => {
  const errors = await brokenSubs(page);
  // BYTE stepped back: its headers are gone and YouTube's title shows.
  expect(await headersPlaced(page)).toBe(0);
  await expect(page.locator('ytd-rich-shelf-renderer[data-byte-headers]')).toHaveCount(0);
  await expect(page.locator('#rich-shelf-header h2')).toBeVisible();
  // The notice: round 2 copy, above the channel bar and the grid.
  const n = notice(page);
  await expect(n).toHaveCount(1);
  await expect(n.locator('.byte-note-msg')).toHaveText('BYTE couldn’t place its section headers. YouTube may have changed this page. They’re off here for now.');
  await expect(n.locator('.byte-note-msg strong')).toHaveText('BYTE couldn’t place its section headers.');
  await expect(n.getByRole('button', { name: 'Turn off section headers' })).toBeVisible();
  await expect(n.getByRole('link', { name: 'Report' })).toBeVisible();
  await expect(n.getByRole('button', { name: 'Dismiss' })).toBeVisible();
  await expect(n.locator('svg.byte-note-mk path')).toHaveCount(1);
  expect(await page.evaluate(() => {
    const wrap = document.querySelector('[data-byte-notice]');
    return [wrap.nextElementSibling?.id, wrap.nextElementSibling?.nextElementSibling?.id];
  })).toEqual(['byte-insight', 'contents']);
  // Only this page: the setting is untouched; the other features stay on.
  expect(await page.evaluate(() => window.__sets.filter(v => 'byte_sub_headers' in v))).toEqual([]);
  await expect(page.locator('#byte-grid-style')).toHaveCount(1);
  await expect(page.locator('#byte-style')).toHaveCount(1);
  await expect(page.locator('#byte-insight')).toHaveCount(1);
  // Told: the popup (GET_STATUS) and background.js (the tab's icon).
  expect((await status(page)).health).toEqual(HEADERS_FAILED);
  expect(await lastSent(page)).toEqual({ type: 'HEALTH', health: HEADERS_FAILED });
  // Later ticks neither place the headers again nor show a second notice.
  await tick(page);
  await expect.poll(() => page.evaluate(() => window.__sent.length)).toBe(1);
  await tick(page);
  expect(await headersPlaced(page)).toBe(0);
  await expect(page.locator('[data-byte-notice]')).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('× folds the notice away for this visit; a new visit shows it again, and Esc closes it', async ({ page }) => {
  const errors = await brokenSubs(page);
  await notice(page).getByRole('button', { name: 'Dismiss' }).click();
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  await tick(page);
  await tick(page);
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  expect((await status(page)).health).toEqual(HEADERS_FAILED); // dismissed, still paused here
  // Leave and come back: a new visit tries again (and the icon is told it's fine meanwhile).
  await page.evaluate(() => {
    const subs = document.querySelector('ytd-browse[page-subtype="subscriptions"]');
    window.__navigate('/', window.__page('home', window.__cards(['a', 'b'])));
    window.__navigate('/feed/subscriptions', subs);
  });
  expect(await page.evaluate(() => window.__sent.map(m => m.health.length))).toEqual([1, 0]);
  await expect.poll(() => headersPlaced(page)).toBe(2); // placed again on the new visit
  await expect(notice(page)).toBeVisible(); // still broken (the flag): told again
  expect(await page.evaluate(() => window.__sent.map(m => m.health.length))).toEqual([1, 0, 1]);
  // Esc, with focus in the notice, closes it.
  await notice(page).getByRole('link', { name: 'Report' }).focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('the notice is announced: its status region goes in empty and gets its words after', async ({ page }) => {
  const errors = await open(page, SUBS);
  await page.evaluate(() => {
    window.__noticeAtInsert = [];
    // Observer callbacks run after the inserting task: text set in that same
    // task would already be here, so empty means it came in a later one.
    new MutationObserver(records => {
      for (const r of records) {
        for (const n of r.addedNodes) {
          if (n.nodeType === 1 && n.hasAttribute('data-byte-notice')) {
            const status = n.querySelector('[role="status"]');
            window.__noticeAtInsert.push({ status: !!status, text: status ? status.querySelector('.byte-note-msg').textContent : null });
          }
        }
      }
    }).observe(document.body, { subtree: true, childList: true });
  });
  await addPage(page);
  await expect.poll(() => headersPlaced(page)).toBe(2);
  await breakFeatures(page, 'subHeaders');
  await tick(page);
  await expect(notice(page).locator('.byte-note-msg')).toHaveText('BYTE couldn’t place its section headers. YouTube may have changed this page. They’re off here for now.');
  expect(await page.evaluate(() => window.__noticeAtInsert)).toEqual([{ status: true, text: '' }]);
  // The buttons are there from the start.
  await expect(notice(page).getByRole('button', { name: 'Turn off section headers' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('dismissing from the keyboard moves focus to what comes next on the page, not to nowhere', async ({ page }) => {
  const errors = await brokenSubs(page);
  await notice(page).getByRole('button', { name: 'Dismiss' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  // The channel bar follows the notice: its first control has focus.
  expect(await page.evaluate(() => {
    const a = document.activeElement;
    return { inBar: !!a?.closest('#byte-insight'), body: a === document.body };
  })).toEqual({ inBar: true, body: false });
  expect(errors).toEqual([]);
});

test('Esc with the channel bar paused: focus goes to the first video after the notice', async ({ page }) => {
  const errors = await brokenSubs(page, 'channelBar');
  await notice(page, 'channelBar').getByRole('link', { name: 'Report' }).focus();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  expect(await page.evaluate(() => {
    const a = document.activeElement;
    const grid = document.querySelector('ytd-rich-grid-renderer > #contents');
    return { inGrid: !!(a && grid.contains(a)), body: a === document.body };
  })).toEqual({ inGrid: true, body: false });
  expect(errors).toEqual([]);
});

test('“Turn off section headers” writes the setting; the notice says so and the icon is told', async ({ page }) => {
  const errors = await brokenSubs(page);
  await notice(page).getByRole('button', { name: 'Turn off section headers' }).click();
  expect(await page.evaluate(() => window.__sets.filter(v => 'byte_sub_headers' in v))).toEqual([{ byte_sub_headers: false }]);
  await expect(notice(page).locator('.byte-note-msg')).toHaveText('Section headers are off. Turn them back on any time from BYTE’s toolbar button.');
  await expect(notice(page).getByRole('button', { name: 'Turn off section headers' })).toBeHidden();
  await expect(notice(page).getByRole('link', { name: 'Report' })).toBeHidden();
  await expect(notice(page).getByRole('button', { name: 'Dismiss' })).toBeFocused();
  // Off everywhere now, so nothing is "paused on this page" any more.
  expect((await status(page)).health).toEqual([]);
  expect(await lastSent(page)).toEqual({ type: 'HEALTH', health: [] });
  expect(errors).toEqual([]);
});

test('Report links to a prefilled issue with no page data, and sends no referrer', async ({ page }) => {
  const errors = await brokenSubs(page);
  const link = notice(page).getByRole('link', { name: 'Report' });
  await expect(link).toHaveAttribute('target', '_blank');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  const href = await link.getAttribute('href');
  const u = new URL(href);
  expect(`${u.origin}${u.pathname}`).toBe('https://github.com/souvikmishra/byte/issues/new');
  const body = u.searchParams.get('body');
  for (const part of ['(subHeaders)', 'header-placed', 'Page: subscriptions', '1.3.0', 'Browser: Chrome']) expect(body).toContain(part);
  expect(decodeURIComponent(href)).not.toMatch(/youtube\.com|northbound|Most relevant|Picked video|@/);
  expect(errors).toEqual([]);
});

test('only the broken feature is reported: the others pass their real checks meanwhile', async ({ page }) => {
  // The channel bar is forced to fail; by the time it is confirmed, the real
  // grid, Shorts and headers checks have run on the same page, many times.
  const errors = await brokenSubs(page, 'channelBar');
  await expect(notice(page, 'channelBar').locator('.byte-note-msg strong')).toHaveText('BYTE couldn’t place its channel bar.');
  await expect(page.locator('#byte-insight')).toHaveCount(0);
  expect((await status(page)).health).toEqual([{ feature: 'channelBar', check: 'grid-found' }]);
  expect(await headersPlaced(page)).toBe(2);
  await expect(page.locator('#byte-grid-style')).toHaveCount(1);
  // With no channel bar, the notice sits right before the grid.
  expect(await page.evaluate(() => document.querySelector('[data-byte-notice]').nextElementSibling.id)).toBe('contents');
  expect(errors).toEqual([]);
});

test('a real failure: the picks shelf pushed down within the first row is noticed once it holds', async ({ page }) => {
  const errors = await open(page, SUBS, { byte_channel_bar: false });
  await addPage(page);
  await expect.poll(() => headersPlaced(page)).toBe(2);
  await page.evaluate(() => {
    const grid = document.querySelector('ytd-rich-grid-renderer > #contents');
    const items = grid.querySelectorAll(':scope > ytd-rich-item-renderer');
    const section = grid.querySelector(':scope > ytd-rich-section-renderer');
    // Two videos before the shelf: still the top of the feed (3 per row), but not where BYTE expects it.
    for (const item of [...items].slice(0, 2)) grid.insertBefore(item, section);
  });
  await expect.poll(() => headersPlaced(page)).toBe(0); // fail safe at once
  await expect(notice(page)).toBeVisible(); // told once it held
  expect((await status(page)).health).toEqual(HEADERS_FAILED);
  expect(errors).toEqual([]);
});

test('a real failure: the shelf’s heading is no longer an h2, so BYTE can’t place its header; noticed once it holds', async ({ page }) => {
  const errors = await open(page, SUBS, { byte_channel_bar: false });
  await addPage(page);
  await expect.poll(() => headersPlaced(page)).toBe(2);
  await page.evaluate(() => {
    // YouTube swaps its heading element: the same title, in a div.
    const h2 = document.querySelector('#rich-shelf-header h2');
    const div = document.createElement('div');
    div.append(...h2.childNodes);
    h2.replaceWith(div);
  });
  await expect.poll(() => headersPlaced(page)).toBe(0); // fail safe at once
  await expect(notice(page)).toBeVisible(); // told once it held
  expect((await status(page)).health).toEqual(HEADERS_FAILED);
  expect(errors).toEqual([]);
});

test('a real failure: YouTube ignores the grid setting, so BYTE drops its grid style (no "Turn off": it has none)', async ({ page }) => {
  const errors = await open(page, SUBS, { byte_channel_bar: false });
  await addPage(page);
  await expect.poll(() => headersPlaced(page)).toBe(2);
  await expect(page.locator('#byte-grid-style')).toHaveCount(1);
  // YouTube renames its variable: four per row whatever BYTE sets.
  await page.evaluate(() => {
    const css = document.getElementById('yt-emulation');
    css.textContent = css.textContent.replace('var(--ytd-rich-grid-items-per-row, 4)', 'var(--ytd-rich-grid-columns, 4)');
  });
  await tick(page);
  await expect(notice(page, 'grid')).toBeVisible();
  await expect(page.locator('#byte-grid-style')).toHaveCount(0);
  await expect(notice(page, 'grid').locator('.byte-note-msg')).toHaveText('BYTE couldn’t set videos per row. YouTube may have changed this page. This page uses YouTube’s own layout for now.');
  await expect(notice(page, 'grid').locator('[data-byte-act="off"]')).toBeHidden();
  expect((await status(page)).health).toEqual([{ feature: 'grid', check: 'row-count' }]);
  expect(await headersPlaced(page)).toBe(2); // the headers check still passes
  expect(errors).toEqual([]);
});

test('Shorts: hidden ones pass; a Shorts link in a new wrapper is reported, and BYTE keeps hiding the rest', async ({ page }) => {
  const errors = await open(page, 'https://www.youtube.com/results?search_query=cat');
  await page.evaluate(() => {
    const el = document.createElement('ytd-search');
    // As live: the page element is a flex row; the results are a section list.
    el.style.setProperty('display', 'flex');
    el.innerHTML = '<div id="container"><ytd-section-list-renderer><div id="contents">'
      + '<grid-shelf-view-model><ytm-shorts-lockup-view-model><a href="/shorts/s1">s</a></ytm-shorts-lockup-view-model></grid-shelf-view-model>'
      + '<ytd-video-renderer><a href="/watch?v=w1">w</a></ytd-video-renderer></div></ytd-section-list-renderer></div>';
    document.querySelector('ytd-page-manager').append(el);
  });
  // Control: the hidden shelf alone passes, through a whole confirm window of
  // checks (no other check applies on search to wait on instead).
  await tick(page);
  await confirmWindow(page);
  expect((await status(page)).health).toEqual([]);
  await expect(page.locator('#byte-style')).toHaveCount(1);
  await page.evaluate(() => {
    document.querySelector('ytd-search #contents').insertAdjacentHTML('beforeend', '<yt-new-shorts-shelf><a href="/shorts/s2">s2</a></yt-new-shorts-shelf>');
  });
  await tick(page);
  await expect(notice(page, 'shorts')).toBeVisible();
  // Never reveals: the Shorts CSS stays, so the shelf BYTE still hides stays hidden.
  await expect(page.locator('#byte-style')).toHaveCount(1);
  await expect(page.locator('grid-shelf-view-model')).toBeHidden();
  await expect(notice(page, 'shorts').locator('.byte-note-msg')).toHaveText('Some Shorts got through on this page. YouTube may have changed it.');
  await expect(notice(page, 'shorts').locator('[data-byte-act="off"]')).toBeHidden(); // nothing to turn off
  await expect(notice(page, 'shorts').getByRole('link', { name: 'Report' })).toBeVisible();
  await expect(notice(page, 'shorts').getByRole('button', { name: 'Dismiss' })).toBeVisible();
  expect((await status(page)).health).toEqual([{ feature: 'shorts', check: 'shorts-visible' }]);
  expect((await status(page)).hidden.shorts).toBeGreaterThan(0);
  // No grid on search: the notice goes right before the results list, full width.
  expect(await page.evaluate(() => document.querySelector('ytd-search #contents').previousElementSibling.getAttribute('data-byte-notice'))).toBe('shorts');
  const [box, list] = await Promise.all([notice(page, 'shorts').boundingBox(), page.locator('ytd-search #contents').boundingBox()]);
  expect(box.width).toBeCloseTo(list.width, 0);
  expect(box.height).toBeLessThan(120);
  expect(errors).toEqual([]);
});

// ── No false failures (fix round 1) ──

async function subsPage(page, build) {
  const errors = await open(page, SUBS, { byte_channel_bar: false });
  await addPage(page);
  await expect.poll(() => headersPlaced(page)).toBe(2);
  await page.evaluate(build);
  await tick(page);
  await confirmWindow(page);
  return errors;
}

test('no picks shelf, an unrendered shelf at the top and a hidden one after 4 videos: no failure', async ({ page }) => {
  const errors = await subsPage(page, () => {
    const grid = document.querySelector('ytd-rich-grid-renderer > #contents');
    const picks = grid.querySelector(':scope > ytd-rich-section-renderer');
    // A hidden copy of a titled shelf after the 4th video.
    const hidden = picks.cloneNode(true);
    hidden.style.setProperty('display', 'none');
    grid.querySelectorAll(':scope > ytd-rich-item-renderer')[3].after(hidden);
    // The picks shelf is replaced by an unpopulated one (no title, no videos yet).
    const empty = document.createElement('ytd-rich-section-renderer');
    empty.innerHTML = '<div id="content"><ytd-rich-shelf-renderer><div id="rich-shelf-header"><h2><span id="title"></span></h2></div><div id="contents"></div></ytd-rich-shelf-renderer></div>';
    picks.replaceWith(empty);
  });
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  expect((await status(page)).health).toEqual([]);
  expect(errors).toEqual([]);
});

test('no picks shelf, a titled shelf further down the feed: no failure', async ({ page }) => {
  const errors = await subsPage(page, () => {
    const grid = document.querySelector('ytd-rich-grid-renderer > #contents');
    const picks = grid.querySelector(':scope > ytd-rich-section-renderer');
    grid.querySelectorAll(':scope > ytd-rich-item-renderer')[3].after(picks); // after the first row (3 per row)
  });
  expect(await headersPlaced(page)).toBe(0); // BYTE places nothing (Task 2's rule)
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  expect((await status(page)).health).toEqual([]);
  expect(errors).toEqual([]);
});

// Only what is laid out counts, for placement and the check alike: a card or a
// shelf that isn't shown (BYTE's own Hide Shorts hides Short cards) is passed over.
async function subsPageLoaded(page, build) {
  const errors = await open(page, SUBS, { byte_channel_bar: false });
  await page.evaluate(build => {
    const tpl = document.createElement('template');
    tpl.innerHTML = build.html;
    const browse = tpl.content.querySelector('ytd-browse');
    new Function('browse', build.fn)(browse);
    document.querySelector('ytd-page-manager').append(browse);
  }, { html: FRAGMENT, fn: `(${build})(browse)` });
  return errors;
}

test('a Short card first, hidden by BYTE’s Hide Shorts: the headers are placed, no failure', async ({ page }) => {
  const errors = await subsPageLoaded(page, browse => {
    const grid = browse.querySelector('ytd-rich-grid-renderer > #contents');
    const short = document.createElement('ytd-rich-item-renderer');
    short.id = 'byte-test-short';
    short.innerHTML = '<a href="/shorts/s1">A Short</a>';
    grid.prepend(short);
  });
  await expect(page.locator('#byte-test-short')).toBeHidden(); // BYTE's Shorts CSS, not the test
  await expect.poll(() => headersPlaced(page)).toBe(2);
  await expect(page.locator('ytd-rich-shelf-renderer[data-byte-headers]')).toHaveCount(1);
  await tick(page);
  await confirmWindow(page);
  expect(await headersPlaced(page)).toBe(2);
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  expect((await status(page)).health).toEqual([]);
  expect(errors).toEqual([]);
});

test('a hidden titled shelf before the shown one: both pass it over; the headers go on the shown shelf, no failure', async ({ page }) => {
  const errors = await subsPageLoaded(page, browse => {
    const grid = browse.querySelector('ytd-rich-grid-renderer > #contents');
    const hidden = grid.querySelector(':scope > ytd-rich-section-renderer').cloneNode(true);
    hidden.id = 'byte-test-hidden-shelf';
    hidden.style.setProperty('display', 'none');
    grid.prepend(hidden);
  });
  await expect.poll(() => headersPlaced(page)).toBe(2);
  expect(await page.evaluate(() => {
    const marked = document.querySelector('ytd-rich-shelf-renderer[data-byte-headers]');
    const top = document.querySelector('.byte-sub-top');
    return {
      markedHidden: !!marked.closest('#byte-test-hidden-shelf'),
      topHidden: !!top.closest('#byte-test-hidden-shelf'),
    };
  })).toEqual({ markedHidden: false, topHidden: false });
  await expect(page.locator('.byte-sub-top')).toBeVisible();
  await tick(page);
  await confirmWindow(page);
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  expect((await status(page)).health).toEqual([]);
  expect(errors).toEqual([]);
});

test('a hidden tab judges nothing; once it is shown, the checks run', async ({ page }) => {
  const errors = await open(page, SUBS);
  await addPage(page);
  await expect.poll(() => headersPlaced(page)).toBe(2);
  await page.evaluate(() => {
    window.__hidden = true;
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__hidden });
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__hidden ? 'hidden' : 'visible') });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await breakFeatures(page, 'subHeaders');
  await tick(page);
  await confirmWindow(page);
  expect((await status(page)).health).toEqual([]);
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
  expect(await headersPlaced(page)).toBe(2);
  await page.evaluate(() => { window.__hidden = false; document.dispatchEvent(new Event('visibilitychange')); });
  await expect(notice(page)).toBeVisible();
  expect((await status(page)).health).toEqual(HEADERS_FAILED);
  expect(errors).toEqual([]);
});
