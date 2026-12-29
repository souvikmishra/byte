// Sort (KIV-80), offline. The order, the menu, the dot, and how it lives with
// everything else on the page. Harness: ./offline.js, feed: ./feed.js.
const { test, expect } = require('@playwright/test');
const { feed, cards, order, lockup, VIDEOS, MORE } = require('./feed');

const YOUTUBES = 'v0 v1 v2 v3 v4 v5 v6 v7';
const NEWEST = 'v4 v2 v0 v5 v1 v6 v3 v7';
const sortButton = page => page.locator('.byte-sort');
const change = (page, next) => page.evaluate(n => window.__change(n), next);
const still = page => page.waitForFunction(() => !document.getAnimations().some(a => a.id === 'byte-motion'));

async function pick(page, name) {
  await sortButton(page).click();
  await still(page); // Playwright scrolls the page when it retries on a moving element
  await page.getByRole('menuitemradio', { name }).click();
  await still(page);
}

for (const list of [false, true]) {
  const where = list ? 'list' : 'grid';
  test(`${where}: every order, and YouTube’s own again`, async ({ page }) => {
    const errors = await feed(page, { byte_list_view: list });
    const orders = {
      'Newest first': NEWEST,
      'Oldest first': 'v7 v3 v6 v1 v5 v0 v2 v4',
      // In the list the number you see is what's left: v1 has 9 minutes, v3 is done.
      'Shortest first': list ? 'v1 v0 v2 v6 v7 v5 v3 v4' : 'v3 v0 v2 v1 v6 v7 v5 v4',
      'Longest first': list ? 'v5 v7 v6 v2 v0 v1 v3 v4' : 'v5 v7 v6 v1 v2 v0 v3 v4',
      'Most viewed first': 'v2 v0 v1 v3 v7 v6 v5 v4',
      'By channel, A to Z': 'v0 v5 v6 v4 v1 v7 v3 v2',
      'YouTube’s order': YOUTUBES,
    };
    for (const [name, want] of Object.entries(orders)) {
      await pick(page, name);
      expect(await order(page), name).toBe(want);
    }
    await expect(page.locator('#byte-sort-style')).toHaveCount(0);
    expect(errors).toEqual([]);
  });
}

test('the button: a dot when sorted, never another size', async ({ page }) => {
  await feed(page);
  await expect(sortButton(page)).toHaveAttribute('aria-label', 'Sort: YouTube’s order');
  const before = await sortButton(page).boundingBox();
  const bar = await page.locator('#byte-insight').boundingBox();
  await pick(page, 'Newest first');
  await expect(sortButton(page)).toHaveAttribute('data-sorted', '');
  await expect(sortButton(page)).toHaveAttribute('aria-label', 'Sort: Newest first');
  await expect(page.locator('.byte-sort-say')).toHaveText('Newest first');
  expect(await sortButton(page).boundingBox()).toEqual(before);
  expect(await page.locator('#byte-insight').boundingBox()).toEqual(bar);
});

test('the menu by keyboard: opens on the chosen one, arrows wrap, Esc gives focus back', async ({ page }) => {
  await feed(page);
  await sortButton(page).focus();
  await page.keyboard.press('ArrowDown');
  const focused = () => page.evaluate(() => document.activeElement.textContent);
  expect(await focused()).toBe('YouTube’s order');
  await page.keyboard.press('ArrowUp');
  expect(await focused()).toBe('By channel, A to Z');
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Escape');
  await expect(page.locator('.byte-sort-menu')).toHaveCount(0);
  await expect(sortButton(page)).toBeFocused();
  expect(await order(page)).toBe(YOUTUBES);
  await page.keyboard.press('Enter');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await still(page);
  expect(await order(page)).toBe(NEWEST);
  await expect(sortButton(page)).toBeFocused();
  await sortButton(page).click();
  await page.mouse.click(700, 700);
  await expect(page.locator('.byte-sort-menu')).toHaveCount(0);
});

test('an open menu survives the bar being drawn again', async ({ page }) => {
  await feed(page);
  await sortButton(page).click();
  await page.keyboard.press('ArrowDown');
  await page.evaluate(h => window.__more(h), MORE.map(lockup).join(''));
  await expect(page.locator('#byte-insight .byte-ib-toggle')).toContainText('10');
  await expect(page.locator('.byte-sort-menu')).toBeVisible();
  const [sb, sm] = [await sortButton(page).boundingBox(), await page.locator('.byte-sort-menu').boundingBox()];
  expect(Math.abs((sm.x + sm.width) - (sb.x + sb.width))).toBeLessThanOrEqual(2);
  expect(await page.evaluate(() => document.activeElement.textContent)).toBe('Newest first');
});

test('the order stays when per row or the view changes, and rows stay full', async ({ page }) => {
  await feed(page);
  await pick(page, 'Newest first');
  for (const next of [{ byte_grid_columns: 4 }, { byte_grid_columns: 5 }, { byte_list_view: true }, { byte_list_view: false }]) {
    await change(page, next);
    await still(page);
    expect(await order(page), JSON.stringify(next)).toBe(NEWEST);
  }
  const rows = (await cards(page)).map(c => c.y);
  expect(rows.filter(y => y === rows[0])).toHaveLength(5);
  await expect(page.locator('[data-byte-notice]')).toHaveCount(0);
});

test('compare and pause show YouTube’s order, then yours is back', async ({ page }) => {
  await feed(page);
  await pick(page, 'Newest first');
  await change(page, { byte_paused: true });
  await expect.poll(() => order(page)).toBe(YOUTUBES);
  await change(page, { byte_paused: false });
  await expect.poll(() => order(page)).toBe(NEWEST);
});

for (const list of [false, true]) {
  test(`${list ? 'list' : 'grid'}: new videos wait below until you sort them in; nothing you see moves`, async ({ page }) => {
    await feed(page, { byte_list_view: list });
    await pick(page, 'Newest first');
    const before = await cards(page);
    await page.evaluate(h => window.__more(h), MORE.map(lockup).join(''));
    const line = page.locator('#byte-sort-late');
    await expect(line).toContainText('2 new videos, in YouTube’s order');
    const after = await cards(page);
    expect(after.slice(0, 8)).toEqual(before);
    expect(after.slice(8).map(c => c.id)).toEqual(['m0', 'm1']);
    const at = await line.evaluate(e => { const b = e.getBoundingClientRect(); return [b.top + scrollY, b.bottom + scrollY]; });
    expect(at[0]).toBeGreaterThanOrEqual(Math.max(...before.map(c => c.y + c.h)) - 1);
    expect(at[1]).toBeLessThanOrEqual(after[8].y + 1);
    await line.getByRole('button').click();
    await still(page);
    expect(await order(page)).toBe('v4 m1 v2 v0 m0 v5 v1 v6 v3 v7');
    await expect(line).toHaveCount(0);
    await expect(sortButton(page)).toBeFocused();
  });
}

const more = (page, list = MORE) => page.evaluate(h => window.__more(h), list.map(lockup).join(''));
const note = page => page.locator('.byte-sort-note');
const dot = page => page.locator('.byte-sort-ic').evaluate(n => getComputedStyle(n, '::after').backgroundColor);

test('new videos waiting: the dot turns red and a note says so, once per sort; nothing moves', async ({ page }) => {
  const errors = await feed(page);
  await pick(page, 'Newest first');
  const plain = await dot(page), size = await sortButton(page).boundingBox(), before = await cards(page);
  await more(page);
  await expect(note(page)).toContainText('2 new videos are at the bottom');
  await expect(page.locator('.byte-sort-say')).toHaveText('2 new videos are at the bottom');
  await expect(sortButton(page)).toHaveAttribute('aria-label', 'Sort: Newest first. 2 new videos are at the bottom');
  expect(await dot(page)).toBe('rgb(255, 69, 58)');
  expect(await dot(page)).not.toBe(plain);
  expect(await sortButton(page).boundingBox()).toEqual(size);
  expect((await cards(page)).slice(0, 8)).toEqual(before);
  await still(page);
  const tip = await note(page).evaluate(n => { const r = n.getBoundingClientRect(), ic = document.querySelector('.byte-sort-ic').getBoundingClientRect(), a = getComputedStyle(n, '::before'); return Math.abs(r.right - parseFloat(a.right) - 5 - (ic.left + ic.right) / 2); });
  expect(tip, 'it points at the icon').toBeLessThanOrEqual(1);

  await note(page).getByRole('button', { name: 'Leave them' }).click();
  await expect(note(page)).toHaveCount(0);
  await expect(sortButton(page)).toBeFocused();
  await more(page, [{ ...MORE[0], id: 'm2' }]);
  await expect(sortButton(page)).toHaveAttribute('aria-label', /3 new videos/);
  await expect(note(page), 'told once').toHaveCount(0);
  expect(await dot(page)).toBe('rgb(255, 69, 58)');

  // Later it is the menu's first line.
  await sortButton(page).click();
  await still(page);
  await page.keyboard.press('Home');
  await expect(page.locator('.byte-sort-in')).toBeFocused();
  await expect(page.locator('.byte-sort-in')).toContainText('Sort in 3 new videos');
  await page.keyboard.press('Enter');
  await still(page);
  await expect(page.locator('#byte-sort-late')).toHaveCount(0);
  await expect(sortButton(page)).toBeFocused();
  await expect(sortButton(page)).not.toHaveAttribute('data-late', '');
  expect(await dot(page)).toBe(plain);
  expect((await order(page)).split(' ')).toHaveLength(11);
  expect(errors).toEqual([]);
});

test('the note: sorts them in, and YouTube’s own order never shows it', async ({ page }) => {
  await feed(page);
  await more(page, [MORE[0]]);
  await expect(page.locator('#byte-insight .byte-ib-toggle')).toContainText('9');
  await expect(note(page)).toHaveCount(0);
  await pick(page, 'Newest first');
  await more(page, [MORE[1]]);
  await expect(note(page)).toContainText('1 new video is at the bottom');
  await note(page).getByRole('button', { name: 'Sort them in' }).click();
  await still(page);
  await expect(note(page)).toHaveCount(0);
  await expect(page.locator('#byte-insight')).not.toHaveAttribute('data-noting', '');
  expect(await order(page)).toBe('v4 m1 v2 v0 m0 v5 v1 v6 v3 v7');
});

test('the note leaves by itself, but not while you point at it', async ({ page }) => {
  await page.clock.install();
  await feed(page);
  await sortButton(page).click();
  await page.getByRole('menuitemradio', { name: 'Newest first' }).click();
  await page.clock.runFor(1500);
  await more(page);
  await page.clock.runFor(500);
  await note(page).hover();
  await page.clock.runFor(20000);
  await expect(note(page)).toHaveCount(1);
  await page.mouse.move(5, 700);
  await page.clock.runFor(8100);
  await expect(note(page)).toHaveCount(0);
  await expect(sortButton(page)).toHaveAttribute('data-late', '');
});

test('the note waits for an open menu, and leaves when one opens', async ({ page }) => {
  await feed(page);
  await pick(page, 'Newest first');
  await sortButton(page).click();
  await more(page);
  await expect(sortButton(page)).toHaveAttribute('data-late', '');
  await expect(note(page)).toHaveCount(0);
  await page.keyboard.press('Escape');
  await more(page, [{ ...MORE[0], id: 'm2' }]);
  await expect(note(page)).toContainText('3 new videos');
  await sortButton(page).click();
  await expect(note(page)).toHaveCount(0);
  await expect(page.locator('.byte-sort-menu')).toBeVisible();
});

test('another topic, another page or no channel bar: YouTube’s order, no dot', async ({ page }) => {
  await feed(page);
  await pick(page, 'Newest first');
  // A topic chip: the same cards, other videos.
  await page.evaluate(() => document.querySelectorAll('ytd-rich-item-renderer a[href*="watch?v="]').forEach(a => a.setAttribute('href', `${a.getAttribute('href')}x`)));
  await page.evaluate(() => document.querySelector('[data-id="v0"] h3 span').append('.'));
  await page.evaluate(() => window.__more('<!-- -->'));
  await expect(sortButton(page)).not.toHaveAttribute('data-sorted', '');
  expect(await order(page)).toBe(YOUTUBES);
  expect(await page.evaluate(() => document.querySelectorAll('[style*="--byte-order"]').length)).toBe(0);
  await pick(page, 'Newest first');
  await change(page, { byte_channel_bar: false });
  await expect.poll(() => order(page)).toBe(YOUTUBES);
  await change(page, { byte_channel_bar: true });
  await expect(sortButton(page)).not.toHaveAttribute('data-sorted', '');
});

test('the glide: videos move from where they were, done within half a second', async ({ page }) => {
  await feed(page);
  await expect(sortButton(page)).toBeVisible();
  await sortButton(page).click();
  const t = await page.evaluate(() => new Promise(done => {
    const el = document.querySelector('[data-id="v0"]'), from = el.getBoundingClientRect(), steps = [];
    const start = performance.now();
    [...document.querySelectorAll('.byte-sort-menu button')].find(b => b.textContent === 'Newest first').click();
    (function frame() {
      const b = el.getBoundingClientRect();
      steps.push([b.left, b.top]);
      const busy = document.getAnimations().some(a => a.id === 'byte-motion');
      if (busy && performance.now() - start < 3000) requestAnimationFrame(frame);
      else done({ ms: performance.now() - start, first: Math.hypot(steps[0][0] - from.left, steps[0][1] - from.top), steps: steps.length });
    })();
  }));
  expect(t.first).toBeLessThan(2); // no jump
  expect(t.ms).toBeLessThan(900);
  expect(t.steps).toBeGreaterThan(5);
});

test('reduced motion: sorted at once', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await feed(page);
  await sortButton(page).click();
  await page.getByRole('menuitemradio', { name: 'Newest first' }).click();
  expect(await page.evaluate(() => document.getAnimations().filter(a => a.id === 'byte-motion').length)).toBe(0);
  expect(await order(page)).toBe(NEWEST);
});

test('sorting further down the page keeps you where you are', async ({ page }) => {
  const videos = Array.from({ length: 5 }, (_, k) => VIDEOS.map((v, i) => ({ ...v, id: `${v.id}_${k}`, age: v.live ? '' : `${((i * 7 + k * 5) % 23) + 1}h ago` }))).flat();
  await feed(page, {}, { videos });
  await expect(sortButton(page)).toBeVisible();
  await page.evaluate(() => scrollTo(0, 900));
  await page.evaluate(() => { document.querySelector('.byte-sort').click(); [...document.querySelectorAll('.byte-sort-menu button')].find(b => b.textContent === 'Oldest first').click(); });
  expect(await page.evaluate(() => scrollY)).toBe(900);
  await still(page);
  expect(await page.evaluate(() => scrollY)).toBe(900);
});
