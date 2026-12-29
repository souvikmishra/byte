// The popup's mirror chart and copy, with no YouTube involved: popup.html is
// loaded on its own with a stubbed `chrome` whose active tab reports a Home feed.
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { test, expect } = require('@playwright/test');

const POPUP = pathToFileURL(path.resolve(__dirname, '..', '..', 'popup', 'popup.html')).href;

// `statuses` (optional): GET_STATUS answers in call order; the last one repeats.
// An answer's __delay (ms) delays it; __fail answers like a tab that can't reply.
// window.__getStatusCalls counts the calls; window.__storageChanged fires onChanged.
function installChrome(arg) {
  const { status, data, statuses } = Array.isArray(arg) ? { status: { page: 'home', channelCounts: arg }, data: {} } : arg;
  const answers = statuses || [status];
  const port = () => ({ postMessage() {}, disconnect() {}, onMessage: { addListener() {} }, onDisconnect: { addListener() {} } });
  const changed = [];
  window.__getStatusCalls = 0;
  window.__storageChanged = changes => changed.forEach(fn => fn(changes, 'local'));
  window.chrome = {
    runtime: {
      lastError: undefined,
      getManifest: () => ({ version: '1.0.0' }),
      onMessage: { addListener(fn) { window.__runtimeMessage = fn; } },
    },
    storage: {
      local: { get(keys, cb) { cb({ ...data }); }, set(values, cb) { if (cb) cb(); } },
      onChanged: { addListener(fn) { changed.push(fn); } },
    },
    tabs: {
      getCurrent(cb) { cb(undefined); },
      query(q, cb) { cb([{ id: 1, url: 'https://www.youtube.com/' }]); },
      connect: port,
      sendMessage(id, msg, cb) {
        const { __delay = 10, __fail, ...answer } = answers[Math.min(window.__getStatusCalls++, answers.length - 1)];
        setTimeout(() => cb(__fail ? undefined : { sessionBlocked: 3, page: 'other', channelCounts: [], hidden: { shorts: 0, promos: 0 }, channel: null, ...answer }), __delay);
      },
      get(id, cb) { cb({ id, url: 'https://www.youtube.com/' }); },
      onActivated: { addListener() {} },
    },
  };
}

// 146 channels, 208 videos: the shape of a varied real feed.
const VARIED = [6, 5, 4, 4, 3, 3, 3, 3, ...Array(39).fill(2), ...Array(99).fill(1)];
const LOOP = [9, 8, 6, 5, 4, 4, 3, 2, 2, 1, 1, 1, 1, 1];

test('a varied feed keeps a visible chart and honest copy', async ({ page }) => {
  await page.addInitScript(installChrome, VARIED);
  await page.goto(POPUP);
  await expect(page.locator('#mirror-headline')).toHaveText('Varied feed');
  await expect(page.locator('#mirror-sub')).toHaveText('146 channels across 208 videos; your top 10 fill 16%');
  const bars = page.locator('#mirror-bars i');
  await expect(bars).toHaveCount(24);
  const widths = await bars.evaluateAll(els => els.map(e => e.offsetWidth));
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(4);
  await expect(page.locator('#mirror-bars .bars-more')).toHaveText('+122 more');
  await expect(page.locator('#mirror-bars i.top')).toHaveCount(0);
});

test('a loop feed names the repeat channels and marks them', async ({ page }) => {
  await page.addInitScript(installChrome, LOOP);
  await page.goto(POPUP);
  await expect(page.locator('#mirror-headline')).toHaveText('4 channels');
  await expect(page.locator('#mirror-bars i.top')).toHaveCount(4);
});

const open = async (page, status, data = {}) => {
  await page.addInitScript(installChrome, { status, data });
  await page.goto(POPUP);
};
const headline = page => page.locator('#mirror-headline');
const sub = page => page.locator('#mirror-sub');
const where = page => page.locator('#where');

test('subscriptions: mirror with the subscriptions feed wording', async ({ page }) => {
  await open(page, { page: 'subscriptions', channelCounts: LOOP });
  await expect(headline(page)).toHaveText('4 channels');
  await expect(sub(page)).toContainText('subscriptions feed');
  await expect(page.locator('#mirror-bars i.top')).toHaveCount(4);
  await expect(where(page)).toHaveText('your subscriptions feed');
  await expect(page.locator('#compare')).toBeEnabled();
});

test('home: header says your home feed', async ({ page }) => {
  await open(page, { page: 'home', channelCounts: LOOP });
  await expect(where(page)).toHaveText('your home feed');
});

test('channel in feed memory shows its share', async ({ page }) => {
  const memory = { source: 'home', at: Date.now() - 5 * 60000, total: 40, counts: { '/@kurzgesagt': 6, '/@other': 2 } };
  await open(page, { page: 'channel', channel: '/@kurzgesagt' }, { byte_feed_memory: memory });
  await expect(headline(page)).toHaveText('6 of 40');
  await expect(sub(page)).toHaveText('videos on your home feed came from this channel (5 min ago)');
  await expect(page.locator('#mirror-share')).toBeVisible();
  await expect(page.locator('#mirror-share-pct')).toHaveText('15%');
  await expect(page.locator('#window')).toHaveClass(/big/);
  await expect(page.locator('#mirror-bars')).toBeHidden();
  await expect(where(page)).toBeHidden();
});

test('a channel with a tiny share reads <1%, not 0%', async ({ page }) => {
  const memory = { source: 'home', at: Date.now(), total: 400, counts: { '/@kurzgesagt': 1, '/@other': 399 } };
  await open(page, { page: 'channel', channel: '/@kurzgesagt' }, { byte_feed_memory: memory });
  await expect(headline(page)).toHaveText('1 of 400');
  await expect(page.locator('#mirror-share-pct')).toHaveText('<1%');
});

test('channel not in feed memory', async ({ page }) => {
  const memory = { source: 'subscriptions', at: Date.now(), total: 40, counts: { '/@other': 2 } };
  await open(page, { page: 'channel', channel: '/@kurzgesagt' }, { byte_feed_memory: memory });
  await expect(headline(page)).toHaveText('Not in your feed lately');
  await expect(page.locator('#mirror-share')).toBeHidden();
  await expect(page.locator('#window')).not.toHaveClass(/big/);
  await expect(sub(page)).toHaveText('None of the 40 videos on your subscriptions feed last time came from this channel.');
});

test('watch page hints at Keep playing', async ({ page }) => {
  await open(page, { page: 'watch' });
  await expect(headline(page)).toHaveText('Keep playing is on');
  await expect(sub(page)).toHaveText('Search or browse; this video keeps playing in the corner.');
  await expect(page.locator('#compare')).toBeEnabled();
});

test('search shows what BYTE hid', async ({ page }) => {
  await open(page, { page: 'search', hidden: { shorts: 14, promos: 2 } });
  await expect(headline(page)).toHaveText('BYTE hid 14 Shorts here');
  await expect(sub(page)).toHaveText('and 2 promo shelves');
  await expect(where(page)).toBeHidden();
});

test('nothing hidden says so', async ({ page }) => {
  await open(page, { page: 'other' });
  await expect(headline(page)).toHaveText('Nothing to hide here');
  await expect(sub(page)).toHaveText('BYTE is on and keeps watching as the page loads.');
});

test('the receipt follows a toggle: it refreshes the page status', async ({ page }) => {
  await page.addInitScript(installChrome, {
    data: { byte_hide_promos: false },
    statuses: [{ page: 'search', hidden: { shorts: 4, promos: 0 } }, { page: 'search', hidden: { shorts: 4, promos: 2 } }],
  });
  await page.goto(POPUP);
  await expect(headline(page)).toHaveText('BYTE hid 4 Shorts here');
  await expect(sub(page)).toHaveText('');
  await page.locator('#toggle-promos').click();
  await expect(sub(page)).toHaveText('and 2 promo shelves');
  expect(await page.evaluate(() => window.__getStatusCalls)).toBe(2);
});

test('a refresh due during hold to compare waits for the release (the page hides nothing while held)', async ({ page }) => {
  await page.addInitScript(installChrome, {
    data: { byte_hide_promos: false },
    statuses: [{ page: 'search', hidden: { shorts: 4, promos: 0 } }, { page: 'search', hidden: { shorts: 4, promos: 2 } }],
  });
  await page.goto(POPUP);
  await expect(headline(page)).toHaveText('BYTE hid 4 Shorts here');
  await page.locator('#toggle-promos').click(); // a refresh is due in 500ms
  const compare = page.locator('#compare');
  await compare.focus();
  await page.keyboard.down(' ');
  const start = await page.evaluate(() => performance.now());
  await expect.poll(() => page.evaluate(() => performance.now()), { message: 'past the refresh delay' }).toBeGreaterThan(start + 800);
  expect(await page.evaluate(() => window.__getStatusCalls)).toBe(1);
  await page.keyboard.up(' ');
  await expect(sub(page)).toHaveText('and 2 promo shelves');
  expect(await page.evaluate(() => window.__getStatusCalls)).toBe(2);
});

test('a switch turned off drops its count at once', async ({ page }) => {
  await open(page, { page: 'search', hidden: { shorts: 4, promos: 0 } });
  await expect(headline(page)).toHaveText('BYTE hid 4 Shorts here');
  await page.locator('#toggle-shorts').click();
  await expect(headline(page)).toHaveText('Nothing to hide here');
});

test('a setting changed elsewhere refreshes the page status too', async ({ page }) => {
  await page.addInitScript(installChrome, {
    data: {},
    statuses: [{ page: 'search', hidden: { shorts: 4, promos: 0 } }, { page: 'search', hidden: { shorts: 7, promos: 0 } }],
  });
  await page.goto(POPUP);
  await expect(headline(page)).toHaveText('BYTE hid 4 Shorts here');
  // The count changes on its own as the page loads: no refresh for it.
  await page.evaluate(() => window.__storageChanged({ byte_count: { newValue: 99 } }));
  await page.evaluate(() => window.__storageChanged({ byte_grid_columns: { newValue: 5 } }));
  await expect(headline(page)).toHaveText('BYTE hid 7 Shorts here');
  expect(await page.evaluate(() => window.__getStatusCalls)).toBe(2);
});

test('a failed refresh never hides a first answer that is still on its way', async ({ page }) => {
  await page.addInitScript(installChrome, {
    data: {},
    statuses: [{ page: 'search', hidden: { shorts: 4, promos: 0 }, __delay: 1500 }, { __fail: true }],
  });
  await page.goto(POPUP);
  await page.locator('#grid-inc').click(); // refresh after 500ms fails; the first answer lands at 1.5s
  await expect(headline(page)).toHaveText('BYTE hid 4 Shorts here');
  expect(await page.evaluate(() => window.__getStatusCalls)).toBe(2);
});

// ── Health (round 3): Popup 2's row line and Popup 3's footer link ──

const note = (page, id) => page.locator(`#note-${id}`);
const suggest = page => page.locator('#suggest');
const BAR_FAILED = [{ feature: 'channelBar', check: 'grid-found' }];

test('a feature that stepped back: its row says “Paused on this page”, the switch stays on, the footer reports', async ({ page }) => {
  await open(page, { page: 'subscriptions', channelCounts: LOOP, health: BAR_FAILED });
  await expect(note(page, 'channelBar')).toBeVisible();
  await expect(note(page, 'channelBar')).toHaveText('Paused on this page');
  await expect(page.locator('.row[data-feature="channelBar"]')).toHaveClass(/\btwo\b/);
  await expect(page.locator('#toggle-channelBar')).toBeChecked();
  await expect(page.locator('#toggle-channelBar')).toHaveAttribute('aria-describedby', 'note-channelBar');
  // The label's name stays the feature's name; the line is its description.
  await expect(page.getByRole('switch', { name: 'Channel bar', exact: true })).toBeVisible();
  for (const id of ['shorts', 'list', 'grid', 'titles', 'promos', 'miniplayer']) await expect(note(page, id)).toBeHidden();
  await expect(suggest(page)).toHaveText('Report a problem on this page');
  const href = await suggest(page).getAttribute('href');
  const u = new URL(href);
  expect(`${u.origin}${u.pathname}`).toBe('https://github.com/souvikmishra/byte/issues/new');
  for (const part of ['(channelBar)', 'grid-found', 'Page: subscriptions', 'BYTE version: 1.0.0']) expect(u.searchParams.get('body')).toContain(part);
  expect(decodeURIComponent(href)).not.toMatch(/youtube\.com/);
  await expect(suggest(page)).toHaveAttribute('rel', 'noopener noreferrer');
  // The mirror stays (popup 2 changes one row, not the window).
  await expect(headline(page)).toHaveText('4 channels');
});

test('healthy: no line anywhere, and the footer suggests a feature', async ({ page }) => {
  await open(page, { page: 'subscriptions', channelCounts: LOOP, health: [] });
  await expect(headline(page)).toHaveText('4 channels');
  await expect(page.locator('.note:visible')).toHaveCount(0);
  await expect(page.locator('.row.two')).toHaveCount(0);
  await expect(page.locator('#toggle-channelBar')).not.toHaveAttribute('aria-describedby', /./);
  await expect(suggest(page)).toHaveText('Suggest a feature');
  await expect(suggest(page)).toHaveAttribute('href', 'https://github.com/souvikmishra/byte/issues/new');
});

test('switching the paused feature off clears its line and the footer link', async ({ page }) => {
  await open(page, { page: 'subscriptions', channelCounts: LOOP, health: BAR_FAILED });
  await expect(note(page, 'channelBar')).toBeVisible();
  await page.locator('#toggle-channelBar').click();
  await expect(note(page, 'channelBar')).toBeHidden();
  await expect(suggest(page)).toHaveText('Suggest a feature');
});

test('the videos-per-row row (a stepper) gets the line too; paused BYTE shows none', async ({ page }) => {
  await open(page, { page: 'home', channelCounts: LOOP, health: [{ feature: 'grid', check: 'row-count' }] });
  await expect(note(page, 'grid')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Videos per row' })).toHaveAttribute('aria-describedby', 'note-grid');
  await page.locator('#pause').click();
  await expect(note(page, 'grid')).toBeHidden();
  await expect(suggest(page)).toHaveText('Suggest a feature');
});

test('videos per row: + stops at 15, and − turns it back on', async ({ page }) => {
  await open(page, { page: 'home', channelCounts: LOOP }, { byte_grid_columns: 14 });
  await expect(page.locator('#grid-inc')).toBeEnabled();
  await page.locator('#grid-inc').click();
  await expect(page.locator('#grid-count')).toHaveText('15');
  await expect(page.locator('#grid-inc')).toBeDisabled();
  await expect(page.locator('#grid-dec')).toBeEnabled();
  await page.locator('#grid-dec').click();
  await expect(page.locator('#grid-count')).toHaveText('14');
  await expect(page.locator('#grid-inc')).toBeEnabled();
});

test('videos per row: a stored value above 15 shows as 15, with + off', async ({ page }) => {
  await open(page, { page: 'home', channelCounts: LOOP }, { byte_grid_columns: 22 });
  await expect(page.locator('#grid-count')).toHaveText('15');
  await expect(page.locator('#grid-inc')).toBeDisabled();
});

test('a health change the tab reports while the popup is open shows at once (that tab only)', async ({ page }) => {
  await open(page, { page: 'subscriptions', channelCounts: LOOP, health: [] });
  await expect(headline(page)).toHaveText('4 channels');
  await page.evaluate(h => window.__runtimeMessage({ type: 'HEALTH', health: h }, { tab: { id: 2 } }), BAR_FAILED);
  await expect(note(page, 'channelBar')).toBeHidden();
  await page.evaluate(h => window.__runtimeMessage({ type: 'HEALTH', health: h }, { tab: { id: 1 } }), BAR_FAILED);
  await expect(note(page, 'channelBar')).toBeVisible();
  await expect(suggest(page)).toHaveText('Report a problem on this page');
  await page.evaluate(() => window.__runtimeMessage({ type: 'HEALTH', health: [] }, { tab: { id: 1 } }));
  await expect(note(page, 'channelBar')).toBeHidden();
});

test('the report names the page that sent the health update, not the page GET_STATUS saw', async ({ page }) => {
  await open(page, { page: 'home', channelCounts: LOOP, health: [] });
  await expect(headline(page)).toHaveText('4 channels');
  await page.evaluate(() => window.__runtimeMessage({ type: 'HEALTH', health: [{ feature: 'shorts', check: 'shorts-visible' }], page: 'search' }, { tab: { id: 1 } }));
  await expect(suggest(page)).toHaveText('Report a problem on this page');
  const body = new URL(await suggest(page).getAttribute('href')).searchParams.get('body');
  expect(body).toContain('- Page: search');
});

test('Shorts that got through: its row says so (it isn’t paused), and the footer reports', async ({ page }) => {
  await open(page, { page: 'search', hidden: { shorts: 4, promos: 0 }, health: [{ feature: 'shorts', check: 'shorts-visible' }] });
  await expect(note(page, 'shorts')).toBeVisible();
  await expect(note(page, 'shorts')).toHaveText('Some got through on this page');
  await expect(page.locator('#toggle-shorts')).toBeChecked();
  await expect(suggest(page)).toHaveText('Report a problem on this page');
});

test('hold to compare states only what the page really changes: a paused feature is left out', async ({ page }) => {
  await open(page, { page: 'home', channelCounts: LOOP, health: [{ feature: 'grid', check: 'row-count' }] });
  await expect(note(page, 'grid')).toBeVisible();
  const compare = page.locator('#compare');
  await expect(compare).toBeEnabled();
  await compare.focus();
  await page.keyboard.down(' ');
  await expect(page.locator('#summary')).toHaveText('BYTE changes this page: hides Shorts and promos · adds the channel bar');
  await page.keyboard.up(' ');
});

// Round 9 (KIV-40): no banner. The label sits on the button's line, nothing
// covers it, and the summary is only for screen readers.
test('hold to compare: the label sits beside the pressed button, uncovered, and turns to “With BYTE” on release', async ({ page }) => {
  await open(page, { page: 'home', channelCounts: LOOP });
  const label = page.locator('#compare-label');
  const compare = page.locator('#compare');
  await expect(compare).toBeEnabled();
  const uncovered = () => label.evaluate(el => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return !!top && el.contains(top);
  });
  const overlapsButton = () => page.evaluate(() => {
    const a = document.getElementById('compare-label').getBoundingClientRect();
    const b = document.getElementById('compare').getBoundingClientRect();
    return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
  });

  await expect(label).toHaveCSS('opacity', '0');
  await compare.focus();
  await page.keyboard.down(' ');
  await expect(label).toHaveText('Without BYTE');
  await expect(label).toHaveAttribute('data-kind', 'off');
  await expect(label).toHaveCSS('opacity', '1');
  await expect(compare).toHaveCSS('opacity', '1');
  expect(await uncovered()).toBe(true);
  expect(await overlapsButton()).toBe(false);
  // The summary is still announced, but no longer drawn over the picture.
  await expect(page.locator('#summary')).toHaveText(/^BYTE changes this page: /);
  const box = await page.locator('#summary').boundingBox();
  expect(box.width * box.height).toBeLessThanOrEqual(1);
  await expect(page.locator('#wf-caption')).toHaveText('');

  await page.keyboard.up(' ');
  await expect(label).toHaveText('With BYTE');
  await expect(label).toHaveAttribute('data-kind', 'on');
  expect(await uncovered()).toBe(true);
  // Then the mirror comes back and the label goes.
  await expect(label).toHaveCSS('opacity', '0');
  await expect(page.locator('#window')).not.toHaveClass(/show-pic/);
});

test('List view on: Videos per row is off, says why, and keeps its number', async ({ page }) => {
  await page.addInitScript(installChrome, { status: { page: 'home' }, data: { byte_list_view: true, byte_grid_columns: 5 } });
  await page.goto(POPUP);
  await expect(page.locator('#toggle-list')).toBeChecked();
  await expect(page.locator('.row[data-feature=grid] .note')).toHaveText('Off in List view');
  await expect(page.locator('#grid-dec')).toBeDisabled();
  await expect(page.locator('#grid-inc')).toBeDisabled();
  await expect(page.locator('#grid-count')).toHaveText('5');
  await page.locator('label:has(#toggle-list), #toggle-list').first().click();
  await expect(page.locator('.row[data-feature=grid] .note')).toBeHidden();
  await expect(page.locator('#grid-inc')).toBeEnabled();
});

test('the switches are in the approved order', async ({ page }) => {
  await page.addInitScript(installChrome, { status: { page: 'home' }, data: {} });
  await page.goto(POPUP);
  expect(await page.locator('.row[data-feature]').evaluateAll(els => els.map(e => e.dataset.feature)))
    .toEqual(['shorts', 'list', 'grid', 'titles', 'promos', 'miniplayer', 'channelBar']);
});

test('the popup fits Chrome’s 600px with every line showing', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  await page.addInitScript(installChrome, { status: { page: 'home', channelCounts: VARIED, health: [{ feature: 'channelBar', check: 'grid-found' }] }, data: { byte_list_view: true } });
  await page.goto(POPUP);
  await expect(page.locator('.row[data-feature=channelBar] .note')).toBeVisible();
  await expect(page.locator('.row[data-feature=grid] .note')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBeLessThanOrEqual(600);
});
