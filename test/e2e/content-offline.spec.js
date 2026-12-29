// content.js against a fake YouTube page, offline (harness: ./offline.js).
const { test, expect } = require('@playwright/test');
const { open, tick } = require('./offline');

// The bar's position: the page-subtype of the ytd-browse holding it, and
// whether it sits right before that page's grid #contents.
const barPlace = page => page.evaluate(() => {
  const bar = document.getElementById('byte-insight');
  if (!bar) return null;
  return { page: bar.closest('ytd-browse')?.getAttribute('page-subtype'), beforeGrid: bar.nextElementSibling?.id === 'contents' };
});

test('the channel bar moves to the grid of the page being shown', async ({ page }) => {
  const errors = await open(page, 'https://www.youtube.com/feed/subscriptions');
  await page.evaluate(() => {
    document.querySelector('ytd-page-manager').append(window.__page('subscriptions', window.__cards(['a', 'a', 'b'])));
  });
  await expect.poll(() => barPlace(page)).toEqual({ page: 'subscriptions', beforeGrid: true });
  // The logo: Home is a new ytd-browse; the Subscriptions one stays, hidden.
  await page.evaluate(() => window.__navigate('/', window.__page('home', window.__cards(['c', 'c', 'd']))));
  await expect.poll(() => barPlace(page)).toEqual({ page: 'home', beforeGrid: true });
  await expect(page.locator('#byte-insight .byte-ib-summary')).toContainText('2 channels');
  // And back again.
  await page.evaluate(() => window.__navigate('/feed/subscriptions', document.querySelector('ytd-browse[page-subtype="subscriptions"]')));
  await expect.poll(() => barPlace(page)).toEqual({ page: 'subscriptions', beforeGrid: true });
  expect(errors).toEqual([]);
});

test('feed memory: the first ticks before the grid renders do not hold back the first write', async ({ page }) => {
  const errors = await open(page);
  // An empty home page first (YouTube renders the grid later): ticks find no cards.
  await page.evaluate(() => document.querySelector('ytd-page-manager').append(window.__page('home', '')));
  await tick(page);
  expect(await page.evaluate(() => window.__memories().length)).toBe(0);
  await page.evaluate(() => { document.querySelector('#contents').innerHTML = window.__cards(['a', 'a', 'b']); });
  await expect.poll(() => page.evaluate(() => window.__memories().map(m => m.total))).toEqual([3]);
  expect(errors).toEqual([]);
});

test('feed memory: leaving the feed writes what it last showed, without waiting for the throttle', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => document.querySelector('ytd-page-manager').append(window.__page('home', window.__cards(['a', 'a', 'b']))));
  await expect.poll(() => page.evaluate(() => window.__memories().map(m => m.total))).toEqual([3]);
  // More of the feed loads within the throttle window, then the user leaves.
  await page.evaluate(() => { document.querySelector('#contents').insertAdjacentHTML('beforeend', window.__cards(['c', 'd'])); });
  await tick(page);
  expect(await page.evaluate(() => window.__memories().length)).toBe(1);
  await page.evaluate(() => window.__navigate('/@a', window.__page('channel', '')));
  const memories = await page.evaluate(() => window.__memories());
  expect(memories.map(m => [m.source, m.total])).toEqual([['home', 3], ['home', 5]]);
  expect(memories[1].counts).toEqual({ '/@a': 2, '/@b': 1, '/@c': 1, '/@d': 1 });
  // Leaving a page that is not a feed writes nothing.
  await page.evaluate(() => window.__navigate('/results?search_query=x', window.__page('search', '')));
  expect(await page.evaluate(() => window.__memories().length)).toBe(2);
  expect(errors).toEqual([]);
});

test('feed memory: another tab replaced it, so leaving an unchanged feed writes it again', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => document.querySelector('ytd-page-manager').append(window.__page('home', window.__cards(['a', 'a', 'b']))));
  await expect.poll(() => page.evaluate(() => window.__memories().map(m => m.total))).toEqual([3]);
  // Another tab remembers its Subscriptions feed (no write from this tab).
  await page.evaluate(() => window.__change({ byte_feed_memory: { source: 'subscriptions', at: Date.now(), total: 2, counts: { '/@z': 2 } } }));
  // This tab leaves its unchanged Home feed: the shared value must describe it again.
  await page.evaluate(() => window.__navigate('/@a', window.__page('channel', '')));
  const memories = await page.evaluate(() => window.__memories());
  expect(memories.map(m => [m.source, m.total])).toEqual([['home', 3], ['home', 3]]);
  expect(errors).toEqual([]);
});

test('receipt counts distinct Shorts videos; the Shorts chip is not one', async ({ page }) => {
  const errors = await open(page, 'https://www.youtube.com/results?search_query=cat');
  await page.evaluate(() => {
    const el = document.createElement('ytd-search');
    const shorts = ['s1', 's2', 's3'].map(id => `<ytm-shorts-lockup-view-model><a href="/shorts/${id}"></a><a href="/shorts/${id}">t</a></ytm-shorts-lockup-view-model>`).join('');
    el.innerHTML = '<yt-chip-cloud-chip-renderer><span title="Shorts">Shorts</span></yt-chip-cloud-chip-renderer>'
      + `<grid-shelf-view-model>${shorts}</grid-shelf-view-model>`
      + '<ytd-video-renderer><a href="/shorts/s4"></a></ytd-video-renderer>'
      + '<ytd-video-renderer><a href="/watch?v=w1"></a></ytd-video-renderer>';
    document.querySelector('ytd-page-manager').append(el);
  });
  await expect.poll(() => page.evaluate(() => window.__status().then(s => s.hidden.shorts))).toBe(4);
  expect(errors).toEqual([]);
});

test('no rich grid: the tick never walks the channels', async ({ page }) => {
  const errors = await open(page, 'https://www.youtube.com/results?search_query=cat');
  await page.evaluate(() => {
    const el = document.createElement('ytd-search');
    el.innerHTML = '<ytd-rich-item-renderer><a href="/@a">a</a></ytd-rich-item-renderer>';
    document.querySelector('ytd-page-manager').append(el);
    // Count the walks: collectChannelData is the only reader of this selector.
    window.__walks = 0;
    const qsa = Element.prototype.querySelectorAll;
    Element.prototype.querySelectorAll = function (sel) {
      if (sel === 'ytd-rich-item-renderer') window.__walks++;
      return qsa.call(this, sel);
    };
  });
  await tick(page);
  expect(await page.evaluate(() => window.__walks)).toBe(0);
  await expect(page.locator('#byte-insight')).toHaveCount(0);
  expect(errors).toEqual([]);
});

// ── Channel bar v2 ──────────────────────────────────────

// A card with an optional channel picture, as YouTube nests it.
const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');
async function openBar(page, cards, options) {
  await page.route('https://yt3.ggpht.com/**', route => route.fulfill({ contentType: 'image/png', body: PIXEL }));
  const errors = await open(page, undefined, undefined, options);
  await page.evaluate(html => document.querySelector('ytd-page-manager').append(window.__page('home', html)), cards);
  await expect(page.locator('#byte-insight .byte-ib-summary')).toBeVisible();
  return errors;
}
const card = (ch, pic = '') => `<ytd-rich-item-renderer><yt-avatar-shape>${pic ? `<img src="https://yt3.ggpht.com/${pic}">` : '<img>'}</yt-avatar-shape><a href="/@${ch}">${ch}</a></ytd-rich-item-renderer>`;
// Varied: alpha and beta together are under half of the 11 videos.
const ONES = ['gamma', 'delta', 'epsilon', 'zeta', 'eta', 'theta'];
const FEED = [card('alpha', 'a.png'), card('alpha'), card('alpha'), card('beta'), card('beta'), ...ONES.map(ch => card(ch))].join('');

test('channel bar: the row is one button; it unfolds the ranked list, and the one-video count unfolds the names', async ({ page }) => {
  const errors = await openBar(page, FEED);
  const bar = page.locator('#byte-insight');
  const toggle = bar.locator('.byte-ib-toggle');
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(toggle).toHaveAttribute('aria-label', '8 channels, 11 videos. Most from alpha, 3 videos.');
  expect((await toggle.boundingBox()).height).toBeLessThanOrEqual(30);
  await expect(bar.locator('.byte-ib-toggle .byte-av')).toHaveCount(0);
  // Slices are sized by videos through CSSOM: 3, 2, then the six one-video channels.
  expect(await bar.locator('.byte-seg').evaluateAll(els => els.map(el => getComputedStyle(el).flexGrow))).toEqual(['3', '2', '6']);
  await expect(page.locator('#byte-insight-rest')).toBeHidden();

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#byte-insight-rest')).toBeVisible();
  await expect(bar.locator('.byte-rk')).toHaveCount(2);
  await expect(bar.locator('.byte-rk').first().locator('img')).toHaveAttribute('src', 'https://yt3.ggpht.com/a.png');
  await expect(bar.locator('.byte-rk').nth(1).locator('.byte-av-mono')).toHaveText('BE');

  const ones = bar.locator('.byte-ib-ones-btn');
  await expect(ones).toHaveText(/\+6 channels with one video each/);
  await expect(page.locator('#byte-insight-ones')).toBeHidden();
  await ones.click();
  await expect(ones).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#byte-insight-ones')).toBeVisible();
  await expect(page.locator('#byte-insight-ones li > a')).toHaveText(ONES);
  await ones.click();
  await expect(ones).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#byte-insight-ones')).toBeHidden();

  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#byte-insight-rest')).toBeHidden();
  expect(errors).toEqual([]);
});

test('channel bar: pictures are remembered once seen and fill in new ones as they load', async ({ page }) => {
  const errors = await openBar(page, FEED);
  const bar = page.locator('#byte-insight');
  await bar.locator('.byte-ib-toggle').click();
  await expect(bar.locator('.byte-rk').first().locator('img')).toHaveAttribute('src', 'https://yt3.ggpht.com/a.png');
  // YouTube re-renders the feed: alpha's card has no picture now, beta's has one.
  await page.evaluate(html => { document.querySelector('#contents').innerHTML = html; },
    [card('alpha'), card('alpha'), card('alpha'), card('beta', 'b.png'), card('beta'), ...ONES.map(ch => card(ch))].join(''));
  await expect(bar.locator('.byte-rk').nth(1).locator('img')).toHaveAttribute('src', 'https://yt3.ggpht.com/b.png');
  await expect(bar.locator('.byte-rk').first().locator('img')).toHaveAttribute('src', 'https://yt3.ggpht.com/a.png');
  expect(errors).toEqual([]);
});

// YouTube's embedded first batch of feed data, as a full page load serves it:
// a lockup per channel whose avatar names its picture and its @handle.
const initialDataScript = pictures => {
  const lockup = ([handle, pic]) => ({ richItemRenderer: { content: { lockupViewModel: { metadata: { lockupMetadataViewModel: { image: { decoratedAvatarViewModel: {
    avatar: { avatarViewModel: { image: { sources: [{ url: `https://yt3.ggpht.com/${pic}`, width: 68, height: 68 }] } } },
    rendererContext: { commandContext: { onTap: { innertubeCommand: { browseEndpoint: { browseId: 'UC0', canonicalBaseUrl: handle } } } } },
  } } } } } } } });
  const data = { contents: { twoColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content: { richGridRenderer: { contents: Object.entries(pictures).map(lockup) } } } }] } } };
  return `<script>var ytInitialData = ${JSON.stringify(data)};</script>`;
};

test('channel bar: pictures named in the page\'s ytInitialData show before the cards load theirs', async ({ page }) => {
  // No card has a picture; the page data names alpha's (handle in another case).
  const cards = [card('alpha'), card('alpha'), card('alpha'), card('beta'), card('beta'), ...ONES.map(ch => card(ch))].join('');
  const errors = await openBar(page, cards, { body: initialDataScript({ '/@Alpha': 'seed-a.png' }) });
  const bar = page.locator('#byte-insight');
  await bar.locator('.byte-ib-toggle').click();
  await expect(bar.locator('.byte-rk').first().locator('img')).toHaveAttribute('src', 'https://yt3.ggpht.com/seed-a.png');
  // Control: a channel the page data doesn't name keeps its monogram.
  await expect(bar.locator('.byte-rk').nth(1).locator('.byte-av-mono')).toHaveText('BE');
  // Cards that load a picture later still show it: their own picture first.
  await page.evaluate(html => { document.querySelector('#contents').innerHTML = html; },
    [card('alpha', 'dom-a.png'), card('alpha'), card('alpha'), card('beta', 'b.png'), card('beta'), ...ONES.map(ch => card(ch))].join(''));
  await expect(bar.locator('.byte-rk').nth(1).locator('img')).toHaveAttribute('src', 'https://yt3.ggpht.com/b.png');
  await expect(bar.locator('.byte-rk').first().locator('img')).toHaveAttribute('src', 'https://yt3.ggpht.com/dom-a.png');
  // Read once per document: after an in-app navigation, a changed script is not re-read.
  await page.evaluate(html => {
    document.querySelector('body > script').textContent = html.replace(/^<script>|<\/script>$/g, '');
    window.__navigate('/feed/subscriptions', window.__page('subscriptions', window.__cards(['mu', 'mu', 'mu', 'nu', 'nu', 'o1', 'o2', 'o3', 'o4', 'o5', 'o6'])));
  }, initialDataScript({ '/@mu': 'seed-mu.png' }));
  await expect(bar.locator('.byte-ib-summary')).toContainText('8 channels');
  const toggle = bar.locator('.byte-ib-toggle');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await expect(bar.locator('.byte-rk').first().locator('.byte-av-mono')).toHaveText('MU');
  expect(errors).toEqual([]);
});

test('channel bar: a page whose ytInitialData is broken still shows the bar with monograms', async ({ page }) => {
  // Valid script, not JSON (unquoted key): the parser gives up quietly.
  const cards = [card('alpha'), card('alpha'), card('alpha'), card('beta'), card('beta'), ...ONES.map(ch => card(ch))].join('');
  const errors = await openBar(page, cards, { body: '<script>var ytInitialData = {contents: [1, 2]};</script>' });
  const bar = page.locator('#byte-insight');
  await bar.locator('.byte-ib-toggle').click();
  await expect(bar.locator('.byte-rk').first().locator('.byte-av-mono')).toHaveText('AL');
  expect(errors).toEqual([]);
});

test('channel bar: one tooltip, inside the bar, only while hovering', async ({ page }) => {
  const errors = await openBar(page, FEED);
  const bar = page.locator('#byte-insight');
  const tip = bar.locator(':scope > .byte-tip');
  await expect(tip).toHaveCount(0);
  await bar.locator('.byte-seg').first().hover();
  await expect(tip).toHaveText('alpha · 3 videos');
  await bar.locator('.byte-nm').hover();
  await expect(tip).toHaveText('alpha · 3 videos');
  await expect(tip).toHaveCount(1);
  // The rightmost slice: the tooltip is clamped to the bar's right edge.
  await bar.locator('.byte-seg').last().hover();
  await expect(tip).toHaveText('6 channels · one video each');
  const [b, t] = [await bar.boundingBox(), await tip.boundingBox()];
  expect(t.x).toBeGreaterThanOrEqual(b.x);
  expect(t.x + t.width).toBeLessThanOrEqual(b.x + b.width);
  await page.mouse.move(2, 400);
  await expect(tip).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('channel bar: keyboard focus on the toggle survives a re-render; so does a mouse click’s, without a focus ring', async ({ page }) => {
  const errors = await openBar(page, FEED);
  const toggle = page.locator('#byte-insight .byte-ib-toggle');
  const addCard = ch => page.evaluate(html => document.querySelector('#contents').insertAdjacentHTML('beforeend', html), card(ch));
  await page.keyboard.press('Tab');
  await expect(toggle).toBeFocused();
  await addCard('iota');
  await expect(page.locator('#byte-insight .byte-ib-summary')).toContainText('9 channels');
  await expect(toggle).toBeFocused();

  await page.mouse.click(2, 400); // blur
  await expect(toggle).not.toBeFocused();
  await toggle.click(); // a mouse click focuses the button, but not :focus-visible
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await addCard('kappa');
  await expect(page.locator('#byte-insight .byte-ib-summary')).toContainText('10 channels');
  await expect(toggle).toBeFocused(); // the bar is patched in place: nothing moved it
  expect(await toggle.evaluate(t => t.matches(':focus-visible'))).toBe(false);
  expect(errors).toEqual([]);
});

test('channel bar: moving between tooltip targets rewrites only the text (no childList writes)', async ({ page }) => {
  const errors = await openBar(page, FEED);
  const bar = page.locator('#byte-insight');
  const tip = bar.locator(':scope > .byte-tip');
  await bar.locator('.byte-seg').first().hover();
  await expect(tip).toHaveText('alpha · 3 videos');
  await page.evaluate(() => {
    window.__tipWrites = 0;
    new MutationObserver(rs => { window.__tipWrites += rs.length; })
      .observe(document.getElementById('byte-insight'), { childList: true, subtree: true });
  });
  await bar.locator('.byte-seg').nth(1).hover();
  await expect(tip).toHaveText('beta · 2 videos');
  await bar.locator('.byte-seg').last().hover();
  await expect(tip).toHaveText('6 channels · one video each');
  expect(await page.evaluate(() => window.__tipWrites)).toBe(0);
  expect(errors).toEqual([]);
});

test('channel bar: keyboard focus on a ranked or one-video link survives a re-render', async ({ page }) => {
  const errors = await openBar(page, FEED);
  const bar = page.locator('#byte-insight');
  const addCard = ch => page.evaluate(html => document.querySelector('#contents').insertAdjacentHTML('beforeend', html), card(ch));
  await bar.locator('.byte-ib-toggle').click();
  await bar.locator('.byte-ib-ones-btn').click();
  await expect(page.locator('#byte-insight-ones')).toBeVisible();
  await page.keyboard.press('Tab'); // from the one-video toggle to the first name
  const gamma = bar.locator('#byte-insight-ones li > a[href="/@gamma"]');
  await expect(gamma).toBeFocused();
  await addCard('iota');
  await expect(bar.locator('.byte-ib-summary')).toContainText('9 channels');
  await expect(gamma).toBeFocused();

  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab'); // back past the toggle to beta's row
  const beta = bar.locator('.byte-rk[href="/@beta"]');
  await expect(beta).toBeFocused();
  await addCard('kappa');
  await expect(bar.locator('.byte-ib-summary')).toContainText('10 channels');
  await expect(beta).toBeFocused();
  expect(errors).toEqual([]);
});

test('channel bar: a focused one-video link keeps focus when its channel moves to the ranked list', async ({ page }) => {
  const errors = await openBar(page, FEED);
  const bar = page.locator('#byte-insight');
  await bar.locator('.byte-ib-toggle').click();
  await bar.locator('.byte-ib-ones-btn').click();
  await expect(page.locator('#byte-insight-ones')).toBeVisible();
  await page.keyboard.press('Tab'); // from the one-video toggle to the first name
  await expect(bar.locator('#byte-insight-ones li > a[href="/@gamma"]')).toBeFocused();
  // A second gamma video: gamma leaves the one-video names for the ranked list.
  await page.evaluate(html => document.querySelector('#contents').insertAdjacentHTML('beforeend', html), card('gamma'));
  const ranked = bar.locator('.byte-rk[href="/@gamma"]');
  await expect(ranked).toBeAttached();
  await expect(ranked).toBeFocused();
  expect(errors).toEqual([]);
});

test('channel bar: a tooltip longer than the bar wraps and stays inside it', async ({ page }) => {
  const long = 'x'.repeat(400);
  const errors = await openBar(page, [card(long), card(long), card('beta'), card('gamma')].join(''));
  const bar = page.locator('#byte-insight');
  const tip = bar.locator(':scope > .byte-tip');
  await bar.locator('.byte-seg').first().hover();
  await expect(tip).toHaveText(`${long} · 2 videos`);
  const [b, t] = [await bar.boundingBox(), await tip.boundingBox()];
  expect(t.x).toBeGreaterThanOrEqual(b.x);
  expect(t.x + t.width).toBeLessThanOrEqual(b.x + b.width);
  expect(t.height).toBeGreaterThan(20); // wrapped onto more than one line
  expect(errors).toEqual([]);
});

test('channel bar: folding the panel also folds the one-video names', async ({ page }) => {
  const errors = await openBar(page, FEED);
  const bar = page.locator('#byte-insight');
  const toggle = bar.locator('.byte-ib-toggle');
  const ones = bar.locator('.byte-ib-ones-btn');
  await toggle.click();
  await ones.click();
  await expect(page.locator('#byte-insight-ones')).toBeVisible();
  await toggle.click();
  await expect(page.locator('#byte-insight-rest')).toBeHidden();
  await toggle.click();
  await expect(page.locator('#byte-insight-rest')).toBeVisible();
  await expect(ones).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('#byte-insight-ones')).toBeHidden();
  expect(errors).toEqual([]);
});
